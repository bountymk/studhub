from datetime import datetime, timezone
from uuid import UUID, uuid4

from app.core.config import Settings, get_settings
from app.core.errors import MLServiceError
from app.parsers.documents import parse_document
from app.providers.deepseek import (
    STRUCTURED_SUMMARY_PROMPT_VERSION,
    DeepSeekProvider,
    StructuredSummaryProvider,
)
from app.schemas.common import GenerationInfo
from app.schemas.documents import (
    DocumentAnalysisV2,
    StructuredSummaryContent,
    SummaryOptions,
)
from app.services.summaries import summarize_structured_text

PIPELINE_VERSION = "2.0.0"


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
    parsed, source = parse_document(data, filename, settings)
    owned_provider = DeepSeekProvider(settings) if provider is None else None
    selected_provider = owned_provider if owned_provider is not None else provider
    try:
        draft, content, chunks, calls = summarize_structured_text(
            parsed.text, options, selected_provider, settings
        )
    finally:
        if owned_provider is not None:
            owned_provider.close()
    return DocumentAnalysisV2(
        schema_version="2.0",
        id=uuid4(),
        material_id=material_id,
        created_at=datetime.now(timezone.utc),
        source=source,
        topic=draft.topic,
        summary=StructuredSummaryContent(
            content=content,
            length=options.length,
            language=options.language,
            max_words=options.word_limit,
            word_count=len(content.split()),
            sections=draft.sections,
            key_definitions=draft.key_definitions,
            conclusions=draft.conclusions,
        ),
        generation=GenerationInfo(
            kind="document_summary",
            provider=selected_provider.provider_name,
            model=selected_provider.model_name,
            pipeline_version=PIPELINE_VERSION,
            prompt_version=STRUCTURED_SUMMARY_PROMPT_VERSION,
            parameters={
                "requested_max_words": options.word_limit,
                "chunk_chars": settings.summary_chunk_chars,
                "source_chunks": chunks,
                "successful_steps": calls,
                "temperature": 0,
                "thinking": "disabled",
            },
        ),
    )
