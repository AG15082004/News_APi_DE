"""FastAPI application factory for the News Intelligence API."""

from __future__ import annotations

import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes import articles, dashboard, filters, health
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.logging import configure_logging, get_logger, request_id_var
from app.core.security import configure_tls
from app.database.connection import Database
from app.database.onelake import OneLakeCategoryReader
from app.services.repository import GoldRepository

logger = get_logger("app")


def _error(status: int, code: str, message: str, details: list[str] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details or [],
                "request_id": request_id_var.get(),
            }
        },
        headers={"X-Request-ID": request_id_var.get()},
    )


def create_app(settings: Settings | None = None, repository: GoldRepository | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if repository is None:
            configure_tls(settings)
        problems = settings.configuration_problems()
        if problems:
            logger.warning("Fabric is not configured; data endpoints will return 503", extra={"problems": problems})
        else:
            logger.info(
                "Starting News Intelligence API",
                extra={"auth_mode": settings.resolved_auth_mode, "table": settings.fabric_gold_table},
            )
        yield
        app.state.repository.db.close()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Read-only analytics over the Microsoft Fabric Gold layer table `gnews_gold_sentiment`. "
            "Sentiment labels and scores come from the Gold layer "
            "(cardiffnlp/twitter-roberta-base-sentiment-latest); this API does not run any model."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings
    if repository is not None:
        app.state.repository = repository
    else:
        database = Database(settings)
        category_reader = (
            OneLakeCategoryReader(settings, database) if settings.onelake_categories_configured else None
        )
        app.state.repository = GoldRepository(database, settings, category_reader=category_reader)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
        max_age=600,
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        incoming = request.headers.get("X-Request-ID", "")
        request_id = incoming if 0 < len(incoming) <= 64 and incoming.replace("-", "").isalnum() else uuid.uuid4().hex
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:  # pragma: no cover - handled by exception handlers
            logger.exception("Unhandled error")
            response = _error(500, "internal_error", "An unexpected error occurred.")
        duration = round((time.perf_counter() - started) * 1000, 1)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        logger.info(
            "request",
            extra={
                "method": request.method,
                "path": request.url.path,  # query strings omitted (may contain search text)
                "status": response.status_code,
                "duration_ms": duration,
            },
        )
        request_id_var.reset(token)
        return response

    expose_details = settings.environment != "production"

    @app.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError):
        level = logger.warning if exc.status_code < 500 else logger.error
        level("Request failed", extra={"code": exc.code, "status": exc.status_code, "details": exc.details})
        # Setup hints help developers; production clients get the code and a plain message only.
        return _error(exc.status_code, exc.code, exc.message, exc.details if expose_details else [])

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError):
        details = []
        for err in exc.errors():
            location = ".".join(str(part) for part in err.get("loc", ()) if part not in ("query", "path"))
            details.append(f"{location}: {err.get('msg')}")  # never echo raw input values
        return _error(422, "validation_error", "One or more request parameters are invalid.", details)

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_: Request, exc: StarletteHTTPException):
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return _error(exc.status_code, code, message)

    @app.exception_handler(Exception)
    async def unhandled_handler(_: Request, exc: Exception):
        logger.error("Unhandled error", extra={"error_type": type(exc).__name__})
        return _error(500, "internal_error", "An unexpected error occurred.")

    for router in (health.router, dashboard.router, articles.router, filters.router):
        app.include_router(router, prefix="/api")

    return app


app = create_app()
