from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.deps import Filters, get_dashboard_service, get_source_service
from app.schemas.common import ERROR_RESPONSES
from app.schemas.dashboard import (
    CategoriesResponse,
    ConfidenceResponse,
    FreshnessResponse,
    OverviewResponse,
    SourcesResponse,
    TrendsResponse,
)
from app.services.dashboard_service import DashboardService
from app.services.source_service import SourceService

router = APIRouter(prefix="/dashboard", tags=["dashboard"], responses=ERROR_RESPONSES)

Dashboard = Annotated[DashboardService, Depends(get_dashboard_service)]


@router.get("/overview", response_model=OverviewResponse, summary="Headline KPIs")
def overview(filters: Filters, service: Dashboard) -> OverviewResponse:
    return service.overview(filters)


@router.get(
    "/freshness",
    response_model=FreshnessResponse,
    summary="Latest pipeline batch / data version (poll to detect new records)",
)
def freshness(
    service: Dashboard,
    refresh: Annotated[bool, Query(description="Drop server-side caches first (dashboard refresh button).")] = False,
) -> FreshnessResponse:
    return service.freshness(force=refresh)


@router.get("/trends", response_model=TrendsResponse, summary="Article volume and sentiment over time")
def trends(
    filters: Filters,
    service: Dashboard,
    granularity: Annotated[Literal["day", "week", "month"], Query()] = "day",
) -> TrendsResponse:
    return service.trends(filters, granularity)


@router.get("/categories", response_model=CategoriesResponse, summary="Sentiment by category")
def categories(filters: Filters, service: Dashboard) -> CategoriesResponse:
    return service.categories(filters)


@router.get("/sources", response_model=SourcesResponse, summary="Sentiment by source and country")
def sources(
    filters: Filters,
    service: Annotated[SourceService, Depends(get_source_service)],
    limit: Annotated[int, Query(ge=1, le=100, description="Maximum number of sources returned.")] = 15,
) -> SourcesResponse:
    return service.sources(filters, limit)


@router.get("/confidence", response_model=ConfidenceResponse, summary="Model confidence analytics")
def confidence(
    filters: Filters,
    service: Dashboard,
    top_n: Annotated[int, Query(ge=1, le=50, description="Articles in each top positive/negative list.")] = 5,
) -> ConfidenceResponse:
    return service.confidence(filters, top_n)
