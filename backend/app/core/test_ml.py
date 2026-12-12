"""Bounded, unauthenticated-to-ML transport; user credentials never leave Backend."""

from collections import Counter
from contextlib import ExitStack, contextmanager
from hashlib import sha256

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.config import settings
from app.core.ml_errors import GenerationUnavailable, check_generation_failure
from app.core.summary_ml import SummaryUpload, _ml_client
from app.schemas.test_contract import ReviewResult, TestDocumentV2

MAX_RESPONSE_BYTES = 2 * 1024 * 1024


def _url(base_url, suffix):
    try:
        base = httpx.URL(base_url)
        if (
            base.scheme not in {"http", "https"}
            or not base.host
            or base.userinfo
            or base.query
            or base.fragment
        ):
            raise ValueError("Invalid service URL")
    except (ValueError, httpx.InvalidURL):
        raise HTTPException(
            status_code=503, detail="Адрес сервиса настроен неправильно"
        ) from None
    return str(base).rstrip("/") + suffix


def source_url(material_id):
    return _url(settings.PUBLIC_API_URL, f"/materials/{material_id}/file")


@contextmanager
def prepare_uploads(materials):
    # Import locally to keep API router imports independent.
    from app.api.materials import FILE_TYPES, _get_material_file_path

    try:
        with ExitStack() as stack:
            uploads, total = [], 0
            for material in materials:
                path = _get_material_file_path(material)
                if path.is_symlink():
                    raise HTTPException(
                        status_code=409,
                        detail="Файл материала недоступен для генерации",
                    )
                file = stack.enter_context(path.open("rb"))
                digest, size = sha256(), 0
                while chunk := file.read(1024 * 1024):
                    size += len(chunk)
                    total += len(chunk)
                    if (
                        size > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
                        or total > settings.TEST_MAX_TOTAL_SIZE_MB * 1024 * 1024
                    ):
                        raise HTTPException(
                            status_code=413,
                            detail="Материалы превышают допустимый размер",
                        )
                    digest.update(chunk)
                if not size:
                    raise HTTPException(status_code=422, detail="Файл материала пуст")
                file.seek(0)
                name = (
                    "".join(c for c in material.title if c >= " ")
                    .replace("/", "_")
                    .replace("\\", "_")
                    .replace('"', "_")[:190]
                )
                uploads.append(
                    SummaryUpload(
                        material.id,
                        f"{name or material.id}.{material.file_type}",
                        FILE_TYPES[material.file_type],
                        file,
                        digest.hexdigest(),
                        size,
                        material.file_type,
                    )
                )
            yield uploads
    except OSError:
        raise HTTPException(
            status_code=503, detail="Не удалось прочитать файлы материалов"
        ) from None


def request_ml(method, path, expected=200, **kwargs):
    try:
        with _ml_client() as client:
            with client.stream(
                method, _url(settings.ML_SERVICE_URL, path), **kwargs
            ) as response:
                if response.status_code != expected:
                    check_generation_failure(response)
                    messages = {
                        413: "Материалы превышают лимиты ML-сервиса",
                        415: "ML-сервис не поддерживает формат материала",
                        422: "ML-сервис отклонил параметры или содержимое материалов",
                        503: "ML-сервис или очередь недоступны",
                        504: "Истекло время ожидания ML-сервиса",
                    }
                    code = (
                        response.status_code
                        if response.status_code in messages
                        else 502
                    )
                    raise HTTPException(
                        status_code=code,
                        detail=messages.get(code, "Некорректный ответ ML-сервиса"),
                    )
                body = bytearray()
                for chunk in response.iter_bytes(chunk_size=64 * 1024):
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE_BYTES:
                        raise HTTPException(
                            status_code=502, detail="Некорректный ответ ML-сервиса"
                        )
                import json

                return json.loads(body)
    except httpx.TimeoutException:
        raise GenerationUnavailable("ml_timeout") from None
    except httpx.HTTPError:
        raise GenerationUnavailable("ml_unavailable") from None
    except ValueError:
        raise HTTPException(
            status_code=502, detail="Некорректный ответ ML-сервиса"
        ) from None


def generate_test(test_id, uploads, options):
    fields = {
        "test_id": str(test_id),
        "material_ids": [str(item.material_id) for item in uploads],
        "source_urls": [source_url(item.material_id) for item in uploads],
        "count": str(options.count),
        "difficulty": options.difficulty,
        "types": options.types,
    }
    data = request_ml(
        "POST",
        "/v1/tests/generate/batch",
        data=fields,
        files=[
            ("files", (item.filename, item.file, item.content_type)) for item in uploads
        ],
    )
    return validate_generated(
        data,
        test_id,
        options,
        dict(zip(fields["material_ids"], fields["source_urls"], strict=True)),
    )


def validate_generated(data, test_id, options, urls):
    try:
        result = TestDocumentV2.model_validate(data)
        ids = set(options.material_ids)
        if (
            result.id != test_id
            or set(result.metadata.material_ids or [result.metadata.material_id]) != ids
        ):
            raise ValueError("Mismatched test/source IDs")
        types = [
            kind for kind in ("single", "multiple", "matching") if kind in options.types
        ]
        base, extra = divmod(options.count, len(types))
        if Counter(q.type for q in result.questions) != {
            kind: base + (index < extra) for index, kind in enumerate(types)
        }:
            raise ValueError("Mismatched question counts")
        if result.metadata.generation.parameters != {
            "count": options.count,
            "difficulty": options.difficulty,
            "types": types,
        }:
            raise ValueError("Mismatched parameters")
        for question in result.questions:
            section = question.source.section
            if (
                section.material_id not in ids
                or str(section.url).split("#", 1)[0] != urls[str(section.material_id)]
            ):
                raise ValueError("Invalid citation")
    except (ValidationError, ValueError, KeyError, TypeError):
        raise HTTPException(
            status_code=502, detail="Некорректный результат генерации ML"
        ) from None
    return result


def review_test(payload: TestDocumentV2, answers):
    data = request_ml(
        "POST",
        "/v1/tests/review",
        json={
            "test": payload.model_dump(mode="json"),
            "answers": [a.model_dump(mode="json") for a in answers],
        },
    )
    try:
        result = ReviewResult.model_validate(data)
        maximum = sum(q.points for q in payload.questions)
        questions = {q.id: q for q in payload.questions}
        if (
            result.test_id != payload.id
            or result.max_points != maximum
            or result.points > maximum
            or abs(result.fraction - result.points / maximum) > 1e-8
        ):
            raise ValueError("Invalid score")
        if len({r.question_id for r in result.review}) != len(result.review):
            raise ValueError("Duplicate corrections")
        if (
            abs(
                result.points
                - (maximum - sum(r.max_points - r.points for r in result.review))
            )
            > 1e-8
        ):
            raise ValueError("Score does not match corrections")
        for item in result.review:
            question = questions[item.question_id]
            if (
                item.max_points != question.points
                or item.fraction >= 1
                or item.corrections.type != question.type
                or abs(item.points - item.fraction * question.points) > 1e-8
                or item.source != question.source
                or item.explanation != question.explanation
            ):
                raise ValueError("Invalid review")
        expected_sections = {
            r.source.section.id: r.source.section
            for r in result.review
            if r.source is not None
        }
        if {s.id: s for s in result.recommendations} != expected_sections:
            raise ValueError("Invalid recommendations")
    except (ValidationError, ValueError, KeyError, TypeError):
        raise HTTPException(
            status_code=502, detail="Некорректный результат проверки ML"
        ) from None
    return result
