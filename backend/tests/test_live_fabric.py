"""Opt-in integration tests against Microsoft Fabric (RUN_LIVE_TESTS=1, backend/.env configured).

Two kinds of checks:

1. Synthetic fixture rows are passed to the real Fabric SQL engine as an inline derived table
   (no table is created, nothing is written). This verifies the T-SQL semantics that cannot be
   reproduced locally: SCD2 de-duplication, NULL handling, OPENJSON category explosion,
   LIKE escaping, week bucketing and HASHBYTES article IDs.
2. Read-only checks on the real Gold table: API KPIs agree with independent SQL, and paging
   visits every current article exactly once.
"""

from __future__ import annotations

import hashlib
from datetime import date

import pytest

from app.core.config import Settings
from app.core.security import configure_tls
from app.database.connection import Database
from app.database.queries import ArticleFilters
from app.services.article_service import ArticleService
from app.services.dashboard_service import DashboardService
from app.services.repository import GoldRepository
from app.services.source_service import SourceService

pytestmark = pytest.mark.live

COLUMNS = (
    ("normalized_url", "varchar(8000)"),
    ("title", "varchar(8000)"),
    ("description", "varchar(8000)"),
    ("published_at", "date"),
    ("source_name", "varchar(8000)"),
    ("source_url", "varchar(8000)"),
    ("source_country", "varchar(8000)"),
    ("record_hash", "varchar(8000)"),
    ("is_current", "bit"),
    ("sentiment", "varchar(8000)"),
    ("negative_score", "float"),
    ("neutral_score", "float"),
    ("positive_score", "float"),
    ("sentiment_model", "varchar(8000)"),
    ("sentiment_processed_at", "datetime2"),
    ("categories_json", "varchar(8000)"),
)

# url, title, description, published, source, country, hash, current, sentiment, neg, neu, pos, processed, categories
FIXTURE = [
    ("https://t.test/a", "Markets rally on tech earnings", "Strong quarter", "2026-01-01", "Alpha", "in", "h-a2", 1, "POSITIVE", 0.05, 0.05, 0.90, "2026-01-02 10:00", '["business","technology"]'),
    ("https://t.test/a", "Old version", "Historical", "2026-01-01", "Alpha", "in", "h-a1", 0, "NEGATIVE", 0.90, 0.05, 0.05, "2026-01-01 10:00", '["business"]'),
    ("https://t.test/b", "Hospital outbreak 100% confirmed", "Health alert", "2026-01-02", "Beta", "IN ", "h-b2", 1, "NEGATIVE", 0.80, 0.10, 0.10, "2026-01-03 10:00", '["health"]'),
    ("https://t.test/b", "Duplicate current version", "Older duplicate", "2026-01-02", "Beta", "in", "h-b1", 1, "POSITIVE", 0.10, 0.10, 0.80, "2026-01-02 09:00", '["health"]'),
    ("https://t.test/c", "Neutral_story about rupee ₹", None, "2026-01-08", None, None, "h-c", 1, " neutral ", 0.10, 0.80, 0.10, "2026-01-09 10:00", None),
    ("https://t.test/d", "Unscored article", "No model output", "2026-02-01", "Alpha", "in", "h-d", 1, None, None, None, None, "2026-02-02 10:00", "not json"),
    ("", "Empty url", "Excluded", "2026-01-01", "Alpha", "in", "h-e", 1, "POSITIVE", 0.0, 0.0, 1.0, "2026-01-01 10:00", None),
    (None, "Null url", "Excluded", "2026-01-01", "Alpha", "in", "h-f", 1, "POSITIVE", 0.0, 0.0, 1.0, "2026-01-01 10:00", None),
]


def _literal(value, sql_type: str) -> str:
    if value is None:
        return f"CAST(NULL AS {sql_type})"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return f"CAST({value} AS {sql_type})"
    escaped = str(value).replace("'", "''")
    return f"CAST('{escaped}' AS {sql_type})"


def fixture_table_sql() -> str:
    selects = []
    for row in FIXTURE:
        url, title, desc, pub, src, country, rhash, current, sentiment, neg, neu, pos, processed, cats = row
        values = [url, title, desc, pub, src, "https://src.test" if src else None, country, rhash, current,
                  sentiment, neg, neu, pos, "test-model", processed, cats]
        parts = [f"{_literal(v, t)} AS {name}" for v, (name, t) in zip(values, COLUMNS)]
        selects.append("SELECT " + ", ".join(parts))
    return "(\n" + "\nUNION ALL\n".join(selects) + "\n)"


