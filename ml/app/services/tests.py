"""Generate a grounded test from an uploaded PDF, DOCX or TXT file."""

import re
from collections import Counter
from collections.abc import Iterator
from datetime import datetime, timezone
from time import monotonic
from urllib.parse import urldefrag
from uuid import UUID

from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import MLServiceError, ProviderError
from app.parsers.base import ParsedText, normalize_text
from app.parsers.documents import parse_document
from app.providers.deepseek import TEST_PROMPT_VERSION, DeepSeekProvider, QuestionProvider
from app.schemas.common import GenerationInfo
from app.schemas.test_generation import SectionReference, TestDocumentV2, TestGenerationOptions
from app.services.summaries import split_text

GENERATION_SECONDS = 15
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


def _source_excerpts(
    parsed: ParsedText, source_url: str
) -> dict[str, tuple[SectionReference, str]]:
    url = urldefrag(source_url).url
    pages = [(None, parsed.text)]
    if parsed.pages is not None:
        pages = [
            (number, normalize_text(text, len(text)))
            for number, text in enumerate(parsed.pages, start=1)
            if text.replace("\x00", "").strip()
        ]
    excerpts = {}
    number = 0
    for page, text in pages:
        for fragment in split_text(text, SECTION_CHARS):
            number += 1
            section_id = f"section-{number}"
            reference = SectionReference(
                id=section_id,
                title=f"Страница {page}" if page is not None else f"Фрагмент {number}",
                url=f"{url}#page={page}" if page is not None else f"{url}#{section_id}",
                page=page,
            )
            for quote in _split_excerpts(fragment):
                excerpts[f"e{len(excerpts) + 1}"] = (reference, quote)
    return excerpts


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
    if monotonic() >= deadline:
        raise MLServiceError("generation_timeout", "Истекло время генерации теста.", 504)
    parsed, source = parse_document(data, filename, settings)
    excerpts = _source_excerpts(parsed, str(options.source_url))
    base_count, extra = divmod(options.count, len(QUESTION_TYPES))
    counts = {kind: base_count + (index < extra) for index, kind in enumerate(QUESTION_TYPES)}

    if monotonic() >= deadline:
        raise MLServiceError("generation_timeout", "Истекло время генерации теста.", 504)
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
                        "material_id": options.material_id,
                        "title": source.filename,
                        "language": "und",
                        "created_at": datetime.now(timezone.utc),
                        "generation": GenerationInfo(
                            kind="test_generation",
                            provider=selected.provider_name,
                            model=selected.model_name,
                            pipeline_version="1.1.0",
                            prompt_version=TEST_PROMPT_VERSION,
                            parameters={"count": options.count, "difficulty": options.difficulty},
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
            raise MLServiceError("generation_timeout", "Истекло время генерации теста.", 504)
        return test
    finally:
        if owned is not None:
            owned.close()
