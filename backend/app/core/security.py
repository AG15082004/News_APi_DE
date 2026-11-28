"""Microsoft Entra token acquisition, TLS trust configuration and SQL-safety helpers."""

from __future__ import annotations

import os
import re
import struct
import threading
import time
from pathlib import Path

from app.core.config import Settings
from app.core.exceptions import ConfigurationError, DatabaseAuthenticationError
from app.core.logging import get_logger

logger = get_logger(__name__)

SQL_TOKEN_SCOPE = "https://database.windows.net/.default"
STORAGE_TOKEN_SCOPE = "https://storage.azure.com/.default"  # OneLake (ADLS Gen2 API)
SQL_COPT_SS_ACCESS_TOKEN = 1256  # msodbcsql pre-connect attribute for an Entra access token
_TOKEN_REFRESH_MARGIN_SECONDS = 300

_tls_configured = False


def configure_tls(settings: Settings) -> None:
    """Make Python trust the OS certificate store and optionally point Azure CLI at a CA bundle.

    Needed on machines where antivirus or a proxy re-signs HTTPS traffic (e.g. Avast Web Shield):
    Windows trusts the interception root, but Python's bundled CA list does not.
    """
    global _tls_configured
    if _tls_configured:
        return
    if settings.use_system_truststore:
        try:
            import truststore

            truststore.inject_into_ssl()
            logger.info("System certificate store enabled for outbound TLS")
        except Exception:  # pragma: no cover - truststore is a hard dependency
            logger.warning("Could not enable system certificate store", exc_info=True)
    if settings.azure_cli_ca_bundle:
        bundle = Path(settings.azure_cli_ca_bundle).expanduser().resolve()
        if not bundle.is_file():
            raise ConfigurationError(
                "AZURE_CLI_CA_BUNDLE points to a file that does not exist.",
                details=["Run: python scripts/export_ca_bundle.py, or clear AZURE_CLI_CA_BUNDLE."],
            )
        # Inherited by the `az` subprocess that AzureCliCredential launches.
        os.environ["REQUESTS_CA_BUNDLE"] = str(bundle)
        logger.info("Azure CLI CA bundle configured")
    _tls_configured = True


class TokenProvider:
    """Thread-safe cache around an azure-identity credential (Fabric SQL scope by default)."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._credential = None
        self._tokens: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    def _build_credential(self):
        mode = self._settings.resolved_auth_mode
        try:
            from azure.identity import AzureCliCredential, ClientSecretCredential
        except ImportError as exc:  # pragma: no cover
            raise ConfigurationError("azure-identity is not installed.") from exc

        if mode == "service_principal":
            if not self._settings.has_service_principal:
                raise ConfigurationError(
                    "Service principal authentication is selected but credentials are incomplete.",
                    details=["Set AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET in backend/.env."],
                )
            return ClientSecretCredential(
                tenant_id=self._settings.azure_tenant_id,
                client_id=self._settings.azure_client_id,
                client_secret=self._settings.azure_client_secret.get_secret_value(),
            )
        if mode == "azure_cli":
            return AzureCliCredential(
                tenant_id=self._settings.azure_tenant_id or None,
                process_timeout=30,
            )
        raise ConfigurationError(f"Auth mode '{mode}' does not use token-based authentication.")

    def get_token(self, scope: str = SQL_TOKEN_SCOPE) -> str:
        with self._lock:
            cached = self._tokens.get(scope)
            if cached and time.time() < cached[1] - _TOKEN_REFRESH_MARGIN_SECONDS:
                return cached[0]
            if self._credential is None:
                self._credential = self._build_credential()
            try:
                access = self._credential.get_token(scope)
            except ConfigurationError:
                raise
            except Exception as exc:
                logger.error(
                    "Entra token acquisition failed",
                    extra={"auth_mode": self._settings.resolved_auth_mode, "error_type": type(exc).__name__},
                )
                hint = (
                    "Run `az login` (and check AZURE_CLI_CA_BUNDLE if HTTPS is intercepted)."
                    if self._settings.resolved_auth_mode == "azure_cli"
                    else "Check the app registration's tenant, client ID, secret expiry and workspace access."
                )
                raise DatabaseAuthenticationError(details=[hint]) from None
            self._tokens[scope] = (access.token, float(access.expires_on))
            return access.token

    def get_token_struct(self) -> bytes:
        """Token encoded the way msodbcsql expects for SQL_COPT_SS_ACCESS_TOKEN."""
        raw = self.get_token().encode("utf-16-le")
        return struct.pack(f"<I{len(raw)}s", len(raw), raw)


def quote_identifier(name: str) -> str:
    """Bracket-quote a validated schema.table identifier."""
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?", name):
        raise ConfigurationError("Invalid table identifier in configuration.")
    return ".".join(f"[{part}]" for part in name.split("."))


def escape_like(value: str) -> str:
    """Escape LIKE wildcards; use together with ``ESCAPE '\\'``."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_").replace("[", "\\[")
