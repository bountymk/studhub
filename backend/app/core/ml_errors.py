"""Map ML failures to stable, safe feedback for the student."""

import json

import httpx
from fastapi import HTTPException

# Never forward raw upstream messages, documents or credentials to the browser.
MESSAGES = {
    "provider_model_unavailable": (503, "Модель недоступна. Сообщите администратору."),
    "provider_timeout": (504, "ИИ не ответил вовремя. Повторите попытку позже."),
    "TIMEOUT_EXCEEDED": (504, "ИИ не успел создать тест за 30 секунд. Повторите попытку позже."),
    "provider_rate_limited": (503, "Слишком много запросов к ИИ. Попробуйте позже."),
    "provider_unavailable": (503, "ИИ временно недоступен. Повторите попытку позже."),
    "ml_timeout": (504, "Время ожидания истекло. Повторите попытку позже."),
    "ml_unavailable": (503, "Сервис генерации временно недоступен. Попробуйте позже."),
    "ocr_required": (422, "Не удалось извлечь текст. Загрузите более чёткий скан или PDF с текстовым слоем."),
    "ocr_failed": (422, "Не удалось распознать одно из изображений. Проверьте файл."),
    "ocr_timeout": (504, "Не удалось распознать скан вовремя. Разделите документ на части."),
    "ocr_busy": (503, "Распознавание сканов занято. Попробуйте позже."),
    "ocr_unavailable": (503, "Распознавание сканов временно недоступно."),
    "invalid_encoding": (422, "Не удалось прочитать кодировку TXT. Сохраните файл в UTF-8."),
    "invalid_model_response": (502, "ИИ вернул неполную выжимку. Попробуйте сформировать её ещё раз."),
}


class GenerationUnavailable(HTTPException):
    def __init__(self, code: str):
        status, message = MESSAGES[code]
        self.code = code
        self.retryable = code not in (
            "provider_model_unavailable", "ocr_required", "ocr_failed", "ocr_timeout", "invalid_encoding",
        )
        super().__init__(status_code=status, detail=message)


def check_generation_failure(response: httpx.Response) -> None:
    if response.status_code not in (422, 502, 503, 504):
        return
    body = bytearray()
    for chunk in response.iter_bytes(chunk_size=4096):
        body.extend(chunk)
        if len(body) > 4096:
            return
    try:
        payload = json.loads(body)
    except (ValueError, RecursionError):
        return
    error = payload.get("error") if isinstance(payload, dict) else None
    code = error.get("code") if isinstance(error, dict) else None
    if isinstance(code, str) and code in MESSAGES and MESSAGES[code][0] == response.status_code:
        raise GenerationUnavailable(code)
