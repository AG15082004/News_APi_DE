import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.core.security import escape_like, quote_identifier
from tests.conftest import make_settings


def test_missing_configuration_is_reported_without_values():
    settings = Settings(_env_file=None)
    assert not settings.is_configured
    problems = settings.configuration_problems()
    assert "FABRIC_SQL_SERVER is not set" in problems
    assert "FABRIC_DATABASE is not set" in problems


def test_auto_auth_mode_prefers_service_principal_only_when_complete():
    assert make_settings(fabric_auth_mode="auto").resolved_auth_mode == "azure_cli"
    sp = make_settings(
        fabric_auth_mode="auto", azure_tenant_id="t", azure_client_id="c", azure_client_secret="s"
    )
    assert sp.resolved_auth_mode == "service_principal"


def test_service_principal_mode_requires_all_credentials():
    settings = make_settings(fabric_auth_mode="service_principal", azure_client_id="c")
    assert any("AZURE_CLIENT_SECRET" in p for p in settings.configuration_problems())


def test_secret_is_never_rendered():
    settings = make_settings(azure_client_secret="super-secret-value")
    assert "super-secret-value" not in repr(settings)
    assert "super-secret-value" not in str(settings.model_dump())


def test_server_value_is_normalised():
    settings = make_settings(fabric_sql_server="tcp:abc.datawarehouse.fabric.microsoft.com,1433")
    assert settings.fabric_sql_server == "abc.datawarehouse.fabric.microsoft.com"


@pytest.mark.parametrize("bad", ["abc;Authentication=x", "abc{x}"])
def test_server_rejects_connection_string_injection(bad):
    with pytest.raises(ValidationError):
        make_settings(fabric_sql_server=bad)


@pytest.mark.parametrize("bad", ["dbo.gold; DROP TABLE x", "dbo.[gold]", "a.b.c"])
def test_table_name_is_validated(bad):
    with pytest.raises(ValidationError):
        make_settings(fabric_gold_table=bad)


def test_thresholds_must_be_descending():
    with pytest.raises(ValidationError):
        make_settings(confidence_very_high=0.7, confidence_high=0.8)


def test_quote_identifier():
    assert quote_identifier("dbo.gnews_gold_sentiment") == "[dbo].[gnews_gold_sentiment]"
    with pytest.raises(ConfigurationError):
        quote_identifier("dbo.x]; --")


def test_escape_like_neutralises_wildcards():
    assert escape_like("100%_[x]\\") == "100\\%\\_\\[x]\\\\"
