from __future__ import annotations

from datetime import datetime, timezone

from app.core.logging import get_logger
from app.database.queries import ArticleFilters
from app.schemas.common import DateRange
from app.schemas.dashboard import (
    CategoriesResponse,
    CategoryItem,
    ConfidenceLevelCounts,
    ConfidenceResponse,
    ConfidenceThresholds,
    FreshnessResponse,
    HistogramBin,
    OverviewResponse,
    SentimentAverages,
    TrendPoint,
    TrendsResponse,
)
from app.services.mappers import (
    applied,
    as_date,
    as_float,
    as_int,
    percentage,
    sentiment_counts,
    to_article,
)
from app.services.repository import GoldRepository

logger = get_logger(__name__)

CATEGORIES_UNAVAILABLE = (
    "Category data is not available yet."
)


class DashboardService:
    def __init__(self, repo: GoldRepository) -> None:
        self.repo = repo

    def overview(self, filters: ArticleFilters) -> OverviewResponse:
        def load() -> OverviewResponse:
            row = self.repo.fetch_one(self.repo.queries().overview(filters))
            total = as_int(row.get("total_articles"))
            classified = as_int(row.get("classified_articles"))
            positive = as_int(row.get("positive_articles"))
            negative = as_int(row.get("negative_articles"))
            neutral = as_int(row.get("neutral_articles"))
            return OverviewResponse(
                total_articles=total,
                positive_articles=positive,
                negative_articles=negative,
                neutral_articles=neutral,
                unclassified_articles=max(total - classified, 0),
                positive_percentage=percentage(positive, classified),
                negative_percentage=percentage(negative, classified),
                neutral_percentage=percentage(neutral, classified),
                overall_sentiment_score=as_float(row.get("overall_sentiment_score")),
                average_confidence=as_float(row.get("average_confidence")),
                unique_sources=as_int(row.get("unique_sources")),
                unique_countries=as_int(row.get("unique_countries")),
                data_range=DateRange(
                    min_date=as_date(row.get("min_published_at")),
                    max_date=as_date(row.get("max_published_at")),
                ),
                last_processed_at=row.get("last_processed_at"),
                new_articles=as_int(row.get("new_articles")),
                filters=applied(filters),
            )

        return self.repo.cached(("overview", filters.cache_key()), load)

    def freshness(self, force: bool = False) -> FreshnessResponse:
        """Latest data version; when it moves, the response cache is cleared so other endpoints refresh.

        ``force`` (the dashboard's refresh button) drops cached results first so the next reads hit Fabric.
        """
        if force:
            self.repo.cache.clear()
            self.repo.freshness_cache.clear()
        row = self.repo.freshness_cache.get_or_set(
            "version", lambda: self.repo.fetch_one(self.repo.queries().data_version())
        )
        batch = row.get("latest_batch_id")
        processed = row.get("last_processed_at")
        total = as_int(row.get("total_articles"))
        # Batch + last processing time + row count: changes on new batches, reprocessing or deletions.
        # The category flag makes open dashboards refresh once categories_json becomes available.
        version = "|".join([
            str(batch or ""),
            processed.isoformat() if processed else "",
            str(total),
            "cat" if self.repo.has_categories_json() else "nocat",
        ])
        changed = self.repo.observe_data_version(version)
        if self.repo.settings.environment == "development":
            logger.info(
                "Gold freshness",
                extra={"rows": total, "max_published_at": str(row.get("max_published_at")), "forced": force},
            )
        return FreshnessResponse(
            data_version=version if (batch or processed or total) else None,
            latest_batch_id=str(batch) if batch is not None else None,
            last_processed_at=processed,
            max_published_at=as_date(row.get("max_published_at")),
            total_articles=total,
            new_articles=as_int(row.get("new_articles")),
            changed=changed,
            checked_at=datetime.now(timezone.utc),
        )

    def trends(self, filters: ArticleFilters, granularity: str) -> TrendsResponse:
        def load() -> TrendsResponse:
            rows = self.repo.fetch_all(self.repo.queries().trends(filters, granularity))
            points = [TrendPoint(period=as_date(r["period"]), **sentiment_counts(r)) for r in rows]
            return TrendsResponse(granularity=granularity, points=points, filters=applied(filters))

        return self.repo.cached(("trends", granularity, filters.cache_key()), load)

    def categories(self, filters: ArticleFilters) -> CategoriesResponse:
        def load() -> CategoriesResponse:
            queries = self.repo.queries()
            if not queries.has_categories_json:
                return CategoriesResponse(
                    available=False, message=CATEGORIES_UNAVAILABLE, items=[], filters=applied(filters)
                )
            rows = self.repo.fetch_all(queries.categories(filters))
            multi = as_int(self.repo.fetch_one(queries.multi_category_articles(filters)).get("multi_category_articles"))
            items = [CategoryItem(category=r["category"], **sentiment_counts(r)) for r in rows]
            return CategoriesResponse(available=True, multi_label=multi > 0, items=items, filters=applied(filters))

        return self.repo.cached(("categories", filters.cache_key()), load)

    def confidence(self, filters: ArticleFilters, top_n: int) -> ConfidenceResponse:
        def load() -> ConfidenceResponse:
            queries = self.repo.queries()
            rows = self.repo.fetch_all(queries.confidence_summary(filters))
            thresholds = self.repo.thresholds

            levels = {s: ConfidenceLevelCounts(sentiment=s) for s in ("positive", "negative", "neutral")}
            bins = [HistogramBin(bin_start=i / 10, bin_end=(i + 1) / 10) for i in range(10)]
            label_avg: dict[str, float | None] = {}
            score_avg: dict[str, float | None] = {}
            overall_avg: float | None = None
            classified = 0

            for r in rows:
                kind, sentiment = r["kind"], str(r["sentiment"]).lower()
                if kind == "level" and sentiment in levels:
                    setattr(levels[sentiment], r["bucket"], as_int(r["n"]))
                elif kind == "bin" and sentiment in levels:
                    index = min(max(int(r["bucket"]), 0), 9)
                    setattr(bins[index], sentiment, as_int(r["n"]))
                elif kind == "avg_label":
                    label_avg[sentiment] = as_float(r["avg_value"])
                elif kind == "avg_score":
                    score_avg[sentiment] = as_float(r["avg_value"])
                elif kind == "avg_overall":
                    overall_avg = as_float(r["avg_value"])
                    classified = as_int(r["n"])

            top_pos = self.repo.fetch_all(queries.top_articles(filters, "POSITIVE", top_n))
            top_neg = self.repo.fetch_all(queries.top_articles(filters, "NEGATIVE", top_n))
            return ConfidenceResponse(
                thresholds=ConfidenceThresholds(
                    very_high=thresholds.very_high, high=thresholds.high, medium=thresholds.medium
                ),
                classified_articles=classified,
                average_confidence=overall_avg,
                average_label_confidence=SentimentAverages(
                    positive=label_avg.get("positive"),
                    negative=label_avg.get("negative"),
                    neutral=label_avg.get("neutral"),
                ),
                average_scores=SentimentAverages(
                    positive=score_avg.get("positive") if classified else None,
                    negative=score_avg.get("negative") if classified else None,
                    neutral=score_avg.get("neutral") if classified else None,
                ),
                levels=list(levels.values()),
                histogram=bins,
                top_positive=[to_article(r, thresholds) for r in top_pos],
                top_negative=[to_article(r, thresholds) for r in top_neg],
                filters=applied(filters),
            )

        return self.repo.cached(("confidence", top_n, filters.cache_key()), load)
