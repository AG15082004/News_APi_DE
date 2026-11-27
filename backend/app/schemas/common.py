from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field


class ErrorBody(BaseModel):
    code: str = Field(examples=["database_unavailable"])
    message: str
    details: list[str] = Field(default_factory=list)
    request_id: str


class ErrorResponse(BaseModel):
    error: ErrorBody


class DateRange(BaseModel):
    min_date: date | None = None
    max_date: date | None = None


class AppliedFilters(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    category: str | None = None
    sentiment: str | None = None
    source: str | None = None
    country: str | None = None
    search: str | None = None


class SentimentCounts(BaseModel):
    total: int = 0
    positive: int = 0
    negative: int = 0
    neutral: int = 0
    avg_sentiment_score: float | None = Field(
        None, description="Mean of (positive_score - negative_score) over classified articles."
    )


ERROR_RESPONSES = {
    400: {"model": ErrorResponse, "description": "Invalid request"},
    422: {"model": ErrorResponse, "description": "Validation error"},
    500: {"model": ErrorResponse, "description": "Unexpected server error"},
    503: {"model": ErrorResponse, "description": "Fabric not configured / unavailable"},
    504: {"model": ErrorResponse, "description": "Query timed out"},
}
