"""Gold `categories` read from OneLake: live-row selection, SQL wiring and graceful fallback."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from unittest.mock import MagicMock

from app.database.connection import _bind_long_strings
from app.database.onelake import OneLakeCategoryReader, normalize_categories
from app.database.queries import ArticleFilters, GoldQueries
from app.services.repository import GoldRepository
from tests.conftest import FakeDatabase, make_settings

TABLE = "[dbo].[gnews_gold_sentiment]"
OLD = datetime(2026, 11, 26, 12, 0, tzinfo=timezone.utc)
NEW = datetime(2026, 11, 27, 18, 34, tzinfo=timezone.utc)


def onelake_settings(**overrides):
    return make_settings(
        fabric_workspace_id="de8cc75d-d2d1-48ec-b2a1-e6cd1781f5a6",
        fabric_lakehouse_id="9c0e4f76-641d-48aa-932b-d5a9e2fb1667",
        **overrides,
    )


def parquet_row(file, url, record_hash="h1", categories='["politics"]', is_current=True, processed=None):
    return {
        "file_path": f"https://onelake.dfs.fabric.microsoft.com/ws/lh/Tables/dbo/gnews_gold_sentiment/{file}",
        "normalized_url": url,
        "record_hash": record_hash,
        "is_current": is_current,
        "sentiment_processed_at": processed or datetime(2026, 11, 27),
        "categories": categories,
    }


def reader_with(rows, files):
    reader = OneLakeCategoryReader(onelake_settings(), MagicMock())
    reader.list_files = lambda: files  # type: ignore[method-assign]
    reader.fetch_rows = lambda: rows  # type: ignore[method-assign]
    return reader


# --------------------------------------------------------------------------- reader


def test_settings_build_onelake_table_url():
    s = onelake_settings()
    assert s.onelake_categories_configured
    assert s.onelake_table_url == (
        "https://onelake.dfs.fabric.microsoft.com/de8cc75d-d2d1-48ec-b2a1-e6cd1781f5a6/"
        "9c0e4f76-641d-48aa-932b-d5a9e2fb1667/Tables/dbo/gnews_gold_sentiment"
    )
    assert not make_settings().onelake_categories_configured  # no IDs -> feature off
    assert not onelake_settings(fabric_auth_mode="interactive").onelake_categories_configured


def test_newest_file_wins_for_rows_rewritten_with_deletion_vectors():
    rows = [
        parquet_row("old.parquet", "https://a", categories='["business"]'),
        parquet_row("new.parquet", "https://a", categories='["business","technology"]'),
    ]
    mapping = json.loads(reader_with(rows, {"old.parquet": OLD, "new.parquet": NEW}).load())
    assert mapping == [{"u": "https://a", "c": ["business", "technology"]}]


def test_only_current_latest_version_and_listed_files_are_used():
    rows = [
        parquet_row("f1.parquet", "https://a", record_hash="v1", categories='["sports"]', processed=datetime(2026, 11, 26)),
        parquet_row("f2.parquet", "https://a", record_hash="v2", categories='["health"]', processed=datetime(2026, 11, 27)),
        parquet_row("f2.parquet", "https://b", categories='["environment"]', is_current=False),
        parquet_row("vacuumed.parquet", "https://c", categories='["politics"]'),
        parquet_row("f2.parquet", "https://d", categories="[]"),
    ]
    mapping = json.loads(reader_with(rows, {"f1.parquet": OLD, "f2.parquet": NEW}).load())
    assert mapping == [{"u": "https://a", "c": ["health"]}]


def test_normalize_categories():
    assert normalize_categories('[" Business ","business","Tech"]') == ["business", "tech"]
    assert normalize_categories(None) == []
    assert normalize_categories("not json") == []
    assert normalize_categories('"single"') == ["single"]


# --------------------------------------------------------------------------- SQL


def test_category_map_is_first_parameter_and_joined_on_url():
    m = '[{"u":"https://a","c":["politics"]}]'
    q = GoldQueries(TABLE, has_categories_json=False, category_map_json=m)
    query = q.overview(ArticleFilters(sentiment="POSITIVE", category="politics"))
    assert query.sql.lstrip().startswith("WITH category_map AS")
    assert "LEFT JOIN category_map AS cm ON cm.normalized_url = g.normalized_url" in query.sql
    assert query.params == [m, "POSITIVE", "politics"]
    assert q.has_categories_json
    assert "OPENJSON(f.categories_json)" in q.categories(ArticleFilters()).sql


def test_categories_json_column_takes_precedence_over_map():
    q = GoldQueries(TABLE, has_categories_json=True, category_map_json="[]")
    query = q.overview(ArticleFilters())
    assert "category_map" not in query.sql
    assert query.params == []


def test_long_string_parameters_are_bound_as_nvarchar_max():
    cursor = MagicMock()
    _bind_long_strings(cursor, ["short", "x" * 5000, 3])
    sizes = cursor.setinputsizes.call_args.args[0]
    assert sizes[0] is None and sizes[2] is None and sizes[1][1:] == (0, 0)
    cursor.reset_mock()
    _bind_long_strings(cursor, ["short"])
    cursor.setinputsizes.assert_not_called()


# --------------------------------------------------------------------------- repository


class FakeReader:
    def __init__(self, result):
        self.result, self.calls = result, 0

    def load(self):
        self.calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def schema_db():
    db = FakeDatabase()
    db.on(r"INFORMATION_SCHEMA\.COLUMNS", [{"column_name": c, "data_type": "varchar"} for c in (
        "normalized_url", "title", "description", "published_at", "source_name", "source_url",
        "source_country", "record_hash", "is_current", "sentiment", "negative_score", "neutral_score",
        "positive_score", "sentiment_model", "sentiment_processed_at", "source_batch_id")])
    return db


def test_repository_uses_onelake_map_and_caches_it():
    reader = FakeReader('[{"u":"https://a","c":["politics"]}]')
    repo = GoldRepository(schema_db(), onelake_settings(), category_reader=reader)  # type: ignore[arg-type]
    assert repo.has_categories_json()
    assert repo.queries().category_map_json == reader.result
    repo.queries()
    assert reader.calls == 1
    repo.observe_data_version("v1")
    repo.observe_data_version("v2")  # new batch -> categories re-read
    repo.queries()
    assert reader.calls == 2


def test_repository_falls_back_without_categories_when_onelake_fails():
    reader = FakeReader(RuntimeError("HTTP 403"))
    repo = GoldRepository(schema_db(), onelake_settings(), category_reader=reader)  # type: ignore[arg-type]
    assert repo.has_categories_json() is False
    assert repo.queries().category_map_json is None
    assert reader.calls == 1  # failure is cached briefly, not retried on every request
