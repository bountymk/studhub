import hashlib
import uuid
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
from io import BytesIO
from types import SimpleNamespace

import httpx
import pytest
from pypdf import PdfReader
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import SQLAlchemyError

from app.api import summaries
from app.core import summary_ml
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, SpaceSummary, Subject
from app.schemas.space_summary import SpaceSummaryRead
from tests.conftest import auth_header, make_token


@pytest.fixture
def summary_data(db_session, tmp_path, monkeypatch):
    if not inspect(db_session.bind).has_table("space_summary", schema="public"):
        pytest.fail("Нет space_summary: выполните согласованный db/migrations/20261127_space_summary.sql")
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    owner, other = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"summary-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def space(user=owner, public=False):
        row = Space(user_id=user, subject_id=subject.id, title="Экзамен по базам данных", is_public=public)
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, data=b"Transactions isolate operations.", file_type="txt"):
        identifier = uuid.uuid4()
        row = Material(
            is_public=source.is_public, id=identifier, space_id=source.id, subject_id=subject.id, user_id=source.user_id,
            title="Lecture", file_type=file_type, file_url=f"/materials/{identifier}/file",
            file_size_bytes=len(data),
        )
        db_session.add(row)
        db_session.flush()
        (tmp_path / f"{identifier}.{file_type}").write_bytes(data)
        return row

    def link(target, original):
        db_session.add(SpaceMaterial(space_id=target.id, material_id=original.id))
        db_session.flush()

    target = space()
    original = material(target)
    return SimpleNamespace(
        owner=owner, other=other, target=target, original=original, space=space,
        material=material, link=link, folder=tmp_path,
    )


def _result(space_id, files, options):
    text = "## Основы\n- Важный тезис.\n\n## Ключевые определения\n- Транзакция — Единица работы.\n\n## Выводы\n- Полезный вывод."
    return {
        "schema_version": "1.0", "id": str(uuid.uuid4()), "space_id": str(space_id),
        "created_at": datetime.now(timezone.utc).isoformat(), "materials": files,
        "topic": "Транзакции и изоляция",
        "summary": {
            "content": text, "length": options.get("length", "detailed"),
            "language": options.get("language", "ru"),
            "max_words": int(options.get("max_words") or {"short": 100, "medium": 250, "detailed": 500}[options.get("length", "detailed")]),
            "word_count": len(text.split()),
            "sections": [{"heading": "Основы", "key_points": ["Важный тезис."]}],
            "key_definitions": [{"term": "Транзакция", "definition": "Единица работы."}],
            "conclusions": ["Полезный вывод."],
        },
        "generation": {"kind": "space_summary", "provider": "stub", "model": "offline",
                       "pipeline_version": "2.0.0", "prompt_version": "summary-structured-v4", "parameters": {}},
    }


@pytest.fixture
def ml_stub(monkeypatch):
    state = SimpleNamespace(calls=[], status=200, mutation=None, exception=None, callback=None)

    def handler(request):
        if state.exception:
            raise state.exception
        assert "authorization" not in request.headers
        message = BytesParser(policy=policy.default).parsebytes(
            b"Content-Type: " + request.headers["content-type"].encode() + b"\r\n\r\n" + request.read()
        )
        fields, uploads = {}, []
        for part in message.iter_parts():
            key = part.get_param("name", header="content-disposition")
            data = part.get_payload(decode=True)
            if key == "files":
                uploads.append((part.get_filename(), data))
            elif key == "material_ids":
                fields.setdefault(key, []).append(data.decode())
            else:
                fields[key] = data.decode()
        state.calls.append((request, fields, uploads))
        if state.callback:
            state.callback()
        if state.status != 200:
            return httpx.Response(state.status, json={"error": {"code": "internal", "message": "do-not-expose-db-details"}})
        sources = [
            {"material_id": identifier, "source": {
                "filename": filename, "format": filename.rsplit(".", 1)[1],
                "sha256": hashlib.sha256(data).hexdigest(), "size_bytes": len(data),
                "text_characters": 10, "page_count": None, "warnings": [],
            }}
            for identifier, (filename, data) in zip(fields["material_ids"], uploads, strict=True)
        ]
        payload = _result(request.url.path.split("/")[3], sources, fields)
        if state.mutation:
            state.mutation(payload)
        return httpx.Response(200, json=payload)

    monkeypatch.setattr(summary_ml, "_ml_client", lambda: httpx.Client(transport=httpx.MockTransport(handler), trust_env=False))
    return state


def _post(client, data, **kwargs):
    return client.post(
        f"/api/v1/spaces/{data.target.id}/summary/generate",
        headers=auth_header(make_token(data.owner)), **kwargs,
    )


