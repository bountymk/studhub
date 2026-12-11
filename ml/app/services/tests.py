"""Generate a grounded test from the selected PDF, DOCX and TXT materials."""

import re
from collections import Counter
from collections.abc import Iterator
from datetime import datetime, timezone
from time import monotonic
from urllib.parse import urldefrag
from uuid import UUID

from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import NO_TEXT_LAYER, MLServiceError, ProviderError, generation_timeout
from app.parsers.base import ParsedText, normalize_text
from app.parsers.documents import parse_document
from app.providers.deepseek import TEST_PROMPT_VERSION, DeepSeekProvider, QuestionProvider
from app.schemas.common import GenerationInfo
from app.schemas.test_generation import (
    BatchTestOptions,
    SectionReference,
    TestDocumentV2,
    TestGenerationOptions,
)
from app.services.summaries import split_text

GENERATION_SECONDS = 30
SECTION_CHARS = 3000
EXCERPT_CHARS = 500
QUESTION_TYPES = ("single", "multiple", "matching")


def _split_excerpts(text: str) -> Iterator[str]:
    text = text.strip()
    minimum = EXCERPT_CHARS // 2
    while len(text) > EXCERPT_CHARS:
        window = text[:EXCERPT_CHARS]
        boundary = window.rfind("\n\n")
        if boundary < minimum:
            sentence_ends = re.finditer(r"[.!?](?=\s)", text[: EXCERPT_CHARS + 1])
            boundary = max((match.end() for match in sentence_ends), default=0)
        if boundary < minimum:
            boundary = max(window.rfind("\n"), window.rfind(" "))
        if boundary < minimum:
            boundary = EXCERPT_CHARS
        yield text[:boundary].rstrip()
        text = text[boundary:].lstrip()
    if text:
        yield text


def _index_excerpts(
    excerpts: dict[str, tuple[SectionReference, str]],
    parsed: ParsedText,
    material_id: UUID,
    source_url: str,
    *,
    qualify_section_ids: bool,
) -> None:
    url = urldefrag(source_url).url
    pages = [(None, parsed.text)]
    if parsed.pages is not None:
        pages = [
            (number, normalize_text(text, len(text)))
            for number, text in enumerate(parsed.pages, start=1)
            if text.replace("\x00", "").strip()
        ]
    number = 0
    for page, text in pages:
        for fragment in split_text(text, SECTION_CHARS):
            number += 1
            section_id = f"section-{number}"
            reference = SectionReference(
                id=f"{material_id}-{section_id}" if qualify_section_ids else section_id,
                title=f"Страница {page}" if page is not None else f"Фрагмент {number}",
                url=f"{url}#page={page}" if page is not None else f"{url}#{section_id}",
                page_number=page,
                material_id=material_id,
            )
            for quote in _split_excerpts(fragment):
                excerpts[f"e{len(excerpts) + 1}"] = (reference, quote)


def _attach_sources(payload: object, excerpts: dict[str, tuple[SectionReference, str]]) -> list:
    error = ProviderError("invalid_model_response", "Ответ модели не соответствует схеме теста.")
    if not isinstance(payload, dict) or payload.keys() != {"questions"}:
        raise error
    questions = payload["questions"]
    if not isinstance(questions, list):
        raise error
    if not questions:
        raise MLServiceError(
            "insufficient_source", "В материале недостаточно фактов для заданного числа вопросов."
        )
    sourced_questions = []
    for question in questions:
        if not isinstance(question, dict):
            raise error
        source_id = question.get("source_id")
        if not isinstance(source_id, str) or source_id not in excerpts or "source" in question:
            raise ProviderError("invalid_citation", "Модель указала неверный фрагмент источника.")
        reference, quote = excerpts[source_id]
        sourced = {key: value for key, value in question.items() if key != "source_id"}
        sourced["source"] = {"section": reference, "quote": quote}
        sourced_questions.append(sourced)
    return sourced_questions


