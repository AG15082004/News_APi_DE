from datetime import date

import pytest

from app.database.queries import ArticleFilters, GoldQueries, SORT_COLUMNS

TABLE = "[dbo].[gnews_gold_sentiment]"


def q(categories=False):
    return GoldQueries(TABLE, has_categories_json=categories)


def test_base_query_filters_current_and_deduplicates_versions():
    sql = q().overview(ArticleFilters()).sql
    assert "g.is_current = 1" in sql
    assert "PARTITION BY g.normalized_url" in sql
    assert "version_rank = 1" in sql
    assert "COUNT(DISTINCT normalized_url) AS total_articles" in sql


def test_all_filters_are_parameterised_in_order():
    f = ArticleFilters(
        start_date=date(2026, 1, 1),
        end_date=date(2026, 1, 31),
        sentiment="POSITIVE",
        source="The Hindu",
        country="IN",
        search="Rally'; DROP TABLE x --",
    )
    query = q().overview(f)
    assert query.params == [
        date(2026, 1, 1),
        date(2026, 1, 31),
        "POSITIVE",
        "The Hindu",
        "in",
        "%rally'; drop table x --%",
        "%rally'; drop table x --%",
    ]
    assert "DROP TABLE" not in query.sql  # user input only travels as parameters
    assert query.sql.count("?") == len(query.params)


def test_search_escapes_like_wildcards():
    query = q().article_count(ArticleFilters(search="100%_"))
    assert query.params == ["%100\\%\\_%", "%100\\%\\_%"]
    assert "ESCAPE '\\'" in query.sql


def test_category_filter_uses_openjson_when_available():
    query = q(categories=True).article_count(ArticleFilters(category="Business"))
    assert "OPENJSON(a.categories_json)" in query.sql
    assert query.params == ["business"]


def test_uncategorized_filter():
    query = q(categories=True).article_count(ArticleFilters(category="uncategorized"))
    assert "NOT EXISTS (SELECT 1 FROM OPENJSON(a.categories_json)" in query.sql
    assert query.params == []


def test_categories_column_not_referenced_when_unavailable():
    sql = q(categories=False).filter_options().sql
    assert "g.categories_json" not in sql
    with pytest.raises(RuntimeError):
        q(categories=False).categories(ArticleFilters())


def test_unknown_country_filter_matches_nulls():
    query = q().article_count(ArticleFilters(country="unknown"))
    assert "a.source_country IS NULL" in query.sql
    assert query.params == []


@pytest.mark.parametrize("sort_by", sorted(SORT_COLUMNS))
def test_page_query_uses_whitelisted_sort_and_stable_tiebreak(sort_by):
    query = q().article_page(ArticleFilters(), sort_by, "asc", 40, 20)
    assert f"{SORT_COLUMNS[sort_by]} ASC" in query.sql
    assert "normalized_url ASC" in query.sql
    assert query.params[-2:] == [40, 20]


def test_unknown_sort_column_is_rejected():
    with pytest.raises(KeyError):
        q().article_page(ArticleFilters(), "title; DROP TABLE x", "asc", 0, 10)


def test_trend_granularities():
    for granularity in ("day", "week", "month"):
        assert "GROUP BY period" in q().trends(ArticleFilters(), granularity).sql


def test_confidence_thresholds_are_parameters():
    query = q().confidence_summary(ArticleFilters())
    assert query.params == [0.90, 0.75, 0.60]


# --------------------------------------------------------------------------- new records / freshness


def test_latest_batch_flags_new_articles_using_source_batch_id():
    sql = GoldQueries(TABLE, has_categories_json=False, has_source_batch_id=True).overview(ArticleFilters()).sql
    assert "g.source_batch_id" in sql
    assert "MAX(ca.batch_id) OVER ()" in sql
    assert "AS new_articles" in sql


def test_batch_falls_back_to_processed_timestamp_without_batch_column():
    sql = q().data_version().sql
    assert "source_batch_id" not in sql
    assert "CONVERT(varchar(30), g.sentiment_processed_at, 121)" in sql
    assert "MAX(batch_id) AS latest_batch_id" in sql


def test_article_queries_return_is_new():
    assert "is_new" in q().article_page(ArticleFilters(), "published_at", "desc", 0, 20).sql.split("FROM filtered")[0][-400:]
    assert "is_new" in q().article_by_id("ab").sql


def test_facet_options_drop_nothing_but_apply_given_filters():
    from datetime import date

    from app.database.queries import ArticleFilters, GoldQueries

    q = GoldQueries("dbo.t", has_categories_json=True)
    f = ArticleFilters(start_date=date(2026, 11, 30), end_date=date(2026, 11, 30), category="business", country="in")
    src = q.facet_options(f, "source")
    assert "GROUP BY source_name" in src.sql
    assert "business" in src.params and "in" in src.params
    assert "OPENJSON(f.categories_json)" in q.facet_options(f, "category").sql
    assert "source_country" in q.facet_options(f, "country").sql
