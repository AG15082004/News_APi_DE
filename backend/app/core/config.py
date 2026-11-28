"""Application configuration loaded from environment variables / backend/.env.

Secrets are held as ``SecretStr`` so they never appear in reprs, logs or API output.
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

AuthMode = Literal["auto", "service_principal", "azure_cli", "interactive"]

# Fabric SQL endpoint hosts look like <id>-<id>.datawarehouse.fabric.microsoft.com
_SERVER_RE = re.compile(r"^[A-Za-z0-9.\-]+$")
_DATABASE_RE = re.compile(r"^[A-Za-z0-9_\- ]+$")
_TABLE_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$")
_GUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_ONELAKE_PATH_RE = re.compile(r"^[A-Za-z0-9_]+(/[A-Za-z0-9_]+)*$")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- Application -------------------------------------------------------
    app_name: str = "News Intelligence API"
    app_version: str = "1.0.0"
    environment: Literal["development", "production", "test"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # --- Microsoft Fabric SQL analytics endpoint ---------------------------
    fabric_sql_server: str = ""
    fabric_database: str = ""
    fabric_gold_table: str = "dbo.gnews_gold_sentiment"

    # --- OneLake (Gold `categories` array) ----------------------------------
    # The SQL endpoint does not expose Spark array columns, so `categories` is read from the Gold
    # table's Delta files in OneLake (via OPENROWSET) when workspace and lakehouse IDs are set.
    fabric_workspace_id: str = ""
    fabric_lakehouse_id: str = ""
    onelake_endpoint: str = "onelake.dfs.fabric.microsoft.com"
    # Folder of the Gold table under the lakehouse; default Tables/<schema>/<table>.
    onelake_table_path: str = ""
    onelake_categories_enabled: bool = True
    category_refresh_seconds: int = Field(900, ge=30, le=86400)

    # --- Microsoft Entra authentication ------------------------------------
    # auto: service principal when AZURE_CLIENT_ID/SECRET/TENANT are set, else Azure CLI.
    fabric_auth_mode: AuthMode = "auto"
    azure_tenant_id: str = ""
    azure_client_id: str = ""
    azure_client_secret: SecretStr = SecretStr("")
    # Optional UPN hint for interactive (browser) sign-in via the ODBC driver.
    fabric_interactive_user: str = ""

    # --- TLS (corporate proxies / antivirus HTTPS scanning) ----------------
    use_system_truststore: bool = True
    azure_cli_ca_bundle: str = ""

    # --- Database connection ----------------------------------------------
    odbc_driver: str = "ODBC Driver 18 for SQL Server"
    db_login_timeout_seconds: int = Field(30, ge=5, le=120)
    db_query_timeout_seconds: int = Field(30, ge=5, le=300)
    db_pool_size: int = Field(4, ge=1, le=20)
    db_connection_max_age_seconds: int = Field(2700, ge=60, le=86400)
    # Fabric closes idle sessions server-side; idle pooled connections older than this are discarded.
    db_connection_max_idle_seconds: int = Field(120, ge=5, le=3600)

    # --- API behaviour -----------------------------------------------------
    cache_ttl_seconds: int = Field(60, ge=0, le=3600)
    schema_cache_ttl_seconds: int = Field(300, ge=0, le=86400)
    default_page_size: int = Field(20, ge=1, le=100)
    max_page_size: int = Field(100, ge=1, le=500)
    max_top_n: int = Field(50, ge=1, le=200)

    # --- Business confidence thresholds (not calibrated probabilities) -----
    confidence_very_high: float = Field(0.90, gt=0, le=1)
    confidence_high: float = Field(0.75, gt=0, le=1)
    confidence_medium: float = Field(0.60, gt=0, le=1)

    @field_validator("fabric_sql_server")
    @classmethod
    def _validate_server(cls, value: str) -> str:
        value = value.strip()
        if value.lower().startswith("tcp:"):
            value = value[4:]
        value = value.split(",")[0]  # drop an explicit ",1433" port
        if value and not _SERVER_RE.match(value):
            raise ValueError("FABRIC_SQL_SERVER must be a host name such as xxx.datawarehouse.fabric.microsoft.com")
        return value

    @field_validator("fabric_database")
    @classmethod
    def _validate_database(cls, value: str) -> str:
        value = value.strip()
        if value and not _DATABASE_RE.match(value):
            raise ValueError("FABRIC_DATABASE contains unsupported characters")
        return value

    @field_validator("fabric_gold_table")
    @classmethod
    def _validate_table(cls, value: str) -> str:
        value = value.strip()
        if not _TABLE_RE.match(value):
            raise ValueError("FABRIC_GOLD_TABLE must look like schema.table")
        return value

    @field_validator("fabric_workspace_id", "fabric_lakehouse_id")
    @classmethod
    def _validate_guid(cls, value: str) -> str:
        value = value.strip()
        if value and not _GUID_RE.match(value):
            raise ValueError("FABRIC_WORKSPACE_ID / FABRIC_LAKEHOUSE_ID must be GUIDs")
        return value.lower()

    @field_validator("onelake_endpoint")
    @classmethod
    def _validate_onelake_endpoint(cls, value: str) -> str:
        value = value.strip().removeprefix("https://").rstrip("/")
        if not _SERVER_RE.match(value):
            raise ValueError("ONELAKE_ENDPOINT must be a host name")
        return value

    @field_validator("onelake_table_path")
    @classmethod
    def _validate_onelake_path(cls, value: str) -> str:
        value = value.strip().strip("/")
        if value and not _ONELAKE_PATH_RE.match(value):
            raise ValueError("ONELAKE_TABLE_PATH must look like Tables/dbo/table_name")
        return value

    @model_validator(mode="after")
    def _validate_thresholds(self) -> "Settings":
        if not (self.confidence_very_high > self.confidence_high > self.confidence_medium):
            raise ValueError("Confidence thresholds must satisfy VERY_HIGH > HIGH > MEDIUM")
        if self.default_page_size > self.max_page_size:
            raise ValueError("DEFAULT_PAGE_SIZE cannot exceed MAX_PAGE_SIZE")
        return self

    # --- Derived helpers ---------------------------------------------------
    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def has_service_principal(self) -> bool:
        return bool(self.azure_tenant_id and self.azure_client_id and self.azure_client_secret.get_secret_value())

    @property
    def resolved_auth_mode(self) -> Literal["service_principal", "azure_cli", "interactive"]:
        if self.fabric_auth_mode == "auto":
            return "service_principal" if self.has_service_principal else "azure_cli"
        return self.fabric_auth_mode

    @property
    def table_parts(self) -> tuple[str, str]:
        if "." in self.fabric_gold_table:
            schema, table = self.fabric_gold_table.split(".", 1)
            return schema, table
        return "dbo", self.fabric_gold_table

    @property
    def onelake_categories_configured(self) -> bool:
        return bool(
            self.onelake_categories_enabled
            and self.fabric_workspace_id
            and self.fabric_lakehouse_id
            and self.resolved_auth_mode != "interactive"  # needs a reusable token for OneLake
        )

    @property
    def onelake_table_url(self) -> str:
        schema, table = self.table_parts
        path = self.onelake_table_path or f"Tables/{schema}/{table}"
        return f"https://{self.onelake_endpoint}/{self.fabric_workspace_id}/{self.fabric_lakehouse_id}/{path}"

    def configuration_problems(self) -> list[str]:
        """Human-readable list of missing settings. Never includes secret values."""
        problems: list[str] = []
        if not self.fabric_sql_server:
            problems.append("FABRIC_SQL_SERVER is not set")
        if not self.fabric_database:
            problems.append("FABRIC_DATABASE is not set")
        if self.fabric_auth_mode == "service_principal" and not self.has_service_principal:
            problems.append(
                "FABRIC_AUTH_MODE=service_principal requires AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET"
            )
        return problems

    @property
    def is_configured(self) -> bool:
        return not self.configuration_problems()


@lru_cache
def get_settings() -> Settings:
    return Settings()
