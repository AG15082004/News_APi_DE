from __future__ import annotations

from app.database.queries import ArticleFilters
from app.schemas.dashboard import CountryItem, SourceItem, SourcesResponse
from app.services.mappers import applied, as_int, sentiment_counts
from app.services.repository import GoldRepository


class SourceService:
    def __init__(self, repo: GoldRepository) -> None:
        self.repo = repo

    def sources(self, filters: ArticleFilters, limit: int) -> SourcesResponse:
        def load() -> SourcesResponse:
            queries = self.repo.queries()
            totals = self.repo.fetch_one(queries.overview(filters))
            source_rows = self.repo.fetch_all(queries.sources(filters, limit))
            country_rows = self.repo.fetch_all(queries.countries(filters))
            return SourcesResponse(
                unique_sources=as_int(totals.get("unique_sources")),
                total_articles=as_int(totals.get("total_articles")),
                items=[
                    SourceItem(
                        source_name=r["source_name"],
                        source_url=r.get("source_url"),
                        countries=as_int(r.get("countries")),
                        **sentiment_counts(r),
                    )
                    for r in source_rows
                ],
                countries=[
                    CountryItem(country=r["country"], sources=as_int(r.get("sources")), **sentiment_counts(r))
                    for r in country_rows
                ],
                filters=applied(filters),
            )

        return self.repo.cached(("sources", limit, filters.cache_key()), load)
