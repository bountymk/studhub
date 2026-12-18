from dataclasses import dataclass
from datetime import datetime, timezone
from time import monotonic
from typing import BinaryIO
from uuid import UUID, uuid4

from app.core.config import Settings, get_settings
from app.core.errors import MLServiceError
from app.parsers.documents import parse_document
from app.parsers.ocr import OCR_SECONDS
from app.providers.deepseek import (
    STRUCTURED_SUMMARY_PROMPT_VERSION,
    SUMMARY_SECONDS,
    DeepSeekProvider,
    StructuredSummaryProvider,
)
from app.schemas.common import GenerationInfo
from app.schemas.documents import (
    DocumentAnalysisV2,
    SpaceSummary,
    SpaceSummarySource,
    StructuredSummaryContent,
    SummaryOptions,
)
from app.services.summaries import split_text, summarize_structured_chunks

PIPELINE_VERSION = "2.0.0"


@dataclass(frozen=True)
class SpaceMaterial:
    material_id: UUID
    filename: str
    file: BinaryIO


def process_document(
    data: bytes,
    filename: str,
    *,
    material_id: UUID | None = None,
    options: SummaryOptions | None = None,
    provider: StructuredSummaryProvider | None = None,
    settings: Settings | None = None,
) -> DocumentAnalysisV2:
    """Extract text, generate a topic and summary, return a serializable contract.

    Raises MLServiceError on invalid files or provider failures. Makes no storage
    writes. An injected provider is owned by the caller and is never closed here.
    """
    settings = settings or get_settings()
    options = options or SummaryOptions()
    if material_id is not None and not isinstance(material_id, UUID):
        try:
            material_id = UUID(str(material_id))
        except ValueError as exc:
            raise MLServiceError("invalid_material_id", "material_id должен быть UUID.") from exc
    parsed, source = parse_document(
        data, filename, settings, ocr_deadline=monotonic() + OCR_SECONDS
    )
    topic, summary, generation = _build_summary(
        split_text(parsed.text, settings.summary_chunk_chars),
        kind="document_summary",
        options=options,
        provider=provider,
        settings=settings,
    )
    return DocumentAnalysisV2(
        schema_version="2.0",
        id=uuid4(),
        material_id=material_id,
        created_at=datetime.now(timezone.utc),
        source=source,
        topic=topic,
        summary=summary,
        generation=generation,
    )


def process_space(
    space_id: UUID,
    materials: list[SpaceMaterial],
    *,
    options: SummaryOptions,
    settings: Settings,
    provider: StructuredSummaryProvider | None = None,
) -> SpaceSummary:
    """Summarize every material in the space snapshot supplied by the caller."""
    if not materials:
        raise MLServiceError("empty_space", "В пространстве нет материалов для выжимки.")
    if len({material.material_id for material in materials}) != len(materials):
        raise MLServiceError(
            "invalid_material_selection", "Идентификаторы материалов должны быть уникальны."
        )

    chunks: list[str] = []
    sources: list[SpaceSummarySource] = []
    ocr_deadline = monotonic() + OCR_SECONDS
    for material in materials:
        try:
            data = material.file.read(settings.max_upload_bytes + 1)
            parsed, source = parse_document(
                data, material.filename, settings, ocr_deadline=ocr_deadline
            )
        except MLServiceError as exc:
            raise MLServiceError(
                exc.code, f"Материал {material.material_id}. {exc.message}", exc.status_code
            ) from exc
        sources.append(SpaceSummarySource(material_id=material.material_id, source=source))

        heading = f"### {' '.join(source.filename.split())}\n"
        for part in split_text(parsed.text, settings.summary_chunk_chars - len(heading)):
            chunk = heading + part
            if chunks and len(chunks[-1]) + 2 + len(chunk) <= settings.summary_chunk_chars:
                chunks[-1] += "\n\n" + chunk
            else:
                chunks.append(chunk)
            if len(chunks) > settings.summary_max_chunks:
                raise MLServiceError(
                    "too_many_chunks", "Текст всех материалов превышает лимит выжимки.", 413
                )

    topic, summary, generation = _build_summary(
        chunks, kind="space_summary", options=options, provider=provider, settings=settings
    )
    return SpaceSummary(
        schema_version="1.0",
        id=uuid4(),
        space_id=space_id,
        created_at=datetime.now(timezone.utc),
        materials=sources,
        topic=topic,
        summary=summary,
        generation=generation,
    )


def _build_summary(
    source_chunks: list[str],
    *,
    kind: str,
    options: SummaryOptions,
    provider: StructuredSummaryProvider | None,
    settings: Settings,
) -> tuple[str, StructuredSummaryContent, GenerationInfo]:
    owned_provider = DeepSeekProvider(settings) if provider is None else None
    if owned_provider is not None:
        owned_provider.summary_deadline = monotonic() + SUMMARY_SECONDS
    selected_provider = owned_provider if owned_provider is not None else provider
    try:
        draft, content, chunks, calls, excerpt_steps = summarize_structured_chunks(
            source_chunks, options, selected_provider, settings
        )
    finally:
        if owned_provider is not None:
            owned_provider.close()
    return (
        draft.topic,
        StructuredSummaryContent(
            content=content,
            length=options.length,
            language=options.language,
            max_words=options.word_limit,
            word_count=len(content.split()),
            sections=draft.sections,
            key_definitions=draft.key_definitions,
            conclusions=draft.conclusions,
        ),
        GenerationInfo(
            kind=kind,
            provider=selected_provider.provider_name,
            model=selected_provider.model_name,
            pipeline_version=PIPELINE_VERSION,
            prompt_version=STRUCTURED_SUMMARY_PROMPT_VERSION,
            parameters={
                "requested_max_words": options.word_limit,
                "chunk_chars": settings.summary_chunk_chars,
                "source_chunks": chunks,
                "successful_steps": calls,
                "source_excerpt_steps": excerpt_steps,
                "temperature": 0,
                "thinking": "disabled",
            },
        ),
    )
