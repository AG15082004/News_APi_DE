from __future__ import annotations

import math
from dataclasses import replace

from app.core.exceptions import NotFoundError
from app.database.queries import ArticleFilters
from app.schemas.articles import (
    ArticleDetail,
    ArticleListResponse,
    FilterCapabilities,
    FilterFacetsResponse,
    FilterOption,
    FiltersResponse,
)
from app.schemas.common import DateRange
from app.services.mappers import applied, as_date, as_int, to_article, to_article_detail
from app.services.repository import GoldRepository

_SENTIMENT_ORDER = {"positive": 0, "neutral": 1, "negative": 2}


class ArticleService:
    def __init__(self, repo: GoldRepository) -> None:
        self.repo = repo

    def list_articles(
        self, filters: ArticleFilters, *, page: int, page_size: int, sort_by: str, sort_order: str
    ) -> ArticleListResponse:
        queries = self.repo.queries()
        total = as_int(
            self.repo.cached(
                ("article_count", filters.cache_key()),
                lambda: self.repo.fetch_one(queries.article_count(filters)).get("total"),
            )
        )
        total_pages = max(math.ceil(total / page_size), 1) if total else 0
        items = []
        if total and (page - 1) * page_size < total:
            rows = self.repo.fetch_all(
                queries.article_page(filters, sort_by, sort_order, (page - 1) * page_size, page_size)
            )
            items = [to_article(r, self.repo.thresholds) for r in rows]
        return ArticleListResponse(
            items=items,
            page=page,
            page_size=page_size,
            total=total,
            total_pages=total_pages,
            sort_by=sort_by,
            sort_order=sort_order,
            filters=applied(filters),
        )

    def get_article(self, article_id: str) -> ArticleDetail:
        row = self.repo.fetch_one(self.repo.queries().article_by_id(article_id))
        if not row:
            raise NotFoundError("Article not found or no longer current.")
        return to_article_detail(row, self.repo.thresholds)

    def filters(self) -> FiltersResponse:
        def load() -> FiltersResponse:
            queries = self.repo.queries()
            rows = self.repo.fetch_all(queries.filter_options())
            buckets: dict[str, list[FilterOption]] = {"source": [], "country": [], "sentiment": [], "category": []}
            date_range = DateRange()
            total = 0
            for r in rows:
                if r["kind"] == "date_range":
                    date_range = DateRange(min_date=as_date(r["min_date"]), max_date=as_date(r["max_date"]))
                    total = as_int(r["n"])
                elif r["kind"] in buckets and r["value"] is not None:
                    value = str(r["value"]).lower() if r["kind"] in ("sentiment", "category") else str(r["value"])
                    buckets[r["kind"]].append(FilterOption(value=value, count=as_int(r["n"])))
            by_name = lambda o: o.value.lower()  # noqa: E731
            return FiltersResponse(
                categories=sorted(buckets["category"], key=by_name),
                sentiments=sorted(buckets["sentiment"], key=lambda o: _SENTIMENT_ORDER.get(o.value, 9)),
                sources=sorted(buckets["source"], key=by_name),
                countries=sorted(buckets["country"], key=by_name),
                date_range=date_range,
                total_articles=total,
                capabilities=FilterCapabilities(categories=queries.has_categories_json),
            )

        return self.repo.cached(("filters",), load)

    def facets(self, filters: ArticleFilters) -> FilterFacetsResponse:
        """Options for the source/category/country dropdowns that exist within the other active filters."""

        def load() -> FilterFacetsResponse:
            queries = self.repo.queries()

            def options(kind: str, scope: ArticleFilters) -> list[FilterOption]:
                rows = self.repo.fetch_all(queries.facet_options(scope, kind))
                items = [
                    FilterOption(
                        value=str(r["value"]).lower() if kind == "category" else str(r["value"]),
                        count=as_int(r["n"]),
                    )
                    for r in rows
                    if r["value"] is not None
                ]
                return sorted(items, key=lambda o: o.value.lower())

            return FilterFacetsResponse(
                sources=options("source", replace(filters, source=None)),
                countries=options("country", replace(filters, country=None)),
                categories=options("category", replace(filters, category=None)) if queries.has_categories_json else [],
                filters=applied(filters),
            )

        return self.repo.cached(("facets", filters.cache_key()), load)
