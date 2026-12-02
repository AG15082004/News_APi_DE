from unittest.mock import patch

import pyodbc
import pytest

from app.core.exceptions import (
    ConfigurationError,
    DatabaseAuthenticationError,
    DatabaseQueryError,
    DatabaseUnavailableError,
    QueryTimeoutError,
)
from app.database.connection import Database
from app.database.queries import Thresholds
from app.services.mappers import confidence_level, parse_categories, percentage, to_article
from tests.conftest import make_settings

T = Thresholds()


@pytest.mark.parametrize(
    "value,expected",
    [(0.95, "very_high"), (0.90, "very_high"), (0.8999, "high"), (0.75, "high"), (0.6, "medium"), (0.59, "low"), (None, None)],
)
def test_confidence_level_boundaries(value, expected):
    assert confidence_level(value, T) == expected


@pytest.mark.parametrize(
    "raw,expected",
    [
        ('["business"]', ["business"]),
        ('["Business", "technology", "business", " "]', ["business", "technology"]),
        ('"sports"', ["sports"]),
        ("not json", []),
        (None, []),
        ('{"a": 1}', []),
    ],
)
def test_parse_categories(raw, expected):
    assert parse_categories(raw) == expected


def test_percentage_handles_zero_denominator():
    assert percentage(5, 0) == 0.0
    assert percentage(1, 3) == 33.33


def test_article_mapping_handles_nulls_and_unclassified():
    row = {
        "article_id": "AB" * 32,
        "normalized_url": "https://example.test/a",
        "title": None,
        "description": None,
        "published_at": None,
        "source_name": None,
        "source_url": None,
        "source_country": None,
        "categories_json": None,
        "sentiment": None,
        "is_classified": 0,
        "positive_score": None,
        "negative_score": None,
        "neutral_score": None,
        "confidence": None,
        "sentiment_score": None,
    }
    article = to_article(row, T)
    assert article.id == "ab" * 32
    assert article.sentiment is None and article.confidence_level is None
    assert article.categories == []


# --------------------------------------------------------------------------- connection


def _db(**overrides):
    return Database(make_settings(**overrides))


def test_rejects_non_select_statements():
    with pytest.raises(DatabaseQueryError):
        _db().fetch_all("UPDATE dbo.gnews_gold_sentiment SET sentiment = 'x'")
    with pytest.raises(DatabaseQueryError):
        _db().fetch_all("DELETE FROM x")


def test_unconfigured_database_raises_configuration_error():
    db = Database(make_settings(fabric_sql_server="", fabric_database=""))
    with pytest.raises(ConfigurationError) as info:
        db.fetch_all("SELECT 1")
    assert "FABRIC_SQL_SERVER is not set" in info.value.details


def test_connection_string_is_encrypted_and_read_only():
    cs = _db()._connection_string()
    assert "Encrypt=yes" in cs and "TrustServerCertificate=no" in cs
    assert "ApplicationIntent=ReadOnly" in cs
    assert "PWD" not in cs.upper().replace("APPLICATIONINTENT", "")


def test_interactive_mode_uses_driver_authentication():
    cs = _db(fabric_auth_mode="interactive", fabric_interactive_user="me@contoso.com")._connection_string()
    assert "Authentication=ActiveDirectoryInteractive" in cs
    assert "UID=me@contoso.com" in cs


class _FakeTokens:
    def get_token_struct(self):
        return b"\x00\x00\x00\x00"


@pytest.mark.parametrize(
    "state,expected",
    [("28000", DatabaseAuthenticationError), ("08001", DatabaseUnavailableError), ("HY000", DatabaseUnavailableError)],
)
def test_connect_errors_are_mapped_without_leaking_details(state, expected):
    db = Database(make_settings(), token_provider=_FakeTokens())
    error = pyodbc.OperationalError(state, "[Microsoft] Login failed for user 'secret-principal' token=abc")
    with patch("app.database.connection.pyodbc.connect", side_effect=error):
        with pytest.raises(expected) as info:
            db.fetch_all("SELECT 1")
    assert "secret-principal" not in info.value.message
    assert "token" not in " ".join(info.value.details)


def test_missing_driver_is_a_configuration_error():
    db = Database(make_settings(), token_provider=_FakeTokens())
    with patch("app.database.connection.pyodbc.connect", side_effect=pyodbc.InterfaceError("IM002", "no driver")):
        with pytest.raises(ConfigurationError):
            db.fetch_all("SELECT 1")


class _FakeCursor:
    def __init__(self, error):
        self.error = error

    def execute(self, *_):
        raise self.error

    def close(self):
        pass


