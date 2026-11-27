"""Request dependencies: validated filter parameters and service instances."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import Depends, Query, Request

from app.core.config import Settings
from app.core.exceptions import BadRequestError
from app.database.queries import ArticleFilters
from app.services.article_service import ArticleService
from app.services.dashboard_service import DashboardService
from app.services.repository import GoldRepository
from app.services.source_service import SourceService


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def get_repository(request: Request) -> GoldRepository:
    return request.app.state.repository


def get_dashboard_service(repo: Annotated[GoldRepository, Depends(get_repository)]) -> DashboardService:
    return DashboardService(repo)


def get_article_service(repo: Annotated[GoldRepository, Depends(get_repository)]) -> ArticleService:
    return ArticleService(repo)


def get_source_service(repo: Annotated[GoldRepository, Depends(get_repository)]) -> SourceService:
    return SourceService(repo)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def get_filters(
    repo: Annotated[GoldRepository, Depends(get_repository)],
    start_date: Annotated[date | None, Query(description="Inclusive lower bound on published_at (YYYY-MM-DD).")] = None,
    end_date: Annotated[date | None, Query(description="Inclusive upper bound on published_at (YYYY-MM-DD).")] = None,
    category: Annotated[str | None, Query(max_length=100, description="Category name, or 'uncategorized'.")] = None,
    sentiment: Annotated[
        str | None, Query(pattern=r"(?i)^\s*(positive|negative|neutral)\s*$", description="positive | negative | neutral")
    ] = None,
    source: Annotated[str | None, Query(max_length=200, description="Exact source_name.")] = None,
    country: Annotated[str | None, Query(max_length=20, description="source_country code, e.g. 'in'.")] = None,
    search: Annotated[str | None, Query(max_length=200, description="Case-insensitive match on title or description.")] = None,
) -> ArticleFilters:
    if start_date and end_date and start_date > end_date:
        raise BadRequestError("start_date must be on or before end_date.")
    category = _clean(category)
    if category and not repo.has_categories_json():
        raise BadRequestError(
            "Category filtering is not available yet."
        )
    return ArticleFilters(
        start_date=start_date,
        end_date=end_date,
        category=category,
        sentiment=sentiment.strip().upper() if sentiment else None,
        source=_clean(source),
        country=_clean(country),
        search=_clean(search),
    )


Filters = Annotated[ArticleFilters, Depends(get_filters)]
