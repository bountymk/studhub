"""Bounded hierarchical summarization. Every source chunk is processed."""

import re

from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import MLServiceError, ProviderError
from app.providers.deepseek import StructuredSummaryProvider, SummaryProvider
from app.schemas.documents import (
    MAX_SUMMARY_CHARS,
    StructuredSummaryDraft,
    SummaryDraft,
    SummaryOptions,
)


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
    provider: SummaryProvider,
    text: str,
    *,
    max_words: int,
    max_chars: int,
    language: str,
) -> tuple[SummaryDraft, bool]:
    fallback = None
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
                return draft, False
            fallback = _fit_note(draft, max_words, max_chars) or fallback
        except ProviderError as exc:
            if exc.code != "invalid_model_response":
                raise
        except ValidationError:
            pass
    if fallback is not None:
        return fallback, False
    # Keep useful source text for this step if the model returned no usable note.
    # The final synthesis still sees all chunks and generates the student-facing result.
    if text.strip():
        topic = "Фрагмент источника" if language.startswith("ru") else "Source excerpt"
        excerpt = _fit_note(SummaryDraft(topic=topic, summary=text), max_words, max_chars)
        if excerpt is not None:
            return excerpt, True
    raise ProviderError(
        "invalid_model_response", "Модель дважды нарушила формат или лимит выжимки."
    )


def _fit_note(draft: SummaryDraft, max_words: int, max_chars: int) -> SummaryDraft | None:
    """Keep complete sentences when possible, and bound an unbroken note by words."""
    sentences = []
    for piece in re.split(r"\n+|(?<=[.!?])\s+", draft.summary):
        sentence = piece.strip()
        words = len(sentence.split())
        if sentence and len(sentence) <= max_chars and words <= max_words:
            sentences.append(sentence)
            max_chars -= len(sentence) + 1
            max_words -= words
    if not sentences:
        # A long paragraph may have no sentence boundary. It is still useful as
        # an excerpt for the final synthesis if we stop at a word boundary.
        words = []
        size = 0
        for word in draft.summary.split():
            size += len(word) + (1 if words else 0)
            if size > max_chars or len(words) >= max_words:
                break
            words.append(word)
        if words:
            sentences.append(" ".join(words))
    if sentences:
        return SummaryDraft(topic=draft.topic, summary="\n".join(sentences))
    return None


def _reduce_text(
    chunks: list[str],
    *,
    max_words: int,
    language: str,
    provider: SummaryProvider,
    settings: Settings,
) -> tuple[str, int, int, int]:
    if not chunks:
        raise MLServiceError("empty_document", "Документ не содержит текста.")
    chunk_count = len(chunks)
    if chunk_count > settings.summary_max_chunks:
        raise MLServiceError(
            "too_many_chunks", "Документ требует слишком много вызовов модели.", 413
        )
    map_calls = 0
    excerpt_steps = 0
    reduction_rounds = 0
    note_chars = settings.summary_chunk_chars // 3
    # Note bounds guarantee that every reduction level shrinks the input.
    while len(chunks) > 1:
        notes = []
        for chunk in chunks:
            draft, used_excerpt = _generate(
                provider,
                chunk,
                max_words=min(150, max_words, max(1, len(chunk.split())), note_chars // 10),
                max_chars=note_chars,
                language=language,
            )
            notes.append(f"{draft.topic}\n{draft.summary}")
            if used_excerpt:
                excerpt_steps += 1
            else:
                map_calls += 1
        chunks = split_text("\n\n".join(notes), settings.summary_chunk_chars)
        reduction_rounds += 1
        if reduction_rounds > 10:
            raise ProviderError(
                "reduction_failed", "Не удалось объединить выжимки в пределах лимита."
            )
    return chunks[0], chunk_count, map_calls, excerpt_steps


def summarize_structured_chunks(
    source_chunks: list[str],
    options: SummaryOptions,
    provider: StructuredSummaryProvider,
    settings: Settings,
) -> tuple[StructuredSummaryDraft, str, int, int, int]:
    reduced, chunks, map_calls, excerpt_steps = _reduce_text(
        source_chunks,
        max_words=options.word_limit,
        language=options.language,
        provider=provider,
        settings=settings,
    )
    for attempt in range(2):
        try:
            target_words = max(1, options.word_limit * (4 - attempt) // 5)
            draft = provider.summarize_structured(
                reduced,
                max_words=target_words,
                language=options.language,
                repair=bool(attempt),
            )
            draft = StructuredSummaryDraft.model_validate(draft.model_dump())
            content = draft.render(options.language)
            if len(content.split()) <= options.word_limit and len(content) <= MAX_SUMMARY_CHARS:
                return draft, content, chunks, map_calls + 1, excerpt_steps
        except ProviderError as exc:
            if exc.code != "invalid_model_response":
                raise
        except ValidationError:
            pass
    raise ProviderError(
        "invalid_model_response", "Модель дважды нарушила формат или лимит выжимки."
    )
