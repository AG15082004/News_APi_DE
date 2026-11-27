"""Application exceptions. Messages here are safe to show to API clients."""

from __future__ import annotations


class AppError(Exception):
    status_code: int = 500
    code: str = "internal_error"
    message: str = "An unexpected error occurred."

    def __init__(self, message: str | None = None, *, details: list[str] | None = None) -> None:
        self.message = message or self.message
        self.details = details or []
        super().__init__(self.message)


class ConfigurationError(AppError):
    status_code = 503
    code = "configuration_error"
    message = "The data service is not configured."


class DatabaseAuthenticationError(AppError):
    status_code = 503
    code = "database_authentication_failed"
    message = "The data service could not authenticate."


class DatabaseUnavailableError(AppError):
    status_code = 503
    code = "database_unavailable"
    message = "The data service is temporarily unavailable."


class QueryTimeoutError(AppError):
    status_code = 504
    code = "query_timeout"
    message = "The database query took too long to complete."


class DatabaseQueryError(AppError):
    status_code = 500
    code = "database_query_failed"
    message = "The database query failed."


class SchemaError(AppError):
    status_code = 500
    code = "schema_mismatch"
    message = "The data source does not have the expected structure."


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"
    message = "The requested resource was not found."


class BadRequestError(AppError):
    status_code = 400
    code = "bad_request"
    message = "The request is invalid."
