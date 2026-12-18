import json
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import ValidationError

from app.core.config import get_settings
from app.core.errors import MLServiceError, ProviderError
from app.main import create_app
from app.parsers.base import normalize_text
from app.schemas.documents import StructuredSummaryDraft, SummaryDraft, SummaryOptions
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
    assert result.summary.word_count <= limit
    assert result.summary.length == length
    assert result.source.sha256
    schema = contracts()["document-analysis.v2.schema.json"]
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
    assert all(call["max_words"] <= 25 for call in provider.calls)


def test_short_sources_fit_the_smallest_structured_budget(settings, provider):
    result = process_document(
        b"Term",
        "short.txt",
        options=SummaryOptions(max_words=10),
        provider=provider,
        settings=settings,
    )
    assert result.summary.word_count <= result.summary.max_words == 10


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


def test_long_unbroken_intermediate_note_does_not_abort_summary(settings):
    class LongParagraph(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append(kwargs)
            return SummaryDraft(topic="Тема", summary=" ".join(["полезный"] * 400))

    configured = settings.model_copy(update={"summary_chunk_chars": 2000})
    provider = LongParagraph()
    result = process_document(
        b"source " * 400,
        "notes.txt",
        provider=provider,
        settings=configured,
    )
    assert result.generation.parameters["source_chunks"] == 2
    assert result.generation.parameters["successful_steps"] == 3
    assert all(call["max_words"] <= 100 for call in provider.calls)
    assert "полезный" in provider.calls[-1]["text"]
    assert len(provider.calls[-1]["text"]) <= configured.summary_chunk_chars


def test_invalid_intermediate_notes_fall_back_to_source_excerpts(settings):
    class InvalidNotes(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append(kwargs)
            raise ProviderError("invalid_model_response", "Invalid note")

    configured = settings.model_copy(update={"summary_chunk_chars": 2000})
    provider = InvalidNotes()
    result = process_document(
        ("Первый фрагмент. " + "слово " * 330 + " Второй фрагмент. " + "текст " * 160).encode(),
        "notes.txt",
        provider=provider,
        settings=configured,
    )
    assert result.generation.parameters["source_excerpt_steps"] == 2
    assert result.generation.parameters["successful_steps"] == 1
    assert "Первый фрагмент." in provider.calls[-1]["text"]
    assert "Второй фрагмент." in provider.calls[-1]["text"]


def test_chunk_limit_fails_before_model_call(settings, provider):
    configured = settings.model_copy(update={"summary_chunk_chars": 2000, "summary_max_chunks": 1})
    with pytest.raises(MLServiceError) as caught:
        process_document(b"word " * 1000, "long.txt", provider=provider, settings=configured)
    assert caught.value.code == "too_many_chunks"
    assert provider.calls == []


@pytest.mark.parametrize("recover", [True, False])
def test_oversized_output_retried_once(settings, recover):
    class WrongLength(StubProvider):
        def summarize_structured(self, text, **kwargs):
            if recover and self.calls:
                return super().summarize_structured(text, **kwargs)
            self.calls.append(kwargs)
            return StructuredSummaryDraft(
                topic="Тема",
                sections=[{"heading": "Тема", "key_points": ["word " * 101]}],
                key_definitions=[],
                conclusions=["Итог."],
            )

    provider = WrongLength()
    if recover:
        result = process_document(b"source " * 120, "a.txt", provider=provider, settings=settings)
        assert result.summary.sections[0].key_points == ["Тезис."]
    else:
        with pytest.raises(ProviderError) as caught:
            process_document(b"source " * 120, "a.txt", provider=provider, settings=settings)
        assert caught.value.code == "invalid_model_response"
    assert len(provider.calls) == 2
    assert provider.calls[-1]["repair"] is True


def test_provider_outage_is_not_retried_as_bad_content(settings):
    class Unavailable(StubProvider):
        def summarize_structured(self, text, **kwargs):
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

        def summarize_structured(self, text, **kwargs):
            if fail:
                raise ProviderError("provider_timeout", "Timeout", 504)
            return super().summarize_structured(text, **kwargs)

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


@pytest.mark.parametrize(
    "long,verbose,expected_map_calls", [(False, False, 0), (True, False, 2), (True, True, 4)]
)
def test_structured_summary_combines_chunks_of_one_material(
    settings, monkeypatch, long, verbose, expected_map_calls
):
    class StructuredProvider(StubProvider):
        def summarize(self, text, **kwargs):
            self.calls.append(text)
            markers = [marker for marker in ("TCP", "UDP") if marker in text]
            note = " ".join(markers)
            if verbose:
                note += "\n" + "OVERBUDGET " * 90
            return SummaryDraft(topic="Учебные темы", summary=note)

        def summarize_structured(self, text, **kwargs):
            self.final_input = text
            return StructuredSummaryDraft(
                topic="Сетевые протоколы",
                sections=[{"heading": "TCP и UDP", "key_points": ["Основные понятия."]}],
                key_definitions=[{"term": "TCP", "definition": "Транспортный протокол."}],
                conclusions=["UDP предоставляет доставку дейтаграмм."],
            )

        def close(self):
            self.closed = True

    provider = StructuredProvider()
    monkeypatch.setattr("app.services.documents.DeepSeekProvider", lambda settings: provider)
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings.model_copy(
        update={"summary_chunk_chars": 2000}
    )
    material_id = str(uuid4())
    first = b"TCP provides reliable delivery. "
    second = b"UDP sends datagrams. "
    if long:
        first *= 63
        second *= 63
    source = first + b"\n" + second
    with TestClient(app) as client:
        response = client.post(
            "/v1/documents/analyze",
            files={"file": ("protocols.txt", source)},
            data={"material_id": material_id, "max_words": 70},
        )
    assert response.status_code == 200, response.text
    body = response.json()
    Draft202012Validator(
        contracts()["document-analysis.v2.schema.json"], format_checker=FormatChecker()
    ).validate(body)
    assert body["material_id"] == material_id
    assert "TCP" in provider.final_input and "UDP" in provider.final_input
    assert "OVERBUDGET" not in provider.final_input
    parameters = body["generation"]["parameters"]
    assert parameters["source_chunks"] == (2 if long else 1)
    assert parameters["successful_steps"] == (3 if long else 1)
    assert len(provider.calls) == expected_map_calls
    assert provider.closed
    summary = body["summary"]
    assert summary["sections"][0]["heading"] == "TCP и UDP"
    assert summary["key_definitions"][0]["term"] == "TCP"
    assert "## Выводы" in summary["content"]
    assert summary["word_count"] <= summary["max_words"] == 70
