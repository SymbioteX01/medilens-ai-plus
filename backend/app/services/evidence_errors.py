"""Typed domain exceptions and graceful HTTP/fallback contracts for Medical Evidence Explorer."""

from fastapi import HTTPException, status


class EvidenceError(Exception):
    """Base error raised by Medical Evidence Explorer services."""

    status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR
    error_code: str = "evidence_error"

    def __init__(self, message: str, *, source_id: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.source_id = source_id

    def to_http_exception(self) -> HTTPException:
        return HTTPException(
            status_code=self.status_code,
            detail=self.message,
        )


class EvidenceValidationError(EvidenceError):
    """Raised when an evidence query, source URL, or reference payload fails safety validation."""

    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    error_code = "evidence_validation_error"


class EvidenceNotFoundError(EvidenceError):
    """Raised when a requested medical evidence concept or saved reference does not exist or is not owned."""

    status_code = status.HTTP_404_NOT_FOUND
    error_code = "evidence_not_found"


class EvidenceSourceUnavailableError(EvidenceError):
    """Raised when an external medical institution API fails, times out, or returns invalid data."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    error_code = "source_unavailable"


class EvidenceRateLimitError(EvidenceError):
    """Raised when upstream source politeness limits or per-user evidence quotas are exceeded."""

    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    error_code = "evidence_rate_limited"
