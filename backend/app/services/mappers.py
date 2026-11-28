"""Convert database rows into API models. Handles NULLs defensively."""

from __future__ import annotations

import json
import math
from datetime import date, datetime
from typing import Any

from app.database.queries import ArticleFilters, Thresholds
from app.schemas.articles import ArticleDetail, ArticleSummary
from app.schemas.common import AppliedFilters


def as_int(value: Any) -> int:
    return int(value) if value is not None else 0


def as_float(value: Any, digits: int = 4) -> float | None:
    if value is None:
        return None
    number = float(value)
    if math.isnan(number) or math.isinf(number):
        return None
    return round(number, digits)


def as_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def percentage(part: int, whole: int) -> float:
    return round(part * 100.0 / whole, 2) if whole else 0.0


def confidence_level(confidence: float | None, thresholds: Thresholds) -> str | None:
    if confidence is None:
        return None
    if confidence >= thresholds.very_high:
        return "very_high"
    if confidence >= thresholds.high:
        return "high"
    if confidence >= thresholds.medium:
        return "medium"
    return "low"


def parse_categories(raw: Any) -> list[str]:
    if not raw:
        return []
    try:
        values = json.loads(raw)
    except (TypeError, ValueError):
        return []
    if isinstance(values, str):
        values = [values]
    if not isinstance(values, list):
        return []
    seen: list[str] = []
    for value in values:
        if isinstance(value, str) and value.strip() and value.strip().lower() not in seen:
            seen.append(value.strip().lower())
    return seen


def to_article(row: dict[str, Any], thresholds: Thresholds) -> ArticleSummary:
    classified = bool(row.get("is_classified"))
    confidence = as_float(row.get("confidence")) if classified else None
    return ArticleSummary(
        id=str(row["article_id"]).lower(),
        title=row.get("title"),
        description=row.get("description"),
        url=row["normalized_url"],
        source_name=row.get("source_name"),
        source_url=row.get("source_url"),
        country=row.get("source_country"),
        categories=parse_categories(row.get("categories_json")),
        published_at=as_date(row.get("published_at")),
        sentiment=str(row["sentiment"]).lower() if classified else None,
        positive_score=as_float(row.get("positive_score")),
        negative_score=as_float(row.get("negative_score")),
        neutral_score=as_float(row.get("neutral_score")),
        confidence=confidence,
        confidence_level=confidence_level(confidence, thresholds),
        sentiment_score=as_float(row.get("sentiment_score")) if classified else None,
        is_new=bool(row.get("is_new")),
    )


def to_article_detail(row: dict[str, Any], thresholds: Thresholds) -> ArticleDetail:
    summary = to_article(row, thresholds)
    return ArticleDetail(
        **summary.model_dump(),
        sentiment_model=row.get("sentiment_model"),
        sentiment_processed_at=row.get("sentiment_processed_at"),
    )


def applied(filters: ArticleFilters) -> AppliedFilters:
    return AppliedFilters(
        start_date=filters.start_date,
        end_date=filters.end_date,
        category=filters.category,
        sentiment=filters.sentiment.lower() if filters.sentiment else None,
        source=filters.source,
        country=filters.country,
        search=filters.search,
    )


def sentiment_counts(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "total": as_int(row.get("total")),
        "positive": as_int(row.get("positive")),
        "negative": as_int(row.get("negative")),
        "neutral": as_int(row.get("neutral")),
        "avg_sentiment_score": as_float(row.get("avg_sentiment_score")),
    }