def _pdf(client, data):
    return client.get(
        f"/api/v1/spaces/{data.target.id}/summary/export-pdf",
        headers=auth_header(make_token(data.owner)),
    )


@pytest.mark.parametrize("operation", ["generate", "export-pdf"])
@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-10)])
def test_summary_requires_auth(client, operation, token):
    headers = auth_header(token) if token else {}
    method = client.post if operation == "generate" else client.get
    response = method(f"/api/v1/spaces/{uuid.uuid4()}/summary/{operation}", headers=headers)
    assert response.status_code == 401


def test_summary_openapi(client):
    schema = client.get("/openapi.json").json()
    base = "/api/v1/spaces/{space_id}/summary/"
    generate = schema["paths"][base + "generate"]["post"]
    export = schema["paths"][base + "export-pdf"]["get"]
    for item in [generate, export]:
        assert item["security"] == [{"HTTPBearer": []}]
        assert item["parameters"][0]["schema"]["format"] == "uuid"
    assert generate["requestBody"].get("required", False) is False
    assert "application/pdf" in export["responses"]["200"]["content"]
    assert "application/json" not in export["responses"]["200"]["content"]


def test_generation_sends_own_and_public_sources_and_preserves_originals(db_client, db_session, summary_data, ml_stub):
    data = summary_data
    public = data.space(data.other, public=True)
    borrowed = data.material(public, b"Second document", "pdf")
    private = data.material(data.space(data.other), b"Hidden document")
    data.link(data.target, borrowed)
    data.link(data.target, private)
    before = {row.id: (row.space_id, row.user_id, row.file_url) for row in [data.original, borrowed, private]}
    paths = {file.name: file.read_bytes() for file in data.folder.iterdir()}
    response = _post(db_client, data)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["space_id"] == str(data.target.id)
    assert {s["material_id"] for s in result["materials"]} == {str(data.original.id), str(borrowed.id)}
    saved = db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == data.target.id))
    assert saved.payload == result and saved.id == uuid.UUID(result["id"])
    assert {file.name: file.read_bytes() for file in data.folder.iterdir()} == paths
    assert db_session.scalar(select(func.count()).select_from(Material).where(Material.id.in_(before))) == 3
    for identifier, values in before.items():
        row = db_session.get(Material, identifier)
        assert (row.space_id, row.user_id, row.file_url) == values
    assert len(ml_stub.calls) == 1 and len(ml_stub.calls[0][2]) == 2


def test_regeneration_updates_one_row_and_options(db_client, db_session, summary_data, ml_stub):
    first = _post(db_client, summary_data)
    second = _post(db_client, summary_data, json={"length": "short", "max_words": 30, "language": "ru"})
    assert first.status_code == second.status_code == 200
    assert first.json()["id"] != second.json()["id"]
    assert second.json()["summary"]["length"] == "short"
    rows = db_session.scalars(select(SpaceSummary).where(SpaceSummary.space_id == summary_data.target.id)).all()
    assert len(rows) == 1 and rows[0].payload == second.json()


@pytest.mark.parametrize("public", [False, True])
def test_foreign_and_missing_spaces_are_hidden(db_client, db_session, summary_data, ml_stub, public):
    data = summary_data
    foreign = data.space(data.other, public=public)
    db_session.add(SpaceSubscription(user_id=data.owner, space_id=foreign.id))
    db_session.flush()
    for identifier in [foreign.id, uuid.uuid4()]:
        for method, operation in [(db_client.post, "generate"), (db_client.get, "export-pdf")]:
            response = method(
                f"/api/v1/spaces/{identifier}/summary/{operation}", headers=auth_header(make_token(data.owner)),
            )
            assert response.status_code == 404
            assert response.json() == {"detail": "Пространство не найдено"}
    assert not ml_stub.calls


@pytest.mark.parametrize("body", [
    {"length": "unknown"}, {"max_words": 9}, {"max_words": 2001}, {"language": "../ru"},
    {"user_id": str(uuid.uuid4())}, {"material_ids": []},
])
def test_generation_rejects_invalid_or_client_selected_sources(db_client, summary_data, ml_stub, body):
    assert _post(db_client, summary_data, json=body).status_code == 422
    assert not ml_stub.calls


def test_empty_space_and_missing_summary(db_client, db_session, summary_data, ml_stub):
    summary_data.target = summary_data.space()
    assert _post(db_client, summary_data).status_code == 400
    assert _pdf(db_client, summary_data).status_code == 404
    assert not ml_stub.calls