@pytest.fixture(scope="module")
def settings() -> Settings:
    s = Settings(cache_ttl_seconds=0)
    if not s.is_configured:
        pytest.skip("backend/.env is not configured for Fabric")
    configure_tls(s)
    return s


@pytest.fixture(scope="module")
def database(settings):
    db = Database(settings)
    yield db
    db.close()


@pytest.fixture(scope="module")
def fixture_repo(database, settings):
    return GoldRepository(database, settings, table_sql=fixture_table_sql(), has_categories_json=True)


@pytest.fixture(scope="module")
def real_repo(database, settings):
    return GoldRepository(database, settings)


def test_connectivity(database):
    assert database.ping() > 0


# --------------------------------------------------------------------------- fixture semantics


def test_kpis_ignore_history_duplicates_and_invalid_rows(fixture_repo):
    o = DashboardService(fixture_repo).overview(ArticleFilters())
    assert o.total_articles == 4  # a, b, c, d (historical a, duplicate b, empty/null urls excluded)
    assert (o.positive_articles, o.negative_articles, o.neutral_articles) == (1, 1, 1)
    assert o.unclassified_articles == 1  # d has no sentiment
    assert o.unique_sources == 2  # Alpha, Beta (NULL excluded)
    assert o.unique_countries == 1  # 'IN ' and 'in' normalise to 'in'
    assert o.overall_sentiment_score == pytest.approx((0.85 - 0.70 + 0.0) / 3, abs=1e-4)
    assert o.positive_percentage == pytest.approx(33.33)


def test_latest_current_version_wins(fixture_repo):
    page = ArticleService(fixture_repo).list_articles(
        ArticleFilters(sentiment="POSITIVE"), page=1, page_size=10, sort_by="published_at", sort_order="desc"
    )
    assert [a.url for a in page.items] == ["https://t.test/a"]  # b's older POSITIVE duplicate is ignored


def test_categories_explode_and_uncategorized(fixture_repo):
    cats = DashboardService(fixture_repo).categories(ArticleFilters())
    by_name = {c.category: c for c in cats.items}
    assert cats.available and cats.multi_label
    assert by_name["business"].positive == 1 and by_name["business"].total == 1
    assert by_name["technology"].total == 1
    assert by_name["health"].negative == 1 and by_name["health"].total == 1
    assert by_name["uncategorized"].total == 2  # NULL and invalid JSON


def test_category_filters(fixture_repo):
    service = ArticleService(fixture_repo)
    business = service.list_articles(ArticleFilters(category="Business"), page=1, page_size=10, sort_by="title", sort_order="asc")
    assert [a.url for a in business.items] == ["https://t.test/a"]
    assert business.items[0].categories == ["business", "technology"]
    uncategorized = service.list_articles(ArticleFilters(category="uncategorized"), page=1, page_size=10, sort_by="title", sort_order="asc")
    assert {a.url for a in uncategorized.items} == {"https://t.test/c", "https://t.test/d"}


def test_search_is_case_insensitive_and_escapes_wildcards(fixture_repo):
    service = ArticleService(fixture_repo)

    def urls(term):
        return {a.url for a in service.list_articles(ArticleFilters(search=term), page=1, page_size=10, sort_by="title", sort_order="asc").items}

    assert urls("MARKETS") == {"https://t.test/a"}
    assert urls("100%") == {"https://t.test/b"}
    assert urls("l_s") == {"https://t.test/c"}
    assert urls("₹") == {"https://t.test/c"}
    assert urls("health alert") == {"https://t.test/b"}  # description match


def test_date_and_country_filters(fixture_repo):
    service = DashboardService(fixture_repo)
    january = service.overview(ArticleFilters(start_date=date(2026, 1, 1), end_date=date(2026, 1, 31)))
    assert january.total_articles == 3
    unknown = service.overview(ArticleFilters(country="unknown"))
    assert unknown.total_articles == 1


def test_trend_buckets(fixture_repo):
    service = DashboardService(fixture_repo)
    months = {p.period: p.total for p in service.trends(ArticleFilters(), "month").points}
    assert months == {date(2026, 1, 1): 3, date(2026, 2, 1): 1}
    weeks = {p.period: p.total for p in service.trends(ArticleFilters(), "week").points}
    assert weeks == {date(2025, 12, 29): 2, date(2026, 1, 5): 1, date(2026, 1, 26): 1}


