from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.articles import ArticleSummary
from app.schemas.common import AppliedFilters, DateRange, SentimentCounts


class OverviewResponse(BaseModel):
    total_articles: int = Field(description="Distinct current articles (by normalized_url).")
    positive_articles: int
    negative_articles: int
    neutral_articles: int
    unclassified_articles: int = Field(description="Current articles without a valid sentiment label/scores.")
    positive_percentage: float = Field(description="Share of classified articles, 0-100.")
    negative_percentage: float
    neutral_percentage: float
    overall_sentiment_score: float | None = Field(
        description="Mean of positive_score - negative_score (-1..1). Model-derived text sentiment, not event impact."
    )
    average_confidence: float | None
    unique_sources: int
    unique_countries: int
    data_range: DateRange
    last_processed_at: datetime | None
    new_articles: int = Field(0, description="Articles (within the filters) from the latest pipeline batch.")
    filters: AppliedFilters


class FreshnessResponse(BaseModel):
    data_version: str | None = Field(
        description="Opaque marker that changes whenever the pipeline delivers new or changed Gold data."
    )
    latest_batch_id: str | None = Field(description="Most recent pipeline batch among current articles.")
    last_processed_at: datetime | None
    max_published_at: date | None
    total_articles: int
    new_articles: int = Field(description="Current articles that arrived in the latest batch.")
    changed: bool = Field(description="True when this check is the first to see a new data version.")
    checked_at: datetime


class TrendPoint(SentimentCounts):
    period: date


class TrendsResponse(BaseModel):
    granularity: Literal["day", "week", "month"]
    points: list[TrendPoint]
    filters: AppliedFilters


class CategoryItem(SentimentCounts):
    category: str


class CategoriesResponse(BaseModel):
    available: bool = Field(description="False when the SQL endpoint does not expose category data.")
    message: str | None = None
    multi_label: bool = Field(
        False, description="True when at least one article has several categories (counted once per category)."
    )
    items: list[CategoryItem]
    filters: AppliedFilters


class SourceItem(SentimentCounts):
    source_name: str
    source_url: str | None
    countries: int


class CountryItem(SentimentCounts):
    country: str
    sources: int


class SourcesResponse(BaseModel):
    unique_sources: int
    total_articles: int
    items: list[SourceItem]
    countries: list[CountryItem]
    filters: AppliedFilters


class ConfidenceThresholds(BaseModel):
    very_high: float
    high: float
    medium: float
    note: str = "Configurable business thresholds applied to model scores; not calibrated probabilities."


class SentimentAverages(BaseModel):
    positive: float | None
    negative: float | None
    neutral: float | None


class ConfidenceLevelCounts(BaseModel):
    sentiment: Literal["positive", "negative", "neutral"]
    very_high: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0


class HistogramBin(BaseModel):
    bin_start: float
    bin_end: float
    positive: int = 0
    negative: int = 0
    neutral: int = 0


class ConfidenceResponse(BaseModel):
    thresholds: ConfidenceThresholds
    classified_articles: int
    average_confidence: float | None = Field(description="Mean score of the predicted label across classified articles.")
    average_label_confidence: SentimentAverages = Field(
        description="Mean predicted-label score among articles of each sentiment (e.g. positive_score of POSITIVE articles)."
    )
    average_scores: SentimentAverages = Field(
        description="Mean of each score column across all classified articles."
    )
    levels: list[ConfidenceLevelCounts]
    histogram: list[HistogramBin]
    top_positive: list[ArticleSummary]
    top_negative: list[ArticleSummary]
    filters: AppliedFilters
