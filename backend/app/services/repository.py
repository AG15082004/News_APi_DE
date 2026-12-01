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
from app.database.onelake import OneLakeCategoryReader
from app.database.queries import REQUIRED_COLUMNS, SCHEMA_QUERY, GoldQueries, Query, Thresholds

logger = get_logger(__name__)


class TTLCache:
    def __init__(self, ttl_seconds: int, max_entries: int = 512) -> None:
        self.ttl = ttl_seconds
        self.max_entries = max_entries
        self._data: dict[Any, tuple[float, Any]] = {}
        self._lock = threading.Lock()
        # Bumped by clear(). A value computed from data read before a clear (e.g. a slow query that
        # started before a new pipeline batch was detected) must not be stored after it, or stale
        # results would be served for a full TTL even though the cache was just invalidated.
        self._generation = 0

    def get_or_set(self, key: Any, factory: Callable[[], Any]) -> Any:
        if self.ttl <= 0:
            return factory()
        now = time.monotonic()
        with self._lock:
            hit = self._data.get(key)
            if hit and hit[0] > now:
                return hit[1]
            generation = self._generation
        value = factory()  # computed outside the lock; a rare duplicate query is acceptable
        with self._lock:
            if generation != self._generation:
                return value  # cache was cleared while computing: return, but don't cache, possibly stale data
            if len(self._data) >= self.max_entries:
                for expired in [k for k, (exp, _) in self._data.items() if exp <= now] or list(self._data)[:64]:
                    self._data.pop(expired, None)
            self._data[key] = (now + self.ttl, value)
        return value

    def clear(self) -> None:
        with self._lock:
            self._data.clear()
            self._generation += 1


class GoldRepository:
    def __init__(
        self,
        database: Database,
        settings: Settings,
        *,
        table_sql: str | None = None,
        has_categories_json: bool | None = None,
        has_source_batch_id: bool | None = None,
        category_reader: OneLakeCategoryReader | None = None,
    ) -> None:
        """``table_sql``/``has_categories_json``/``has_source_batch_id`` override schema detection (tests)."""
        self.db = database
        self.settings = settings
        self.thresholds = Thresholds(
            very_high=settings.confidence_very_high,
            high=settings.confidence_high,
            medium=settings.confidence_medium,
        )
        self._table_sql = table_sql or quote_identifier(settings.fabric_gold_table)
        self._fixed_categories = has_categories_json
        # When schema detection is overridden, don't probe for the optional batch column either.
        if has_source_batch_id is None and has_categories_json is not None:
            has_source_batch_id = False
        self._fixed_batch = has_source_batch_id
        self.cache = TTLCache(settings.cache_ttl_seconds)
        self._schema_cache = TTLCache(settings.schema_cache_ttl_seconds, max_entries=4)
        # Freshness checks are cheap but shared by every open tab; collapse them to one query per window.
        # Kept short so a new pipeline batch is detected within ~15 s of the dashboard's next poll.
        self.freshness_cache = TTLCache(min(settings.cache_ttl_seconds, 15), max_entries=4)
        self._data_version: str | None = None
        self._version_lock = threading.Lock()
        # Gold `categories` read from OneLake (used when the table has no categories_json column).
        self._category_reader = category_reader
        self._category_lock = threading.Lock()
        self._category_map: str | None = None
        self._category_expires = 0.0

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

    def _has_categories_column(self) -> bool:
        if self._fixed_categories is not None:
            return self._fixed_categories
        columns = self._schema_cache.get_or_set("columns", self._detect_schema)
        return "categories_json" in columns

    def category_map_json(self) -> str | None:
        """Cached OneLake category map; None when unavailable (category features then stay hidden)."""
        if self._category_reader is None:
            return None
        if time.monotonic() < self._category_expires:
            return self._category_map
        with self._category_lock:
            if time.monotonic() < self._category_expires:
                return self._category_map  # loaded by another request while we waited
            try:
                self._category_map = self._category_reader.load()
                self._category_expires = time.monotonic() + self.settings.category_refresh_seconds
            except Exception as exc:
                # Keep serving the previous map (if any); retry soon. Never fail the request.
                logger.warning("Could not load Gold categories from OneLake", extra={"error": str(exc)[:300]})
                self._category_expires = time.monotonic() + 60
        return self._category_map

    def has_categories_json(self) -> bool:
        """True when category data is available (categories_json column or the OneLake map)."""
        return self._has_categories_column() or self.category_map_json() is not None

    def has_source_batch_id(self) -> bool:
        if self._fixed_batch is not None:
            return self._fixed_batch
        columns = self._schema_cache.get_or_set("columns", self._detect_schema)
        return "source_batch_id" in columns

    def queries(self) -> GoldQueries:
        column = self._has_categories_column()
        return GoldQueries(
            self._table_sql,
            has_categories_json=column,
            thresholds=self.thresholds,
            has_source_batch_id=self.has_source_batch_id(),
            category_map_json=None if column else self.category_map_json(),
        )

    def observe_data_version(self, version: str) -> bool:
        """Record the latest data version; on change, drop cached results so every endpoint serves new data.

        Returns True when the version changed since the previous observation (not on the first one).
        """
        with self._version_lock:
            previous, self._data_version = self._data_version, version
        if previous is not None and previous != version:
            self.cache.clear()
            self._category_expires = 0.0  # re-read categories for the new batch
            logger.info("New Gold data detected; response cache cleared", extra={"data_version": version})
            return True
        return False

    # ------------------------------------------------------------------ execution
    def fetch_all(self, query: Query) -> list[dict[str, Any]]:
        return self.db.fetch_all(query.sql, query.params)

    def fetch_one(self, query: Query) -> dict[str, Any]:
        rows = self.db.fetch_all(query.sql, query.params)
        return rows[0] if rows else {}

    def cached(self, key: Any, factory: Callable[[], Any]) -> Any:
        return self.cache.get_or_set(key, factory)