def test_pagination_is_stable(fixture_repo):
    service = ArticleService(fixture_repo)
    p1 = service.list_articles(ArticleFilters(), page=1, page_size=3, sort_by="published_at", sort_order="desc")
    p2 = service.list_articles(ArticleFilters(), page=2, page_size=3, sort_by="published_at", sort_order="desc")
    assert [a.url for a in p1.items] == ["https://t.test/d", "https://t.test/c", "https://t.test/b"]
    assert [a.url for a in p2.items] == ["https://t.test/a"]
    assert p1.total_pages == 2


def test_article_id_matches_sha256_and_detail_lookup(fixture_repo):
    expected = hashlib.sha256(b"https://t.test/a").hexdigest()
    detail = ArticleService(fixture_repo).get_article(expected)
    assert detail.id == expected
    assert detail.title == "Markets rally on tech earnings"
    assert detail.sentiment_model == "test-model"


def test_null_fields_are_safe(fixture_repo):
    service = ArticleService(fixture_repo)
    c = service.get_article(hashlib.sha256(b"https://t.test/c").hexdigest())
    assert c.source_name is None and c.country is None and c.description is None
    assert c.sentiment == "neutral"
    d = service.get_article(hashlib.sha256(b"https://t.test/d").hexdigest())
    assert d.sentiment is None and d.confidence is None and d.categories == []


def test_confidence_and_sources(fixture_repo):
    conf = DashboardService(fixture_repo).confidence(ArticleFilters(), top_n=5)
    assert conf.classified_articles == 3
    assert conf.average_label_confidence.positive == pytest.approx(0.9)
    assert [a.url for a in conf.top_negative] == ["https://t.test/b"]
    sources = SourceService(fixture_repo).sources(ArticleFilters(), limit=10)
    names = {s.source_name: s.total for s in sources.items}
    assert names == {"Alpha": 2, "Beta": 1, "Unknown source": 1}


def test_filter_options(fixture_repo):
    options = ArticleService(fixture_repo).filters()
    assert {c.value for c in options.categories} == {"business", "technology", "health", "uncategorized"}
    assert options.total_articles == 4
    assert options.date_range.min_date == date(2026, 1, 1)


# --------------------------------------------------------------------------- real Gold table (read-only)


def test_real_kpis_match_independent_sql(real_repo, database, settings):
    overview = DashboardService(real_repo).overview(ArticleFilters())
    table = settings.fabric_gold_table
    raw = database.fetch_one(
        f"""SELECT COUNT(DISTINCT normalized_url) AS total,
                   COUNT(DISTINCT CASE WHEN UPPER(sentiment) = 'POSITIVE' THEN normalized_url END) AS pos,
                   COUNT(DISTINCT CASE WHEN UPPER(sentiment) = 'NEGATIVE' THEN normalized_url END) AS neg,
                   COUNT(DISTINCT CASE WHEN UPPER(sentiment) = 'NEUTRAL' THEN normalized_url END) AS neu,
                   COUNT(DISTINCT source_name) AS sources
            FROM {table} WHERE is_current = 1 AND normalized_url IS NOT NULL"""
    )
    assert overview.total_articles == raw["total"]
    assert overview.positive_articles == raw["pos"]
    assert overview.negative_articles == raw["neg"]
    assert overview.neutral_articles == raw["neu"]
    assert overview.unique_sources == raw["sources"]


def test_real_metrics_are_consistent_across_endpoints(real_repo):
    filters = ArticleFilters()
    overview = DashboardService(real_repo).overview(filters)
    trend_total = sum(p.total for p in DashboardService(real_repo).trends(filters, "day").points)
    sources = SourceService(real_repo).sources(filters, limit=100)
    articles = ArticleService(real_repo).list_articles(filters, page=1, page_size=1, sort_by="published_at", sort_order="desc")
    assert trend_total == overview.total_articles  # published_at has no NULLs in Gold today
    assert sum(s.total for s in sources.items) == overview.total_articles
    assert articles.total == overview.total_articles
    for sentiment, expected in (("POSITIVE", overview.positive_articles), ("NEGATIVE", overview.negative_articles)):
        assert DashboardService(real_repo).overview(ArticleFilters(sentiment=sentiment)).total_articles == expected


def test_real_pagination_visits_each_article_once(real_repo):
    service = ArticleService(real_repo)
    first = service.list_articles(ArticleFilters(), page=1, page_size=25, sort_by="published_at", sort_order="desc")
    ids = [a.id for a in first.items]
    for page in range(2, first.total_pages + 1):
        ids += [a.id for a in service.list_articles(ArticleFilters(), page=page, page_size=25, sort_by="published_at", sort_order="desc").items]
    assert len(ids) == first.total == len(set(ids))
