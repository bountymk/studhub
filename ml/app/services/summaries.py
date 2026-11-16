"""Bounded hierarchical summarization. Every source chunk is processed."""

from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import MLServiceError, ProviderError
from app.providers.deepseek import SummaryProvider
from app.schemas.documents import SummaryDraft, SummaryOptions


def split_text(text: str, max_chars: int) -> list[str]:
    if max_chars < 1:
        raise ValueError("max_chars must be positive")
    chunks = []
    while len(text) > max_chars:
        boundary = max(text.rfind("\n", 0, max_chars), text.rfind(" ", 0, max_chars))
        if boundary < max_chars // 2:
            boundary = max_chars
        chunks.append(text[:boundary])
        text = text[boundary:]
    if text:
        chunks.append(text)
    return chunks


def _generate(
    provider: SummaryProvider, text: str, *, max_words: int, max_chars: int, language: str
) -> SummaryDraft:
    for attempt in range(2):
        try:
            draft = provider.summarize(
                text,
                max_words=max_words,
                max_chars=max_chars,
                language=language,
                repair=bool(attempt),
            )
            # Revalidate injected providers too; never silently cut a sentence or JSON.
            draft = SummaryDraft.model_validate(draft.model_dump())
            if len(draft.summary.split()) <= max_words and len(draft.summary) <= max_chars:
                return draft
        except ProviderError as exc:
            if exc.code != "invalid_model_response":
                raise
        except ValidationError:
            pass
    raise ProviderError(
        "invalid_model_response", "Модель дважды нарушила формат или лимит выжимки."
    )


def summarize_text(
    text: str, options: SummaryOptions, provider: SummaryProvider, settings: Settings
) -> tuple[SummaryDraft, int, int, int]:
    if not isinstance(text, str) or not text.strip():
        raise MLServiceError("empty_document", "Документ не содержит текста.")
    chunks = split_text(text, settings.summary_chunk_chars)
    chunk_count = len(chunks)
    if chunk_count > settings.summary_max_chunks:
        raise MLServiceError(
            "too_many_chunks", "Документ требует слишком много вызовов модели.", 413
        )
    effective_limit = min(options.word_limit, len(text.split()))
    map_calls = 0
    reduction_rounds = 0
    # Note bounds guarantee that every reduction level shrinks the input.
    while len(chunks) > 1:
        notes = []
        for chunk in chunks:
            draft = _generate(
                provider,
                chunk,
                max_words=min(150, effective_limit, max(1, len(chunk.split()))),
                max_chars=settings.summary_chunk_chars // 3,
                language=options.language,
            )
            notes.append(f"{draft.topic}\n{draft.summary}")
            map_calls += 1
        chunks = split_text("\n\n".join(notes), settings.summary_chunk_chars)
        reduction_rounds += 1
        if reduction_rounds > 10:
            raise ProviderError(
                "reduction_failed", "Не удалось объединить выжимки в пределах лимита."
            )
    final = _generate(
        provider,
        chunks[0],
        max_words=effective_limit,
        max_chars=32000,
        language=options.language,
    )
    return final, chunk_count, map_calls + 1, effective_limit
