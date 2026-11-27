"""Shared fixtures. Unit tests never touch Fabric; live tests are opt-in (RUN_LIVE_TESTS=1)."""

from __future__ import annotations

import os
import re
from typing import Any, Callable

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.repository import GoldRepository


def pytest_configure(config):
    config.addinivalue_line("markers", "live: requires a configured Microsoft Fabric connection (RUN_LIVE_TESTS=1)")


def pytest_collection_modifyitems(config, items):
    if os.getenv("RUN_LIVE_TESTS") == "1":
        return
    skip = pytest.mark.skip(reason="set RUN_LIVE_TESTS=1 to run tests against Microsoft Fabric")
    for item in items:
        if "live" in item.keywords:
            item.add_marker(skip)


def make_settings(**overrides: Any) -> Settings:
    values = dict(
        fabric_sql_server="test.datawarehouse.fabric.microsoft.com",
        fabric_database="lk_test",
        fabric_auth_mode="azure_cli",
        cache_ttl_seconds=0,
        environment="test",
        use_system_truststore=False,
    )
    values.update(overrides)
    return Settings(_env_file=None, **values)


Responder = Callable[[str, list[Any]], list[dict[str, Any]]]


class FakeDatabase:
    """Routes SQL to canned rows by regex; records every call."""

    def __init__(self) -> None:
        self.routes: list[tuple[re.Pattern[str], Responder | Exception]] = []
        self.calls: list[tuple[str, list[Any]]] = []

    def on(self, pattern: str, result: list[dict[str, Any]] | Responder | Exception) -> "FakeDatabase":
        responder = result if callable(result) or isinstance(result, Exception) else (lambda _s, _p, r=result: r)
        self.routes.insert(0, (re.compile(pattern, re.S), responder))
        return self

    def fetch_all(self, sql: str, params=()) -> list[dict[str, Any]]:
        params = list(params)
        self.calls.append((sql, params))
        for pattern, responder in self.routes:
            if pattern.search(sql):
                if isinstance(responder, Exception):
                    raise responder
                return responder(sql, params)
        return []

    def fetch_one(self, sql: str, params=()):
        rows = self.fetch_all(sql, params)
        return rows[0] if rows else None

    def ping(self) -> float:
        self.fetch_all("SELECT 1 AS ok")
        return 1.0

    def close(self) -> None:
        pass


@pytest.fixture
def fake_db() -> FakeDatabase:
    return FakeDatabase()


@pytest.fixture
def make_client(fake_db: FakeDatabase):
    def factory(*, categories: bool = False, **settings_overrides: Any) -> TestClient:
        settings = make_settings(**settings_overrides)
        repo = GoldRepository(fake_db, settings, has_categories_json=categories)  # type: ignore[arg-type]
        return TestClient(create_app(settings, repository=repo))

    return factory