class _FakeConn:
    def __init__(self, error):
        self.error = error
        self.closed = False
        self.timeout = 0

    def cursor(self):
        return _FakeCursor(self.error)

    def setdecoding(self, *a, **k):
        pass

    def setencoding(self, *a, **k):
        pass

    def close(self):
        self.closed = True


@pytest.mark.parametrize(
    "state,expected",
    [("HYT00", QueryTimeoutError), ("08S01", DatabaseUnavailableError), ("42S02", DatabaseQueryError)],
)
def test_query_errors_are_mapped_and_broken_connections_discarded(state, expected):
    db = Database(make_settings(), token_provider=_FakeTokens())
    conn = _FakeConn(pyodbc.Error(state, "Invalid object name 'dbo.secret_table'"))
    with patch("app.database.connection.pyodbc.connect", return_value=conn):
        with pytest.raises(expected) as info:
            db.fetch_all("SELECT 1")
    assert "secret_table" not in info.value.message
    assert conn.closed  # not returned to the pool
    assert db._idle.empty()


class _ScriptedConn(_FakeConn):
    """Connection whose cursor succeeds `ok_calls` times, then fails with `error`."""

    def __init__(self, ok_calls, error=None):
        super().__init__(error)
        self.ok_calls = ok_calls

    def cursor(self):
        conn = self

        class _Cursor:
            description = [("ok",)]

            def execute(self, *_):
                if conn.ok_calls <= 0:
                    raise conn.error
                conn.ok_calls -= 1

            def fetchall(self):
                return [(1,)]

            def close(self):
                pass

        return _Cursor()


def test_stale_pooled_connection_is_replaced_and_query_retried_once():
    db = Database(make_settings(), token_provider=_FakeTokens())
    stale = _ScriptedConn(ok_calls=1, error=pyodbc.Error("08S01", "connection forcibly closed"))
    fresh = _ScriptedConn(ok_calls=5)
    with patch("app.database.connection.pyodbc.connect", side_effect=[stale, fresh]) as connect:
        assert db.fetch_all("SELECT 1 AS ok") == [{"ok": 1}]  # opens `stale`, returns it to the pool
        assert db.fetch_all("SELECT 1 AS ok") == [{"ok": 1}]  # stale fails -> discarded -> retried on `fresh`
    assert connect.call_count == 2
    assert stale.closed and not fresh.closed


def test_fresh_connection_failure_is_not_retried():
    db = Database(make_settings(), token_provider=_FakeTokens())
    broken = _ScriptedConn(ok_calls=0, error=pyodbc.Error("08S01", "network"))
    with patch("app.database.connection.pyodbc.connect", return_value=broken) as connect:
        with pytest.raises(DatabaseUnavailableError):
            db.fetch_all("SELECT 1 AS ok")
    assert connect.call_count == 1


def test_idle_connections_are_discarded():
    db = Database(make_settings(db_connection_max_idle_seconds=5), token_provider=_FakeTokens())
    first, second = _ScriptedConn(ok_calls=5), _ScriptedConn(ok_calls=5)
    with patch("app.database.connection.pyodbc.connect", side_effect=[first, second]) as connect:
        db.fetch_all("SELECT 1 AS ok")
        pooled = db._idle.queue[0]
        pooled.last_used -= 10  # pretend it sat idle for 10 seconds
        db.fetch_all("SELECT 1 AS ok")
    assert connect.call_count == 2 and first.closed


def test_connections_use_autocommit_so_reads_see_new_batches():
    """Fabric uses SNAPSHOT isolation: an open implicit transaction would pin a pooled connection to old data."""
    db = Database(make_settings(), token_provider=_FakeTokens())
    with patch("app.database.connection.pyodbc.connect", return_value=_ScriptedConn(ok_calls=1)) as connect:
        db.fetch_all("SELECT 1 AS ok")
    assert connect.call_args.kwargs["autocommit"] is True
    assert connect.call_args.kwargs["readonly"] is True


def test_ttl_cache_does_not_store_values_computed_across_a_clear():
    """A slow query that started before a new batch was detected must not repopulate the cache."""
    from app.services.repository import TTLCache

    cache = TTLCache(60)

    def stale_factory():
        cache.clear()  # new data detected while this (old-snapshot) query was running
        return "stale"

    assert cache.get_or_set("k", stale_factory) == "stale"
    assert cache.get_or_set("k", lambda: "fresh") == "fresh"
    assert cache.get_or_set("k", lambda: "other") == "fresh"
