from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import AppliedFilters, DateRange

Sentiment = Literal["positive", "negative", "neutral"]
ConfidenceLevel = Literal["very_high", "high", "medium", "low"]


class ArticleSummary(BaseModel):
    id: str = Field(description="SHA-256 (hex) of normalized_url; stable article identity.")
    title: str | None
    description: str | None = Field(None, description="First 400 characters.")
    url: str = Field(description="Original article URL (normalized_url).")
    source_name: str | None
    source_url: str | None
    country: str | None
    categories: list[str] = Field(default_factory=list)
    published_at: date | None
    sentiment: Sentiment | None = Field(None, description="Null when the Gold record has no valid label.")
    positive_score: float | None
    negative_score: float | None
    neutral_score: float | None
    confidence: float | None = Field(None, description="Model score of the predicted label.")
    confidence_level: ConfidenceLevel | None
    sentiment_score: float | None = Field(None, description="positive_score - negative_score")
    is_new: bool = Field(False, description="True when the article arrived in the latest pipeline batch.")


class ArticleDetail(ArticleSummary):
    sentiment_model: str | None
    sentiment_processed_at: datetime | None


class ArticleListResponse(BaseModel):
    items: list[ArticleSummary]
    page: int
    page_size: int
    total: int
    total_pages: int
    sort_by: str
    sort_order: Literal["asc", "desc"]
    filters: AppliedFilters


class FilterOption(BaseModel):
    value: str
    count: int


class FilterCapabilities(BaseModel):
    categories: bool = Field(description="False until the Gold table exposes categories_json to SQL.")


class FiltersResponse(BaseModel):
    categories: list[FilterOption]
    sentiments: list[FilterOption]
    sources: list[FilterOption]
    countries: list[FilterOption]
    date_range: DateRange
    total_articles: int
    capabilities: FilterCapabilities


class FilterFacetsResponse(BaseModel):
    """Dropdown options narrowed to the active filters (each list ignores its own filter)."""

    categories: list[FilterOption]
    sources: list[FilterOption]
    countries: list[FilterOption]
    filters: AppliedFilters
