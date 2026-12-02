"""Read-only connection service for the Microsoft Fabric Lakehouse SQL analytics endpoint.

* Encrypted TDS connections (Encrypt=yes, certificate validation on) via ODBC Driver 18+.
* Microsoft Entra authentication only (access token or the driver's interactive flow).
* Small LIFO pool with max connection age so connections opened with expiring tokens are recycled.
* Only SELECT / WITH statements are allowed through this service.
"""

from __future__ import annotations

import queue
import re
import threading
import time
from contextlib import contextmanager
from typing import Any, Iterator, NoReturn, Sequence

import pyodbc

from app.core.config import Settings
from app.core.exceptions import (
    ConfigurationError,
    DatabaseAuthenticationError,
    DatabaseQueryError,
    DatabaseUnavailableError,
    QueryTimeoutError,
)
from app.core.logging import get_logger
from app.core.security import SQL_COPT_SS_ACCESS_TOKEN, TokenProvider

logger = get_logger(__name__)

pyodbc.pooling = False  # we pool ourselves; driver pooling ignores per-connection tokens

_READ_ONLY_RE = re.compile(r"^\s*(--[^\n]*\n\s*)*(SELECT|WITH)\b", re.IGNORECASE)
_TIMEOUT_STATES = {"HYT00", "HYT01"}
_AUTH_STATES = {"28000", "FA004", "FA001"}


def _sqlstate(exc: pyodbc.Error) -> str:
    return str(exc.args[0]) if exc.args else ""


_NVARCHAR_LIMIT = 4000


def _bind_long_strings(cursor: Any, params: Sequence[Any]) -> None:
    """Bind strings longer than 4000 characters as nvarchar(max).

    pyodbc otherwise sends them as legacy ntext, which the endpoint's UTF-8 collation rejects (error 4189).
    """
    if any(isinstance(v, str) and len(v) > _NVARCHAR_LIMIT for v in params):
        cursor.setinputsizes(
            [(pyodbc.SQL_WVARCHAR, 0, 0) if isinstance(v, str) and len(v) > _NVARCHAR_LIMIT else None for v in params]
        )


class _PooledConnection:
    __slots__ = ("conn", "created_at", "last_used", "reused")

    def __init__(self, conn: pyodbc.Connection) -> None:
        self.conn = conn
        self.created_at = time.monotonic()
        self.last_used = self.created_at
        self.reused = False