@pytest.mark.parametrize("problem,status", [("missing", 404), ("empty", 422), ("large", 413), ("symlink", 409)])
def test_source_file_problems(db_client, summary_data, ml_stub, monkeypatch, problem, status):
    data = summary_data
    path = data.folder / f"{data.original.id}.txt"
    if problem == "missing":
        path.unlink()
    elif problem == "empty":
        path.write_bytes(b"")
    elif problem == "large":
        monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
        path.write_bytes(b"x" * (1024 * 1024 + 1))
    else:
        # Не нужны права Windows на создание ссылок: проверяем запрет до открытия файла.
        monkeypatch.setattr("pathlib.Path.is_symlink", lambda self: True)
    assert _post(db_client, data).status_code == status
    assert not ml_stub.calls


@pytest.mark.parametrize("limit", ["count", "total"])
def test_combined_source_limits(db_client, summary_data, ml_stub, monkeypatch, limit):
    data = summary_data
    data.material(data.target, b"x" * 600000)
    if limit == "count":
        monkeypatch.setattr(settings, "SUMMARY_MAX_MATERIALS", 1)
    else:
        (data.folder / f"{data.original.id}.txt").write_bytes(b"x" * 600000)
        monkeypatch.setattr(settings, "SUMMARY_MAX_TOTAL_SIZE_MB", 1)
    assert _post(db_client, data).status_code == 413
    assert not ml_stub.calls


@pytest.mark.parametrize("status,expected", [(413, 413), (415, 415), (422, 422), (500, 502), (503, 503), (504, 504), (302, 502)])
def test_ml_errors_preserve_saved_summary(db_client, db_session, summary_data, ml_stub, status, expected):
    first = _post(db_client, summary_data).json()
    ml_stub.status = status
    response = _post(db_client, summary_data)
    assert response.status_code == expected
    assert "do-not-expose" not in response.text
    saved = db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == summary_data.target.id))
    assert saved.payload == first


@pytest.mark.parametrize("exception,status", [(httpx.ReadTimeout("timeout"), 504), (httpx.ConnectError("offline"), 503)])
def test_ml_network_errors(db_client, summary_data, ml_stub, exception, status):
    ml_stub.exception = exception
    assert _post(db_client, summary_data).status_code == status


@pytest.mark.parametrize("field", ["space_id", "material_id", "sha256", "size_bytes", "length", "content", "duplicate", "oversized"])
def test_invalid_ml_response_is_not_saved(db_client, db_session, summary_data, ml_stub, field):
    def mutate(result):
        if field == "space_id":
            result["space_id"] = str(uuid.uuid4())
        elif field == "material_id":
            result["materials"][0]["material_id"] = str(uuid.uuid4())
        elif field == "sha256":
            result["materials"][0]["source"]["sha256"] = "0" * 64
        elif field == "size_bytes":
            result["materials"][0]["source"]["size_bytes"] += 1
        elif field == "length":
            result["summary"]["length"] = "short"
        elif field == "content":
            result["summary"]["sections"][0]["key_points"] = ["Другой текст."]
        elif field == "duplicate":
            result["materials"] *= 2
        else:
            result["topic"] = "x" * (summary_ml.MAX_RESPONSE_BYTES + 1)
    ml_stub.mutation = mutate
    assert _post(db_client, summary_data).status_code == 502
    assert db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == summary_data.target.id)) is None


def test_database_error_rolls_back_replacement(db_client, db_session, summary_data, ml_stub, monkeypatch):
    old = _post(db_client, summary_data).json()
    monkeypatch.setattr(db_session, "commit", lambda: (_ for _ in ()).throw(SQLAlchemyError("do-not-expose-db-details")))
    response = _post(db_client, summary_data)
    assert response.status_code == 503
    assert "do-not-expose" not in response.text
    assert db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == summary_data.target.id)).payload == old


def test_concurrent_generation_is_rejected(db_client, db_session, summary_data, ml_stub):
    lock_key = int.from_bytes(hashlib.sha256(b"space-summary:" + summary_data.target.id.bytes).digest()[:8], "big", signed=True)
    with db_session.bind.engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.scalar(select(func.pg_advisory_xact_lock(lock_key)))
            assert _post(db_client, summary_data).status_code == 409
            assert not ml_stub.calls
        finally:
            transaction.rollback()


def test_private_source_and_changed_selection_prevent_export(db_client, db_session, summary_data, ml_stub):
    data = summary_data
    public = data.space(data.other, public=True)
    borrowed = data.material(public, b"Public lecture")
    data.link(data.target, borrowed)
    assert _post(db_client, data).status_code == 200
    borrowed.is_public = False
    db_session.flush()
    assert _pdf(db_client, data).status_code == 409
    borrowed.is_public = True
    db_session.flush()
    data.material(data.target, b"New lecture")
    assert _pdf(db_client, data).status_code == 409


