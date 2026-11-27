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


def generation_timeout() -> MLServiceError:
    return MLServiceError(TIMEOUT_EXCEEDED, "Генерация теста не уложилась в 20 секунд.", 504)