def generate_test(
    data: bytes,
    filename: str,
    *,
    test_id: UUID,
    options: TestGenerationOptions,
    settings: Settings,
    deadline: float,
    provider: QuestionProvider | None = None,
) -> TestDocumentV2:
    return generate_test_from_materials(
        [(data, filename)],
        test_id=test_id,
        options=BatchTestOptions(
            material_ids=[options.material_id],
            source_urls=[options.source_url],
            count=options.count,
            difficulty=options.difficulty,
            types=options.types,
        ),
        settings=settings,
        deadline=deadline,
        provider=provider,
    )


def generate_test_from_materials(
    uploads: list[tuple[bytes, str]],
    *,
    test_id: UUID,
    options: BatchTestOptions,
    settings: Settings,
    deadline: float,
    provider: QuestionProvider | None = None,
) -> TestDocumentV2:
    if monotonic() >= deadline:
        raise generation_timeout()
    if len(uploads) != len(options.material_ids):
        raise MLServiceError("invalid_material_selection", "Для каждого material_id нужен файл.")

    excerpts: dict[str, tuple[SectionReference, str]] = {}
    filenames = []
    text_chars = 0
    for (data, filename), material_id, source_url in zip(
        uploads, options.material_ids, options.source_urls, strict=True
    ):
        if monotonic() >= deadline:
            raise generation_timeout()
        try:
            parsed, source = parse_document(data, filename, settings)
        except MLServiceError as exc:
            if exc.code == "ocr_required":
                raise MLServiceError(
                    NO_TEXT_LAYER,
                    f"В PDF для материала {material_id} нет текстового слоя. "
                    "Загрузите PDF с выделяемым текстом или распознайте текст в скане (OCR).",
                ) from exc
            raise
        filenames.append(source.filename)
        text_chars += len(parsed.text)
        if text_chars > settings.max_document_chars:
            raise MLServiceError(
                "document_too_long", "Превышен лимит текста выбранных материалов.", 413
            )
        _index_excerpts(
            excerpts, parsed, material_id, str(source_url), qualify_section_ids=len(uploads) > 1
        )
    selected_types = [kind for kind in QUESTION_TYPES if kind in options.types]
    base_count, extra = divmod(options.count, len(selected_types))
    counts = {kind: base_count + (index < extra) for index, kind in enumerate(selected_types)}

    if monotonic() >= deadline:
        raise generation_timeout()
    owned = DeepSeekProvider(settings) if provider is None else None
    selected = owned if owned is not None else provider
    try:
        payload = selected.generate_questions(
            {key: text for key, (_, text) in excerpts.items()},
            counts=counts,
            difficulty=options.difficulty,
            deadline=deadline,
        )
        questions = _attach_sources(payload, excerpts)
        try:
            test = TestDocumentV2.model_validate(
                {
                    "schema_version": "2.0",
                    "id": test_id,
                    "metadata": {
                        "material_id": options.material_ids[0] if len(uploads) == 1 else None,
                        "material_ids": options.material_ids,
                        "title": filenames[0] if len(filenames) == 1 else ", ".join(filenames),
                        "language": "und",
                        "created_at": datetime.now(timezone.utc),
                        "generation": GenerationInfo(
                            kind="test_generation",
                            provider=selected.provider_name,
                            model=selected.model_name,
                            pipeline_version="1.2.0",
                            prompt_version=TEST_PROMPT_VERSION,
                            parameters={
                                "count": options.count,
                                "difficulty": options.difficulty,
                                "types": selected_types,
                            },
                        ),
                    },
                    "questions": questions,
                }
            )
        except ValidationError as exc:
            raise ProviderError(
                "invalid_model_response", "Ответ модели не соответствует схеме теста."
            ) from exc
        if Counter(question.type for question in test.questions) != counts:
            raise ProviderError(
                "invalid_question_counts", "Модель вернула неверное число вопросов по типам."
            )
        if monotonic() >= deadline:
            raise generation_timeout()
        return test
    finally:
        if owned is not None:
            owned.close()
