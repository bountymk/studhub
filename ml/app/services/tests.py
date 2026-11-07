"""Generate a grounded test from an uploaded PDF, DOCX or TXT file."""

from collections import Counter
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
QUESTION_TYPES = ("single", "multiple", "matching")


def _source_sections(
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
    sections = {}
    for page, text in pages:
        for fragment in split_text(text, SECTION_CHARS):
            number = len(sections) + 1
            section_id = f"section-{number}"
            reference = SectionReference(
                id=section_id,
                title=f"Страница {page}" if page is not None else f"Фрагмент {number}",
                url=f"{url}#page={page}" if page is not None else f"{url}#{section_id}",
                page=page,
            )
            sections[section_id] = (reference, fragment)
    return sections


def _attach_sources(payload: object, sections: dict[str, tuple[SectionReference, str]]) -> list:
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
        source = question.get("source")
        if not isinstance(source, dict) or source.keys() != {"section_id", "quote"}:
            raise error
        section_id, quote = source["section_id"], source["quote"]
        if not isinstance(section_id, str) or section_id not in sections:
            raise ProviderError("invalid_citation", "Модель указала неизвестный раздел.")
        reference, text = sections[section_id]
        if not isinstance(quote, str) or not quote.strip() or len(quote) > 500 or quote not in text:
            raise ProviderError("invalid_citation", "Цитата отсутствует в указанном разделе.")
        sourced_questions.append({**question, "source": {"section": reference, "quote": quote}})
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
    sections = _source_sections(parsed, str(options.source_url))
    base_count, extra = divmod(options.count, len(QUESTION_TYPES))
    counts = {kind: base_count + (index < extra) for index, kind in enumerate(QUESTION_TYPES)}

    if monotonic() >= deadline:
        raise MLServiceError("generation_timeout", "Истекло время генерации теста.", 504)
    owned = DeepSeekProvider(settings) if provider is None else None
    selected = owned if owned is not None else provider
    try:
        payload = selected.generate_questions(
            {key: text for key, (_, text) in sections.items()},
            counts=counts,
            difficulty=options.difficulty,
            deadline=deadline,
        )
        questions = _attach_sources(payload, sections)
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
                            pipeline_version="1.0.0",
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
