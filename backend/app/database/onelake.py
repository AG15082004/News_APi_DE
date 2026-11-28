"""Reads the Gold table's Spark ``categories`` array, which the SQL analytics endpoint does not expose.

How it works (no extra Python packages, read-only):

1. List the Gold table's Parquet files through the OneLake ADLS Gen2 API, with their timestamps.
2. Read ``normalized_url, record_hash, is_current, sentiment_processed_at, categories`` from those
   files with ``OPENROWSET(BULK ..., FORMAT = 'PARQUET')`` on the same SQL endpoint. The endpoint
   returns the array column as JSON text, e.g. ``["business","technology"]``.
3. The Gold table uses deletion vectors, so an older Parquet file can still hold an outdated copy of
   a row that MERGE/UPDATE rewrote. Parquet files are immutable, so for every (url, record_hash) the
   copy in the newest file is the live one. Files no longer listed (vacuumed) are ignored.
4. Per URL, keep the current version exactly as the SQL queries do (``is_current``, then latest
   ``sentiment_processed_at``, then ``record_hash``) and return a compact JSON map
   ``[{"u": url, "c": [categories]}]`` that the SQL queries join on ``normalized_url``.
"""

from __future__ import annotations

import json
from datetime import datetime
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urlsplit

import requests

from app.core.config import Settings
from app.core.logging import get_logger
from app.core.security import STORAGE_TOKEN_SCOPE
from app.database.connection import Database

logger = get_logger(__name__)

_DFS_API_VERSION = "2023-11-03"
_HTTP_TIMEOUT_SECONDS = 30


class OneLakeError(RuntimeError):
    """OneLake listing failed; the caller falls back to running without categories."""


def normalize_categories(raw: Any) -> list[str]:
    """JSON array text -> de-duplicated, trimmed, lower-case category names (order kept)."""
    if raw is None:
        return []
    try:
        values = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError:
        return []
    if isinstance(values, str):
        values = [values]
    if not isinstance(values, list):
        return []
    seen: list[str] = []
    for value in values:
        if isinstance(value, str):
            name = value.strip().lower()
            if name and name not in seen:
                seen.append(name)
    return seen


class OneLakeCategoryReader:
    def __init__(self, settings: Settings, database: Database) -> None:
        self._settings = settings
        self._db = database
        self._table_url = settings.onelake_table_url

    # ------------------------------------------------------------------ OneLake listing
    def list_files(self) -> dict[str, datetime]:
        """Top-level Parquet files of the Gold table -> last-modified time."""
        parts = urlsplit(self._table_url)
        workspace, _, directory = parts.path.lstrip("/").partition("/")
        token = self._db.token_provider.get_token(STORAGE_TOKEN_SCOPE)
        params: dict[str, str] = {"resource": "filesystem", "recursive": "false", "directory": directory}
        files: dict[str, datetime] = {}
        while True:
            try:
                response = requests.get(
                    f"{parts.scheme}://{parts.netloc}/{workspace}",
                    params=params,
                    headers={"Authorization": f"Bearer {token}", "x-ms-version": _DFS_API_VERSION},
                    timeout=_HTTP_TIMEOUT_SECONDS,
                )
            except requests.RequestException as exc:
                raise OneLakeError(f"OneLake request failed: {type(exc).__name__}") from None
            if response.status_code != 200:
                raise OneLakeError(f"OneLake listing returned HTTP {response.status_code}")
            for entry in response.json().get("paths", []):
                name = str(entry.get("name", "")).rsplit("/", 1)[-1]
                if str(entry.get("isDirectory", "false")).lower() == "true" or not name.endswith(".parquet"):
                    continue
                files[name] = parsedate_to_datetime(entry["lastModified"])
            continuation = response.headers.get("x-ms-continuation")
            if not continuation:
                return files
            params["continuation"] = continuation

    # ------------------------------------------------------------------ Parquet rows
    def _parquet_sql(self) -> str:
        # The URL comes only from validated settings (GUIDs, host name, identifiers); OPENROWSET
        # does not accept a parameter for BULK, so it is embedded as a literal.
        url = self._table_url.replace("'", "''")
        return f"""
SELECT r.filepath() AS file_path, r.normalized_url, r.record_hash, r.is_current,
       r.sentiment_processed_at, r.categories
FROM OPENROWSET(BULK '{url}/*.parquet', FORMAT = 'PARQUET') AS r
WHERE r.normalized_url IS NOT NULL;"""

    def fetch_rows(self) -> list[dict[str, Any]]:
        return self._db.fetch_all(self._parquet_sql())

    # ------------------------------------------------------------------ public
    def load(self) -> str:
        """JSON map of current articles to their categories: ``[{"u": url, "c": [..]}, ...]``."""
        files = self.list_files()
        rows = self.fetch_rows()

        # (url, record_hash) -> row from the newest file that contains it.
        live: dict[tuple[str, str], tuple[datetime, dict[str, Any]]] = {}
        for row in rows:
            modified = files.get(str(row.get("file_path") or "").rsplit("/", 1)[-1])
            if modified is None:
                continue  # file removed from the table (or vacuumed) since the listing
            key = (row["normalized_url"].strip(), str(row.get("record_hash") or ""))
            held = live.get(key)
            if held is None or modified > held[0]:
                live[key] = (modified, row)

        # url -> current version, same order as the SQL dedup (processed_at DESC, record_hash DESC).
        current: dict[str, dict[str, Any]] = {}
        for (url, record_hash), (_, row) in live.items():
            if not row.get("is_current") or not url:
                continue
            rank = (row.get("sentiment_processed_at") or datetime.min, record_hash)
            held = current.get(url)
            if held is None or rank > held["_rank"]:
                current[url] = {**row, "_rank": rank}

        mapping = []
        for url, row in current.items():
            categories = normalize_categories(row.get("categories"))
            if categories:
                mapping.append({"u": url, "c": categories})
        logger.info(
            "Gold categories loaded from OneLake",
            extra={"files": len(files), "rows": len(rows), "articles_with_categories": len(mapping)},
        )
        return json.dumps(mapping, ensure_ascii=False, separators=(",", ":"))
