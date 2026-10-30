import json
from uuid import uuid4

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import ValidationError

from app.core.errors import MLServiceError, ProviderError
from app.parsers.base import normalize_text
from app.schemas.documents import SummaryDraft, SummaryOptions
from app.schemas.export import contracts
from app.services.documents import process_document
from app.services.storage import AnalysisStore
from app.services.summaries import split_text
from tests.conftest import StubProvider


@pytest.mark.parametrize("length,limit", [("short", 100), ("medium", 250), ("detailed", 500)])
def test_summary_presets(settings, provider, length, limit):
    text = "учебный материал " * 600
    material_id = uuid4()
    result = process_document(
        text.encode(),
        "lecture.txt",
        material_id=material_id,
        options=SummaryOptions(length=length),
        provider=provider,
        settings=settings,
    )
    assert result.material_id == material_id
    assert result.summary.max_words == limit
    assert result.summary.word_count == 2
    assert result.summary.length == length
    assert result.source.sha256
    schema = contracts()["document-analysis.v1.schema.json"]
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(
        json.loads(result.model_dump_json())
    )


def test_custom_word_limit(settings, provider):
    result = process_document(
        ("word " * 100).encode(),
        "lesson.txt",
        options=SummaryOptions(max_words=25),
        provider=provider,
        settings=settings,
    )
    assert result.summary.max_words == 25
    assert provider.calls[-1]["max_words"] == 25


def test_short_sources_do_not_expand_budget(settings):
    class OneWord(StubProvider):
        def summarize(self, text, **kwargs):
            return SummaryDraft(topic="Тема", summary="Определение.")

    result = process_document(b"Term", "short.txt", provider=OneWord(), settings=settings)
    assert result.summary.max_words == 1


def test_all_chunks_including_document_tail_are_processed(settings, provider):
    text = "Начало " + "данные " * 1500 + " УНИКАЛЬНЫЙ_КОНЕЦ"
    configured = settings.model_copy(update={"summary_chunk_chars": 2000})
    result = process_document(text.encode(), "long.txt", provider=provider, settings=configured)
    chunk_count = result.generation.parameters["source_chunks"]
    assert chunk_count > 1
    assert "".join(call["text"] for call in provider.calls[:chunk_count]) == normalize_text(
        text, configured.max_document_chars
    )
    assert "УНИКАЛЬНЫЙ_КОНЕЦ" in provider.calls[chunk_count - 1]["text"]
    assert len(provider.calls) == chunk_count + 1
    assert all(len(call["text"]) <= 2000 for call in provider.calls)


def test_multiple_reduction_levels(settings):
    class VerboseNotes(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append({"text": text})
            return SummaryDraft(topic="Тема", summary="слово " * min(100, kwargs["max_words"]))

    configured = settings.model_copy(update={"summary_chunk_chars": 2000})
    provider = VerboseNotes()
    result = process_document(
        ("word " * 9000).encode(),
        "large.txt",
        provider=provider,
        options=SummaryOptions(max_words=100),
        settings=configured,
    )
    assert len(provider.calls) > result.generation.parameters["source_chunks"] + 1
    assert all(len(call["text"]) <= 2000 for call in provider.calls)


def test_chunk_limit_fails_before_model_call(settings, provider):
    configured = settings.model_copy(update={"summary_chunk_chars": 2000, "summary_max_chunks": 1})
    with pytest.raises(MLServiceError) as caught:
        process_document(b"word " * 1000, "long.txt", provider=provider, settings=configured)
    assert caught.value.code == "too_many_chunks"
    assert provider.calls == []


@pytest.mark.parametrize("recover", [True, False])
def test_oversized_output_retried_once(settings, recover):
    class WrongLength(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append(kwargs)
            summary = "word " * 101
            if recover and len(self.calls) == 2:
                summary = "Исправленная выжимка."
            return SummaryDraft(topic="Тема", summary=summary)

    provider = WrongLength()
    if recover:
        result = process_document(b"source " * 120, "a.txt", provider=provider, settings=settings)
        assert result.summary.content == "Исправленная выжимка."
    else:
        with pytest.raises(ProviderError) as caught:
            process_document(b"source " * 120, "a.txt", provider=provider, settings=settings)
        assert caught.value.code == "invalid_model_response"
    assert len(provider.calls) == 2
    assert provider.calls[-1]["repair"] is True


def test_provider_outage_is_not_retried_as_bad_content(settings):
    class Unavailable(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append(text)
            raise ProviderError("provider_unavailable", "Unavailable", 503)

    provider = Unavailable()
    with pytest.raises(ProviderError):
        process_document(b"source text", "a.txt", provider=provider, settings=settings)
    assert len(provider.calls) == 1


def test_unconfigured_provider_and_invalid_input_order(settings):
    with pytest.raises(ProviderError) as caught:
        process_document(b"source text", "a.txt", settings=settings)
    assert caught.value.code == "provider_not_configured"
    with pytest.raises(MLServiceError) as caught:
        process_document(b"", "a.txt", settings=settings)
    assert caught.value.code == "empty_document"


def test_storage_roundtrip_uses_id_not_filename(settings, provider, tmp_path):
    result = process_document(b"source text", "../../a.txt", provider=provider, settings=settings)
    store = AnalysisStore(tmp_path / "analyses")
    path = store.save(result)
    assert path.name == f"{result.id}.json"
    assert store.load(result.id) == result
    assert list(path.parent.glob("*.tmp")) == []
    with pytest.raises(ValueError):
        store.load("../../outside")
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["summary"]["word_count"] = 999
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValidationError):
        store.load(result.id)


def test_invalid_material_id(settings, provider):
    with pytest.raises(MLServiceError) as caught:
        process_document(
            b"source text", "a.txt", material_id="invalid", provider=provider, settings=settings
        )
    assert caught.value.code == "invalid_material_id"


def test_failed_storage_write_keeps_previous_result(settings, provider, tmp_path, monkeypatch):
    result = process_document(b"source text", "a.txt", provider=provider, settings=settings)
    store = AnalysisStore(tmp_path)
    store.save(result)

    def failed_replace(*args):
        raise OSError("Simulated disk error")

    monkeypatch.setattr("app.services.storage.os.replace", failed_replace)
    with pytest.raises(OSError):
        store.save(result.model_copy(update={"topic": "Updated topic"}))
    assert store.load(result.id) == result
    assert list(tmp_path.glob("*.tmp")) == []


@pytest.mark.parametrize("fail", [True, False])
def test_owned_provider_is_closed_even_on_failure(settings, monkeypatch, fail):
    class Owned(StubProvider):
        closed = False

        def close(self):
            self.closed = True

        def summarize(self, text, **kwargs):
            if fail:
                raise ProviderError("provider_timeout", "Timeout", 504)
            return super().summarize(text, **kwargs)

    provider = Owned()
    monkeypatch.setattr("app.services.documents.DeepSeekProvider", lambda settings: provider)
    if fail:
        with pytest.raises(ProviderError):
            process_document(b"source text", "a.txt", settings=settings)
    else:
        process_document(b"source text", "a.txt", settings=settings)
    assert provider.closed


@pytest.mark.parametrize("text", ["слово " * 600, "x" * 5000, "first\n" * 1000])
def test_chunking_has_no_data_loss(text):
    chunks = split_text(text, 2000)
    assert "".join(chunks) == text
    assert all(len(chunk) <= 2000 for chunk in chunks)