def test_changed_access_during_generation_does_not_replace_summary(db_client, db_session, summary_data, ml_stub):
    data = summary_data
    public = data.space(data.other, public=True)
    borrowed = data.material(public)
    data.link(data.target, borrowed)
    old = _post(db_client, data).json()
    def close_source():
        borrowed.is_public = False
        db_session.flush()
    ml_stub.callback = close_source
    assert _post(db_client, data).status_code == 409
    assert db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == data.target.id)).payload == old


def test_pdf_is_saved_summary_with_cyrillic_and_no_ml_call(db_client, summary_data, ml_stub):
    data = summary_data
    assert _post(db_client, data).status_code == 200
    ml_stub.exception = AssertionError("PDF must not call ML")
    response = _pdf(db_client, data)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == f'attachment; filename="summary_{data.target.id}.pdf"'
    assert response.headers["cache-control"] == "no-store"
    assert response.content.startswith(b"%PDF-")
    text = "\n".join(page.extract_text() for page in PdfReader(BytesIO(response.content)).pages)
    for expected in [data.target.title, "Транзакции и изоляция", "Важный тезис", "Единица работы", "Полезный вывод"]:
        assert expected in text
    assert len(ml_stub.calls) == 1
    assert len(list(data.folder.iterdir())) == 1


def test_deleting_target_cascades_summary_without_deleting_borrowed_material(db_client, db_session, summary_data, ml_stub):
    data = summary_data
    borrowed = data.material(data.space(data.other, public=True))
    data.link(data.target, borrowed)
    assert _post(db_client, data).status_code == 200
    identifier = borrowed.id
    db_session.delete(data.target)
    db_session.flush()
    assert db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == data.target.id)) is None
    assert db_session.get(Material, identifier) is not None


def test_ml_http_client_does_not_use_proxy_or_redirects(monkeypatch):
    calls = []
    monkeypatch.setattr(summary_ml.httpx, "Client", lambda **kwargs: calls.append(kwargs))
    summary_ml._ml_client()
    assert calls[0]["trust_env"] is False and calls[0]["follow_redirects"] is False


def test_cyrillic_filename_is_sent_without_paths(db_client, summary_data, ml_stub):
    summary_data.original.title = '../Лекция\\"транзакции"'
    response = _post(db_client, summary_data)
    assert response.status_code == 200, response.text
    filename = response.json()["materials"][0]["source"]["filename"]
    assert "Лекция" in filename and "/" not in filename and "\\" not in filename


def test_corrupt_saved_summary_returns_safe_error(db_client, db_session, summary_data, ml_stub):
    assert _post(db_client, summary_data).status_code == 200
    row = db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == summary_data.target.id))
    row.payload = {}
    db_session.flush()
    assert _pdf(db_client, summary_data).status_code == 503


def test_pdf_font_error_is_safe(db_client, summary_data, ml_stub, monkeypatch):
    from reportlab.pdfbase.ttfonts import TTFError

    assert _post(db_client, summary_data).status_code == 200
    def broken_renderer(*args):
        raise TTFError("private-server-path-do-not-expose")
    monkeypatch.setattr(summaries, "render_summary_pdf", broken_renderer)
    response = _pdf(db_client, summary_data)
    assert response.status_code == 503 and "private-server-path" not in response.text


def test_pdf_long_content_and_markup_are_safe(db_client, db_session, summary_data, ml_stub, tmp_path):
    from app.core.summary_pdf import render_summary_pdf

    response = _post(db_client, summary_data)
    payload = response.json()
    payload["summary"]["sections"] = [
        {"heading": f"Раздел {i}", "key_points": ["Полный текст лекции. " * 30] * 2}
        for i in range(6)
    ]
    secret = tmp_path / "never-read.txt"
    secret.write_text("FILE_CONTENT_MUST_NOT_APPEAR", encoding="utf-8")
    payload["summary"]["conclusions"] = [f'<img src="{secret.as_uri()}"/> Текст <b>без разметки</b> & проверка.']
    content = payload["summary"]
    blocks = [
        "\n".join([f"## {section['heading']}", *(f"- {point}" for point in section["key_points"])])
        for section in content["sections"]
    ]
    blocks.append("\n".join([
        "## Ключевые определения", *(f"- {item['term']} — {item['definition']}" for item in content["key_definitions"]),
    ]))
    blocks.append("\n".join(["## Выводы", *(f"- {value}" for value in content["conclusions"])]))
    content["content"] = "\n\n".join(blocks)
    content["word_count"] = len(content["content"].split())
    content["max_words"] = 2000
    result = SpaceSummaryRead.model_validate(payload)
    pdf = PdfReader(BytesIO(render_summary_pdf("Длинный конспект", result)))
    assert len(pdf.pages) >= 3
    text = "\n".join(page.extract_text() for page in pdf.pages)
    assert "Раздел 5" in text and "без разметки" in text
    assert "<img" in text and "FILE_CONTENT_MUST_NOT_APPEAR" not in text
