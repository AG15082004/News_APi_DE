"""Endpoint tests with a fake database (no Fabric access needed)."""

from datetime import date, datetime

from app.core.exceptions import DatabaseUnavailableError, QueryTimeoutError

OVERVIEW_ROW = {
    "total_articles": 10,
    "classified_articles": 9,
    "positive_articles": 3,
    "negative_articles": 2,
    "neutral_articles": 4,
    "overall_sentiment_score": 0.123456,
    "average_confidence": 0.8,
    "unique_sources": 4,
    "unique_countries": 2,
    "min_published_at": date(2026, 11, 1),
    "max_published_at": date(2026, 11, 18),
    "last_processed_at": datetime(2026, 11, 19, 12, 0),
}


def article_row(i: int, **overrides):
    row = {
        "article_id": f"{i:064X}",
        "normalized_url": f"https://news.test/{i}",
        "title": f"Headline {i}",
        "description": "desc",
        "published_at": date(2026, 11, 18),
        "source_name": "Source A",
        "source_url": "https://news.test",
        "source_country": "in",
        "categories_json": '["business"]',
        "sentiment": "POSITIVE",
        "is_classified": 1,
        "positive_score": 0.91,
        "negative_score": 0.04,
        "neutral_score": 0.05,
        "confidence": 0.91,
        "sentiment_score": 0.87,
        "sentiment_model": "cardiffnlp/twitter-roberta-base-sentiment-latest",
        "sentiment_processed_at": datetime(2026, 11, 19),
    }
    row.update(overrides)
    return row


# --------------------------------------------------------------------------- health


def test_health_reports_missing_configuration(make_client):
    client = make_client(fabric_sql_server="", fabric_database="")
    body = client.get("/api/health").json()
    assert body["status"] == "degraded"
    assert body["database"]["status"] == "not_configured"
    assert "FABRIC_SQL_SERVER is not set" in body["database"]["details"]


def test_health_ok(make_client, fake_db):
    body = make_client().get("/api/health").json()
    assert body["status"] == "ok" and body["database"]["status"] == "ok"


def test_health_database_error(make_client, fake_db):
    fake_db.on(r"SELECT 1 AS ok", DatabaseUnavailableError())
    body = make_client().get("/api/health").json()
    assert body["status"] == "degraded"
    assert body["database"]["code"] == "database_unavailable"


# --------------------------------------------------------------------------- overview


def test_overview_calculates_percentages_over_classified(make_client, fake_db):
    fake_db.on(r"AS total_articles", [OVERVIEW_ROW])
    body = make_client().get("/api/dashboard/overview").json()
    assert body["total_articles"] == 10
    assert body["unclassified_articles"] == 1
    assert body["positive_percentage"] == 33.33  # 3 / 9 classified
    assert body["neutral_percentage"] == 44.44
    assert body["overall_sentiment_score"] == 0.1235
    assert body["data_range"] == {"min_date": "2026-11-01", "max_date": "2026-11-18"}


def test_overview_empty_dataset(make_client, fake_db):
    empty = {k: (0 if "articles" in k or "unique" in k else None) for k in OVERVIEW_ROW}
    fake_db.on(r"AS total_articles", [empty])
    body = make_client().get("/api/dashboard/overview").json()
    assert body["total_articles"] == 0
    assert body["positive_percentage"] == 0.0
    assert body["overall_sentiment_score"] is None


def test_filters_are_passed_as_parameters(make_client, fake_db):
    fake_db.on(r"AS total_articles", [OVERVIEW_ROW])
    make_client().get(
        "/api/dashboard/overview",
        params={"start_date": "2026-11-01", "end_date": "2026-11-30", "sentiment": "Negative", "source": "BBC"},
    )
    sql, params = fake_db.calls[-1]
    assert params == [date(2026, 11, 1), date(2026, 11, 30), "NEGATIVE", "BBC"]
    assert "BBC" not in sql


