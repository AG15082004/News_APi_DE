from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel

from app.core.config import Settings
from app.core.exceptions import AppError
from app.api.deps import get_repository, get_settings_dep
from app.services.repository import GoldRepository

router = APIRouter(tags=["health"])


class DatabaseHealth(BaseModel):
    status: Literal["ok", "not_configured", "error", "skipped"]
    latency_ms: float | None = None
    auth_mode: str
    categories_available: bool | None = None
    code: str | None = None
    message: str | None = None
    details: list[str] = []


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    environment: str
    database: DatabaseHealth


@router.get("/health", response_model=HealthResponse, summary="API and data service status")
def health(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings_dep)],
    repo: Annotated[GoldRepository, Depends(get_repository)],
    check_database: Annotated[bool, Query(description="Run a round-trip query against the data service.")] = True,
) -> HealthResponse:
    auth_mode = settings.resolved_auth_mode
    if not settings.is_configured:
        db = DatabaseHealth(
            status="not_configured",
            auth_mode=auth_mode,
            code="configuration_error",
            message="Data service settings are missing.",
            details=settings.configuration_problems(),
        )
    elif not check_database:
        db = DatabaseHealth(status="skipped", auth_mode=auth_mode)
    else:
        try:
            latency = repo.db.ping()
            db = DatabaseHealth(
                status="ok",
                latency_ms=latency,
                auth_mode=auth_mode,
                categories_available=repo.has_categories_json(),
            )
        except AppError as exc:
            db = DatabaseHealth(
                status="error", auth_mode=auth_mode, code=exc.code, message=exc.message, details=exc.details
            )
    if settings.environment == "production":
        db.details = []  # setup hints are for developers only
    return HealthResponse(
        status="ok" if db.status in ("ok", "skipped") else "degraded",
        version=settings.app_version,
        environment=settings.environment,
        database=db,
    )
