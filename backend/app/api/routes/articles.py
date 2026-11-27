from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request

from app.api.deps import Filters, get_article_service
from app.core.exceptions import BadRequestError
from app.database.queries import SORT_COLUMNS
from app.schemas.articles import ArticleDetail, ArticleListResponse
from app.schemas.common import ERROR_RESPONSES
from app.services.article_service import ArticleService

router = APIRouter(prefix="/articles", tags=["articles"], responses=ERROR_RESPONSES)

Articles = Annotated[ArticleService, Depends(get_article_service)]
SortBy = Literal[
    "published_at",
    "confidence",
    "positive_score",
    "negative_score",
    "neutral_score",
    "sentiment_score",
    "title",
    "source_name",
]
assert set(SortBy.__args__) == set(SORT_COLUMNS)  # keep API and SQL whitelist in sync


@router.get("", response_model=ArticleListResponse, summary="Search, filter, sort and paginate current articles")
def list_articles(
    request: Request,
    filters: Filters,
    service: Articles,
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
    page_size: Annotated[int | None, Query(ge=1)] = None,
    sort_by: Annotated[SortBy, Query()] = "published_at",
    sort_order: Annotated[Literal["asc", "desc"], Query()] = "desc",
) -> ArticleListResponse:
    settings = request.app.state.settings
    size = page_size or settings.default_page_size
    if size > settings.max_page_size:
        raise BadRequestError(f"page_size cannot exceed {settings.max_page_size}.")
    return service.list_articles(filters, page=page, page_size=size, sort_by=sort_by, sort_order=sort_order)


@router.get("/{article_id}", response_model=ArticleDetail, summary="Article details")
def get_article(
    service: Articles,
    article_id: Annotated[str, Path(pattern=r"^[0-9a-fA-F]{64}$", description="Article id from /api/articles.")],
) -> ArticleDetail:
    return service.get_article(article_id)
