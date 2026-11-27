"""Shared data access for services: schema detection, query construction and short-lived caching."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable

from app.core.config import Settings
from app.core.exceptions import SchemaError
from app.core.logging import get_logger
from app.core.security import quote_identifier
from app.database.connection import Database
from app.database.queries import REQUIRED_COLUMNS, SCHEMA_QUERY, GoldQueries, Query, Thresholds

logger = get_logger(__name__)


class TTLCache:
    def __init__(self, ttl_seconds: int, max_entries: int = 512) -> None:
        self.ttl = ttl_seconds
        self.max_entries = max_entries
        self._data: dict[Any, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get_or_set(self, key: Any, factory: Callable[[], Any]) -> Any:
        if self.ttl <= 0:
            return factory()
        now = time.monotonic()
        with self._lock:
            hit = self._data.get(key)
            if hit and hit[0] > now:
                return hit[1]
        value = factory()  # computed outside the lock; a rare duplicate query is acceptable
        with self._lock:
            if len(self._data) >= self.max_entries:
                for expired in [k for k, (exp, _) in self._data.items() if exp <= now] or list(self._data)[:64]:
                    self._data.pop(expired, None)
            self._data[key] = (now + self.ttl, value)
        return value

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


class GoldRepository:
    def __init__(
        self,
        database: Database,
        settings: Settings,
        *,
        table_sql: str | None = None,
        has_categories_json: bool | None = None,
    ) -> None:
        """``table_sql``/``has_categories_json`` override schema detection (used by integration tests)."""
        self.db = database
        self.settings = settings
        self.thresholds = Thresholds(
            very_high=settings.confidence_very_high,
            high=settings.confidence_high,
            medium=settings.confidence_medium,
        )
        self._table_sql = table_sql or quote_identifier(settings.fabric_gold_table)
        self._fixed_categories = has_categories_json
        self.cache = TTLCache(settings.cache_ttl_seconds)
        self._schema_cache = TTLCache(settings.schema_cache_ttl_seconds, max_entries=4)

    # ------------------------------------------------------------------ schema
    def _detect_schema(self) -> dict[str, str]:
        schema, table = self.settings.table_parts
        rows = self.db.fetch_all(SCHEMA_QUERY, [schema, table])
        columns = {row["column_name"].lower(): row["data_type"].lower() for row in rows}
        if not columns:
            raise SchemaError(
                f"Table {self.settings.fabric_gold_table} was not found on the SQL analytics endpoint.",
                details=[
                    "Confirm FABRIC_DATABASE / FABRIC_GOLD_TABLE.",
                    "Refresh the SQL analytics endpoint metadata in Fabric if the table was created recently.",
                ],
            )
        missing = sorted(REQUIRED_COLUMNS - columns.keys())
        if missing:
            raise SchemaError(details=[f"Missing columns: {', '.join(missing)}"])
        if not columns.get("is_current", "").startswith("bit"):
            logger.warning("is_current is not a bit column", extra={"data_type": columns.get("is_current")})
        logger.info(
            "Gold schema verified",
            extra={"columns": len(columns), "categories_json": "categories_json" in columns},
        )
        return columns

    def has_categories_json(self) -> bool:
        if self._fixed_categories is not None:
            return self._fixed_categories
        columns = self._schema_cache.get_or_set("columns", self._detect_schema)
        return "categories_json" in columns

    def queries(self) -> GoldQueries:
        return GoldQueries(
            self._table_sql,
            has_categories_json=self.has_categories_json(),
            thresholds=self.thresholds,
        )

    # ------------------------------------------------------------------ execution
    def fetch_all(self, query: Query) -> list[dict[str, Any]]:
        return self.db.fetch_all(query.sql, query.params)

    def fetch_one(self, query: Query) -> dict[str, Any]:
        rows = self.db.fetch_all(query.sql, query.params)
        return rows[0] if rows else {}

    def cached(self, key: Any, factory: Callable[[], Any]) -> Any:
        return self.cache.get_or_set(key, factory)
