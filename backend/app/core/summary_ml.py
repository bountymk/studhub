from dataclasses import dataclass
from typing import BinaryIO
from uuid import UUID

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.config import settings
from app.core.ml_errors import GenerationUnavailable, check_generation_failure
from app.schemas.space_summary import SpaceSummaryRead, SummaryGenerate

MAX_RESPONSE_BYTES = 2 * 1024 * 1024


@dataclass
class SummaryUpload:
    material_id: UUID
    filename: str
    content_type: str
    file: BinaryIO
    sha256: str
    size: int
    file_type: str


def _ml_client() -> httpx.Client:
    return httpx.Client(
        trust_env=False, follow_redirects=False,
        timeout=httpx.Timeout(settings.ML_TIMEOUT_SECONDS, connect=5),
    )


def generate_space_summary(
    space_id: UUID, uploads: list[SummaryUpload], options: SummaryGenerate,
) -> SpaceSummaryRead:
    try:
        base = httpx.URL(settings.ML_SERVICE_URL)
        if base.scheme not in {"http", "https"} or not base.host or base.userinfo or base.query or base.fragment:
            raise ValueError("Invalid service URL")
    except (ValueError, httpx.InvalidURL):
        raise HTTPException(status_code=503, detail="Адрес ML-сервиса настроен неправильно") from None
    fields = {"material_ids": [str(item.material_id) for item in uploads], **options.model_dump(exclude_none=True)}
    files = [("files", (item.filename, item.file, item.content_type)) for item in uploads]
    try:
        # JWT пользователя и секреты Supabase во внутренний ML-сервис не передаются.
        with _ml_client() as client:
            with client.stream(
                "POST", str(base).rstrip("/") + f"/v1/spaces/{space_id}/summary",
                data=fields, files=files,
                timeout=httpx.Timeout(settings.ML_SUMMARY_TIMEOUT_SECONDS, connect=5),
            ) as response:
                if response.status_code != 200:
                    check_generation_failure(response)
                    messages = {
                        413: "Материалы превышают лимиты ML-сервиса",
                        415: "ML-сервис не поддерживает формат одного из материалов",
                        422: "Не удалось извлечь текст из материалов. Проверьте файлы и текстовый слой PDF",
                        503: "ML-сервис недоступен или не настроен",
                        504: "ML-сервис не успел создать выжимку",
                    }
                    code = response.status_code if response.status_code in messages else 502
                    raise HTTPException(status_code=code, detail=messages.get(code, "Ошибка генерации в ML-сервисе"))
                data = bytearray()
                for chunk in response.iter_bytes(chunk_size=64 * 1024):
                    data.extend(chunk)
                    if len(data) > MAX_RESPONSE_BYTES:
                        raise HTTPException(status_code=502, detail="Некорректный ответ ML-сервиса")
    except httpx.TimeoutException:
        raise GenerationUnavailable("ml_timeout") from None
    except httpx.HTTPError:
        raise GenerationUnavailable("ml_unavailable") from None
    try:
        result = SpaceSummaryRead.model_validate_json(data)
        expected = {item.material_id: item for item in uploads}
        if result.space_id != space_id or {item.material_id for item in result.materials} != set(expected):
            raise ValueError("Mismatched source IDs")
        for material in result.materials:
            source, sent = material.source, expected[material.material_id]
            if (source.sha256, source.size_bytes, source.format, source.filename) != (
                sent.sha256, sent.size, sent.file_type, sent.filename,
            ):
                raise ValueError("Mismatched source metadata")
        if (result.summary.length, result.summary.language, result.summary.max_words) != (
            options.length, options.language, options.word_limit,
        ):
            raise ValueError("Mismatched summary options")
    except (ValidationError, ValueError):
        raise HTTPException(status_code=502, detail="Некорректный ответ ML-сервиса") from None
    return result
