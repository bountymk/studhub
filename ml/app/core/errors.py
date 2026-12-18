"""Stable, public error codes shared by the Python and HTTP interfaces."""


class MLServiceError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class ProviderError(MLServiceError):
    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(code, message, status_code)


TIMEOUT_EXCEEDED = "TIMEOUT_EXCEEDED"
NO_TEXT_LAYER = "NO_TEXT_LAYER"


RETRYABLE_CODES = {
    TIMEOUT_EXCEEDED,
    "provider_timeout",
    "provider_unavailable",
    "provider_rate_limited",
    "queue_unavailable",
    "ocr_busy",
    "ocr_unavailable",
}


def generation_timeout() -> MLServiceError:
    return MLServiceError(
        TIMEOUT_EXCEEDED, "ИИ не успел создать тест за 30 секунд. Повторите попытку позже.", 504
    )