class Database:
    def __init__(self, settings: Settings, token_provider: TokenProvider | None = None) -> None:
        self._settings = settings
        self._token_provider = token_provider or TokenProvider(settings)
        self._idle: "queue.LifoQueue[_PooledConnection]" = queue.LifoQueue()
        self._slots = threading.BoundedSemaphore(settings.db_pool_size)
        self._closed = False

    @property
    def token_provider(self) -> TokenProvider:
        return self._token_provider

    # ------------------------------------------------------------------ setup
    def _connection_string(self) -> str:
        s = self._settings
        parts = [
            f"Driver={{{s.odbc_driver}}}",
            f"Server=tcp:{s.fabric_sql_server},1433",
            f"Database={s.fabric_database}",
            "Encrypt=yes",
            "TrustServerCertificate=no",
            f"Connection Timeout={s.db_login_timeout_seconds}",
            "ApplicationIntent=ReadOnly",
        ]
        if s.resolved_auth_mode == "interactive":
            parts.append("Authentication=ActiveDirectoryInteractive")
            if s.fabric_interactive_user:
                parts.append(f"UID={s.fabric_interactive_user}")
        return ";".join(parts) + ";"

    def _open(self) -> pyodbc.Connection:
        problems = self._settings.configuration_problems()
        if problems:
            raise ConfigurationError(details=problems + ["Copy backend/.env.example to backend/.env and fill it in."])

        attrs: dict[int, Any] = {}
        if self._settings.resolved_auth_mode != "interactive":
            attrs[SQL_COPT_SS_ACCESS_TOKEN] = self._token_provider.get_token_struct()

        started = time.perf_counter()
        try:
            conn = pyodbc.connect(
                self._connection_string(),
                attrs_before=attrs or None,
                timeout=self._settings.db_login_timeout_seconds,
                readonly=True,
                # Fabric runs every session under SNAPSHOT isolation. Without autocommit, pyodbc's first
                # SELECT opens a transaction that is never closed, so a pooled connection keeps reading the
                # data as of that moment and new pipeline batches never appear while the dashboard is in use.
                # Autocommit makes each read its own transaction, always seeing the latest committed data.
                autocommit=True,
            )
        except pyodbc.InterfaceError as exc:
            state = _sqlstate(exc)
            logger.error("ODBC driver/interface error on connect", extra={"sqlstate": state})
            if state == "IM002":
                raise ConfigurationError(
                    details=[f"ODBC driver '{self._settings.odbc_driver}' is not installed. Install ODBC Driver 18 for SQL Server."]
                ) from None
            raise DatabaseUnavailableError() from None
        except pyodbc.Error as exc:
            state = _sqlstate(exc)
            logger.error("Fabric connection failed", extra={"sqlstate": state})
            if state in _AUTH_STATES:
                raise DatabaseAuthenticationError(
                    details=["The Entra identity was rejected. Confirm it has access to the Fabric workspace/Lakehouse."]
                ) from None
            raise DatabaseUnavailableError() from None

        # Read UTF-8 varchar columns as UTF-16 from the driver so non-ASCII text (₹, é, …) is lossless.
        conn.setdecoding(pyodbc.SQL_CHAR, encoding="utf-16le", ctype=pyodbc.SQL_WCHAR)
        conn.setdecoding(pyodbc.SQL_WCHAR, encoding="utf-16le")
        conn.setencoding(encoding="utf-16le")
        conn.timeout = self._settings.db_query_timeout_seconds
        logger.info("Fabric connection opened", extra={"duration_ms": round((time.perf_counter() - started) * 1000)})
        return conn

    # ------------------------------------------------------------------ pool
    def _acquire(self) -> _PooledConnection:
        if self._closed:
            raise DatabaseUnavailableError("The database service is shutting down.")
        if not self._slots.acquire(timeout=self._settings.db_login_timeout_seconds):
            raise DatabaseUnavailableError("All database connections are busy. Please retry.")
        try:
            while True:
                try:
                    pooled = self._idle.get_nowait()
                except queue.Empty:
                    return _PooledConnection(self._open())
                now = time.monotonic()
                # Fabric drops idle sessions server-side; don't hand out stale connections.
                if (
                    now - pooled.created_at > self._settings.db_connection_max_age_seconds
                    or now - pooled.last_used > self._settings.db_connection_max_idle_seconds
                ):
                    self._safe_close(pooled.conn)
                    continue
                pooled.reused = True
                return pooled
        except BaseException:
            self._slots.release()
            raise

    def _release(self, pooled: _PooledConnection, healthy: bool) -> None:
        try:
            if healthy and not self._closed:
                pooled.last_used = time.monotonic()
                self._idle.put(pooled)
            else:
                self._safe_close(pooled.conn)
        finally:
            self._slots.release()

    @staticmethod
    def _safe_close(conn: pyodbc.Connection) -> None:
        try:
            conn.close()
        except Exception:
            pass

    @contextmanager
    def connection(self) -> Iterator[_PooledConnection]:
        pooled = self._acquire()
        healthy = True
        try:
            yield pooled
        except BaseException:
            healthy = False
            raise
        finally:
            self._release(pooled, healthy)

    def close(self) -> None:
        self._closed = True
        while True:
            try:
                self._safe_close(self._idle.get_nowait().conn)
            except queue.Empty:
                break

    # ------------------------------------------------------------------ queries
    def fetch_all(self, sql: str, params: Sequence[Any] = ()) -> list[dict[str, Any]]:
        if not _READ_ONLY_RE.match(sql):
            raise DatabaseQueryError("Only read-only queries are permitted.")
        started = time.perf_counter()
        for attempt in (1, 2):
            reused = False
            try:
                with self.connection() as pooled:
                    reused = pooled.reused
                    cursor = pooled.conn.cursor()
                    try:
                        _bind_long_strings(cursor, params)
                        cursor.execute(sql, list(params))
                        columns = [col[0] for col in cursor.description]
                        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
                    finally:
                        cursor.close()
                break
            except pyodbc.Error as exc:
                state = _sqlstate(exc)
                # A pooled connection the server already closed: discard it and retry once on a fresh one.
                # Safe because only read-only statements pass through here.
                if attempt == 1 and reused and state.startswith("08"):
                    logger.warning("Stale pooled connection discarded; retrying", extra={"sqlstate": state})
                    continue
                self._raise_query_error(exc)
        logger.debug(
            "Query executed",
            extra={"rows": len(rows), "duration_ms": round((time.perf_counter() - started) * 1000)},
        )
        return rows

    @staticmethod
    def _raise_query_error(exc: pyodbc.Error) -> NoReturn:
        state = _sqlstate(exc)
        # Log SQLSTATE and the first line of the driver message server-side only.
        detail = str(exc.args[1]).splitlines()[0][:300] if len(exc.args) > 1 else ""
        logger.error("Query failed", extra={"sqlstate": state, "db_message": detail})
        if state in _TIMEOUT_STATES:
            raise QueryTimeoutError() from None
        if state.startswith("08") or state in _AUTH_STATES:
            raise DatabaseUnavailableError() from None
        raise DatabaseQueryError() from None

    def fetch_one(self, sql: str, params: Sequence[Any] = ()) -> dict[str, Any] | None:
        rows = self.fetch_all(sql, params)
        return rows[0] if rows else None

    def ping(self) -> float:
        """Round-trip a trivial query; returns latency in milliseconds."""
        started = time.perf_counter()
        self.fetch_all("SELECT 1 AS ok")
        return round((time.perf_counter() - started) * 1000, 1)
