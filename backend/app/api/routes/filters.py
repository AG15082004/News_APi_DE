from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import get_article_service
from app.schemas.articles import FiltersResponse
from app.schemas.common import ERROR_RESPONSES
from app.services.article_service import ArticleService

router = APIRouter(tags=["filters"], responses=ERROR_RESPONSES)


@router.get("/filters", response_model=FiltersResponse, summary="Available filter values from current articles")
def filters(service: Annotated[ArticleService, Depends(get_article_service)]) -> FiltersResponse:
    return service.filters()