def test_invalid_date_range(make_client):
    response = make_client().get("/api/dashboard/overview", params={"start_date": "2026-12-01", "end_date": "2026-11-01"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "bad_request"


def test_invalid_sentiment_value(make_client):
    response = make_client().get("/api/dashboard/overview", params={"sentiment": "angry"})
    assert response.status_code == 422
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    assert "angry" not in str(body)  # raw input is not echoed


def test_invalid_date_format(make_client):
    response = make_client().get("/api/dashboard/overview", params={"start_date": "18-11-2026"})
    assert response.status_code == 422


# --------------------------------------------------------------------------- failure handling


def test_database_failure_returns_503_without_internals(make_client, fake_db):
    fake_db.on(r"AS total_articles", DatabaseUnavailableError())
    response = make_client().get("/api/dashboard/overview")
    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "database_unavailable"
    assert body["error"]["request_id"] == response.headers["X-Request-ID"]
    assert "SELECT" not in response.text


def test_query_timeout_returns_504(make_client, fake_db):
    fake_db.on(r"GROUP BY period", QueryTimeoutError())
    assert make_client().get("/api/dashboard/trends").status_code == 504


def test_unexpected_error_is_generic(make_client, fake_db):
    from fastapi.testclient import TestClient

    fake_db.on(r"AS total_articles", RuntimeError("password=hunter2"))
    client = TestClient(make_client().app, raise_server_exceptions=False)
    response = client.get("/api/dashboard/overview")
    assert response.status_code == 500
    assert "hunter2" not in response.text
    assert response.json()["error"]["code"] == "internal_error"


# --------------------------------------------------------------------------- trends / categories / sources


def test_trends(make_client, fake_db):
    fake_db.on(
        r"GROUP BY period",
        [{"period": date(2026, 11, 18), "total": 5, "positive": 1, "negative": 1, "neutral": 3, "avg_sentiment_score": 0.05}],
    )
    body = make_client().get("/api/dashboard/trends", params={"granularity": "week"}).json()
    assert body["granularity"] == "week"
    assert body["points"][0]["period"] == "2026-11-18"


def test_trends_rejects_unknown_granularity(make_client):
    assert make_client().get("/api/dashboard/trends", params={"granularity": "hour"}).status_code == 422


def test_categories_unavailable_is_explicit(make_client, fake_db):
    body = make_client(categories=False).get("/api/dashboard/categories").json()
    assert body["available"] is False
    assert body["message"] == "Category data is not available yet."
    assert body["items"] == []


def test_category_filter_rejected_when_unavailable(make_client):
    response = make_client(categories=False).get("/api/articles", params={"category": "business"})
    assert response.status_code == 400


def test_categories_available(make_client, fake_db):
    fake_db.on(
        r"FROM exploded",
        [
            {"category": "business", "total": 3, "positive": 2, "negative": 0, "neutral": 1, "avg_sentiment_score": 0.4},
            {"category": "uncategorized", "total": 1, "positive": 0, "negative": 1, "neutral": 0, "avg_sentiment_score": -0.6},
        ],
    )
    fake_db.on(r"AS multi_category_articles", [{"multi_category_articles": 1}])
    body = make_client(categories=True).get("/api/dashboard/categories").json()
    assert body["available"] and body["multi_label"]
    assert [i["category"] for i in body["items"]] == ["business", "uncategorized"]


def test_sources(make_client, fake_db):
    fake_db.on(r"AS total_articles", [OVERVIEW_ROW])
    fake_db.on(
        r"MAX\(source_url\)",
        [{"source_name": "Source A", "source_url": None, "countries": 1, "total": 6, "positive": 2, "negative": 1, "neutral": 3, "avg_sentiment_score": 0.1}],
    )
    fake_db.on(
        r"AS country",
        [{"country": "unknown", "sources": 1, "total": 2, "positive": 0, "negative": 0, "neutral": 2, "avg_sentiment_score": 0.0}],
    )
    body = make_client().get("/api/dashboard/sources", params={"limit": 5}).json()
    assert body["unique_sources"] == 4
    assert body["items"][0]["source_name"] == "Source A"
    assert body["countries"][0]["country"] == "unknown"
    assert fake_db.calls[1][1][-1] == 5  # TOP (?) parameter


def test_confidence(make_client, fake_db):
    fake_db.on(
        r"'avg_overall'",
        [
            {"kind": "level", "sentiment": "POSITIVE", "bucket": "very_high", "n": 2, "avg_value": 0.95},
            {"kind": "bin", "sentiment": "NEGATIVE", "bucket": "6", "n": 3, "avg_value": 0.65},
            {"kind": "avg_label", "sentiment": "NEUTRAL", "bucket": "all", "n": 4, "avg_value": 0.77},
            {"kind": "avg_score", "sentiment": "POSITIVE", "bucket": "all", "n": 9, "avg_value": 0.2},
            {"kind": "avg_overall", "sentiment": "ALL", "bucket": "all", "n": 9, "avg_value": 0.74},
        ],
    )
    fake_db.on(r"TOP \(\?\).*WHERE is_classified = 1 AND sentiment = \?", [article_row(1)])
    body = make_client().get("/api/dashboard/confidence").json()
    assert body["classified_articles"] == 9
    assert body["levels"][0] == {"sentiment": "positive", "very_high": 2, "high": 0, "medium": 0, "low": 0}
    assert body["histogram"][6]["negative"] == 3
    assert body["average_label_confidence"]["neutral"] == 0.77
    assert body["top_positive"][0]["confidence_level"] == "very_high"


# --------------------------------------------------------------------------- articles


def test_article_pagination(make_client, fake_db):
    fake_db.on(r"SELECT COUNT\(\*\) AS total FROM filtered", [{"total": 45}])
    fake_db.on(r"OFFSET \? ROWS", lambda sql, params: [article_row(i) for i in range(params[-1])][:5])
    body = make_client().get("/api/articles", params={"page": 3, "page_size": 20, "sort_by": "confidence", "sort_order": "asc"}).json()
    assert body["total"] == 45 and body["total_pages"] == 3 and body["page"] == 3
    sql, params = fake_db.calls[-1]
    assert params[-2:] == [40, 20]
    assert "confidence ASC" in sql
    assert body["items"][0]["categories"] == ["business"]
    assert body["items"][0]["id"] == f"{0:064x}"


def test_page_beyond_end_returns_empty_without_query(make_client, fake_db):
    fake_db.on(r"SELECT COUNT\(\*\) AS total FROM filtered", [{"total": 5}])
    body = make_client().get("/api/articles", params={"page": 4, "page_size": 5}).json()
    assert body["items"] == [] and body["total_pages"] == 1
    assert not any("OFFSET" in sql for sql, _ in fake_db.calls)


def test_empty_article_list(make_client, fake_db):
    fake_db.on(r"SELECT COUNT\(\*\) AS total FROM filtered", [{"total": 0}])
    body = make_client().get("/api/articles").json()
    assert body == {**body, "items": [], "total": 0, "total_pages": 0}


def test_page_size_limit(make_client):
    response = make_client(max_page_size=50, default_page_size=20).get("/api/articles", params={"page_size": 51})
    assert response.status_code == 400


def test_invalid_sort_column(make_client):
    assert make_client().get("/api/articles", params={"sort_by": "record_hash"}).status_code == 422


def test_article_detail_and_not_found(make_client, fake_db):
    article_id = "a" * 64
    fake_db.on(r"WHERE article_id = \?", lambda sql, params: [article_row(7)] if params[-1] == article_id.upper() else [])
    detail = make_client().get(f"/api/articles/{article_id}").json()
    assert detail["sentiment_model"] == "cardiffnlp/twitter-roberta-base-sentiment-latest"
    missing = make_client().get(f"/api/articles/{'b' * 64}")
    assert missing.status_code == 404
    assert make_client().get("/api/articles/not-a-hash").status_code == 422


def test_filters_endpoint(make_client, fake_db):
    fake_db.on(
        r"'date_range'",
        [
            {"kind": "source", "value": "Zeta", "n": 1, "min_date": None, "max_date": None},
            {"kind": "source", "value": "alpha", "n": 2, "min_date": None, "max_date": None},
            {"kind": "country", "value": "in", "n": 3, "min_date": None, "max_date": None},
            {"kind": "sentiment", "value": "NEGATIVE", "n": 1, "min_date": None, "max_date": None},
            {"kind": "sentiment", "value": "POSITIVE", "n": 2, "min_date": None, "max_date": None},
            {"kind": "date_range", "value": None, "n": 3, "min_date": date(2026, 11, 1), "max_date": date(2026, 11, 18)},
        ],
    )
    body = make_client().get("/api/filters").json()
    assert [s["value"] for s in body["sources"]] == ["alpha", "Zeta"]
    assert [s["value"] for s in body["sentiments"]] == ["positive", "negative"]
    assert body["total_articles"] == 3
    assert body["capabilities"] == {"categories": False}


def test_cors_allows_configured_origin_only(make_client):
    client = make_client(cors_origins="http://localhost:5173")
    ok = client.options("/api/health", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options("/api/health", headers={"Origin": "http://evil.test", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


def test_openapi_documents_all_endpoints(make_client):
    paths = make_client().get("/openapi.json").json()["paths"]
    for path in [
        "/api/health",
        "/api/dashboard/overview",
        "/api/dashboard/trends",
        "/api/dashboard/categories",
        "/api/dashboard/sources",
        "/api/dashboard/confidence",
        "/api/articles",
        "/api/articles/{article_id}",
        "/api/filters",
    ]:
        assert path in paths


def test_production_hides_error_details_and_internal_names(make_client, fake_db):
    from app.core.exceptions import ConfigurationError

    fake_db.on(r"AS total_articles", ConfigurationError(details=["FABRIC_SQL_SERVER is not set"]))
    response = make_client(environment="production").get("/api/dashboard/overview")
    body = response.json()["error"]
    assert response.status_code == 503
    assert body["details"] == []
    assert "Fabric" not in response.text
    health = make_client(environment="production", fabric_sql_server="").get("/api/health").json()
    assert health["database"]["details"] == []


# --------------------------------------------------------------------------- freshness / new records


def _version_row(batch: str, total: int, new: int):
    return [{
        "latest_batch_id": batch,
        "last_processed_at": datetime(2026, 11, 27, 18, 34),
        "max_published_at": date(2026, 11, 27),
        "total_articles": total,
        "new_articles": new,
    }]


def test_freshness_detects_new_batch_and_clears_cache(make_client, fake_db):
    client = make_client(cache_ttl_seconds=600)
    repo = client.app.state.repository
    fake_db.on(r"MAX\(batch_id\) AS latest_batch_id", _version_row("20261127_183131_1", 132, 62))

    first = client.get("/api/dashboard/freshness").json()
    assert first["latest_batch_id"] == "20261127_183131_1"
    assert first["new_articles"] == 62
    assert first["changed"] is False  # first observation is the baseline

    repo.cache.get_or_set("sentinel", lambda: 1)
    repo.freshness_cache.clear()
    fake_db.on(r"MAX\(batch_id\) AS latest_batch_id", _version_row("20261128_183131_1", 190, 58))
    second = client.get("/api/dashboard/freshness").json()
    assert second["changed"] is True
    assert second["data_version"] != first["data_version"]
    assert repo.cache.get_or_set("sentinel", lambda: 2) == 2  # cache was cleared


def test_freshness_refresh_bypasses_server_caches(make_client, fake_db):
    client = make_client(cache_ttl_seconds=600)
    repo = client.app.state.repository
    fake_db.on(r"MAX\(batch_id\) AS latest_batch_id", _version_row("20261127_183131_1", 132, 62))
    client.get("/api/dashboard/freshness")
    repo.cache.get_or_set("sentinel", lambda: 1)

    # A new row lands; a plain check is still answered from the freshness cache...
    fake_db.on(r"MAX\(batch_id\) AS latest_batch_id", _version_row("20261127_183131_1", 133, 63))
    assert client.get("/api/dashboard/freshness").json()["total_articles"] == 132
    # ...but refresh=true drops both caches and reads Fabric again.
    response = client.get("/api/dashboard/freshness", params={"refresh": "true"})
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["total_articles"] == 133
    assert repo.cache.get_or_set("sentinel", lambda: 2) == 2


def test_overview_and_articles_expose_new_records(make_client, fake_db):
    client = make_client()
    fake_db.on(r"FROM filtered;", [{**OVERVIEW_ROW, "new_articles": 4}])
    assert client.get("/api/dashboard/overview").json()["new_articles"] == 4

    fake_db.on(r"COUNT\(\*\) AS total FROM filtered", [{"total": 2}])
    fake_db.on(r"OFFSET \? ROWS", [article_row(1, is_new=1), article_row(2, is_new=0)])
    items = client.get("/api/articles").json()["items"]
    assert [a["is_new"] for a in items] == [True, False]
