import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from app.core import material_deletion
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, SpaceSummary, Subject, Summary
from app.models import Test as Quiz
from app.models import TestAttempt as Attempt
from app.models import TestMaterial as Source
from app.schemas.space_summary import SpaceSummaryRead
from app.schemas.test_contract import TestDocumentV2
from tests.conftest import auth_header, make_token


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    folder = tmp_path / "uploads"
    folder.mkdir()
    monkeypatch.setattr(settings, "UPLOAD_DIR", folder)
    owner, reader = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"delete-material-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def space(user, public=False):
        row = Space(user_id=user, subject_id=subject.id, title="Deletion test", is_public=public)
        db_session.add(row)
        db_session.flush()
        return row

    original, target = space(owner, True), space(reader, True)
    identifier = uuid.uuid4()
    row = Material(
        is_public=original.is_public, id=identifier, space_id=original.id, subject_id=subject.id, user_id=owner,
        title="Original", file_type="txt", file_url=f"/materials/{identifier}/file",
    )
    db_session.add(row)
    db_session.flush()
    content = b"Original material for deletion."
    path = folder / f"{identifier}.txt"
    path.write_bytes(content)
    # Commit the savepoint only; conftest rolls the outer transaction back.
    db_session.commit()
    return SimpleNamespace(
        owner=owner, reader=reader, material=row, id=identifier, source_id=original.id,
        target_id=target.id, folder=folder, path=path, content=content, space=space,
    )


def remove(client, data, user=None):
    return client.delete(f"/materials/{data.id}", headers=auth_header(make_token(user or data.owner)))


def assert_original(db_session, data):
    db_session.expire_all()
    assert db_session.get(Material, data.id) is not None
    assert data.path.read_bytes() == data.content
    assert list(data.folder.iterdir()) == [data.path]


def quiz_payload(identifier, material_id):
    return TestDocumentV2.model_validate({
        "schema_version": "2.0", "id": str(identifier),
        "metadata": {
            "material_id": str(material_id), "material_ids": [str(material_id)],
            "title": "Saved test", "language": "ru", "created_at": datetime.now(timezone.utc),
            "generation": {"kind": "test_generation", "provider": "stub", "model": "offline",
                           "pipeline_version": "1", "prompt_version": "1", "parameters": {}},
        },
        "questions": [{
            "id": "q1", "type": "single", "prompt": "Question", "explanation": "Explanation",
            "options": [{"id": "a", "text": "First"}, {"id": "b", "text": "Second"}],
            "correct_answer_ids": ["a"],
            "source": {"section": {"id": "s1", "title": "Section", "material_id": str(material_id),
                                   "url": "https://studyhub.example/source"}, "quote": "Original quote"},
        }],
    }).model_dump(mode="json")


def test_delete_requires_authentication(client):
    assert client.delete(f"/materials/{uuid.uuid4()}").status_code == 401


def test_delete_rejects_invalid_uuid(client):
    response = client.delete("/materials/not-a-uuid", headers=auth_header(make_token()))
    assert response.status_code == 422


@pytest.mark.parametrize("extension", ["txt", "pdf", "docx"])
@pytest.mark.parametrize("public", [False, True])
def test_delete_removes_original_and_file(db_client, db_session, data, extension, public):
    db_session.get(Space, data.source_id).is_public = public
    data.path.unlink()
    data.material.file_type = extension
    data.path = data.folder / f"{data.id}.{extension}"
    data.path.write_bytes(data.content)
    db_session.commit()
    response = remove(db_client, data)
    assert response.status_code == 204
    assert response.content == b""
    assert db_session.get(Material, data.id) is None
    assert not list(data.folder.iterdir())
    assert db_session.get(Space, data.source_id) is not None
    assert db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.owner))).status_code == 404
    assert remove(db_client, data).status_code == 404


@pytest.mark.parametrize("public", [False, True])
def test_reader_or_subscriber_cannot_delete_original(db_client, db_session, data, public):
    db_session.get(Space, data.source_id).is_public = public
    db_session.add_all([
        SpaceMaterial(space_id=data.target_id, material_id=data.id),
        SpaceSubscription(user_id=data.reader, space_id=data.source_id),
    ])
    db_session.commit()
    response = remove(db_client, data, data.reader)
    missing = db_client.delete(f"/materials/{uuid.uuid4()}", headers=auth_header(make_token(data.reader)))
    assert response.status_code == missing.status_code == 404
    assert response.json() == missing.json()
    assert_original(db_session, data)
    assert db_session.scalar(select(func.count()).select_from(SpaceMaterial).where(SpaceMaterial.material_id == data.id)) == 1


def test_author_id_cannot_be_spoofed(db_client, db_session, data):
    response = db_client.request(
        "DELETE", f"/materials/{data.id}?user_id={data.owner}",
        headers=auth_header(make_token(data.reader)), json={"user_id": str(data.owner)},
    )
    assert response.status_code == 404
    assert_original(db_session, data)


def test_author_must_also_own_source_space(db_client, db_session, data):
    data.material.user_id = data.reader
    db_session.commit()
    assert remove(db_client, data, data.reader).status_code == 404
    assert remove(db_client, data, data.owner).status_code == 404
    assert_original(db_session, data)


def test_delete_preserves_saved_original_and_legacy_summary(db_client, db_session, data):
    another = data.space(uuid.uuid4())
    target_ids = [data.target_id, another.id]
    db_session.add_all([SpaceMaterial(space_id=target, material_id=data.id) for target in target_ids])
    summary = Summary(material_id=data.id, content="Old summary", length="short")
    unrelated = Material(space_id=data.source_id, subject_id=data.material.subject_id,
                         user_id=data.owner, title="Keep", file_type="txt")
    db_session.add_all([summary, unrelated])
    db_session.flush()
    summary_id, keep_id = summary.id, unrelated.id
    keep_path = data.folder / f"{keep_id}.txt"
    keep_path.write_bytes(b"Keep this file")
    db_session.commit()
    assert remove(db_client, data).status_code == 204
    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(SpaceMaterial).where(SpaceMaterial.material_id == data.id)) == 2
    assert db_session.get(Summary, summary_id) is not None
    retained = db_session.get(Material, data.id)
    assert retained.space_id is None
    assert retained.user_id == data.owner
    assert retained.is_public is False
    assert data.path.read_bytes() == data.content
    assert db_session.get(Material, keep_id) is not None
    assert keep_path.read_bytes() == b"Keep this file"
    for target in target_ids:
        assert db_session.get(Space, target) is not None


def test_tests_copies_and_attempts_survive_but_lose_read_access(db_client, db_session, data):
    identifier = uuid.uuid4()
    payload = quiz_payload(identifier, data.id)
    original = Quiz(id=identifier, space_id=data.source_id, material_id=data.id, title="Saved", payload=payload)
    db_session.add(original)
    db_session.flush()
    copied_id = uuid.uuid4()
    copied_payload = quiz_payload(copied_id, data.id)
    copied = Quiz(id=copied_id, space_id=data.target_id, material_id=data.id,
                  source_test_id=identifier, title="Copy", payload=copied_payload)
    db_session.add(copied)
    db_session.flush()
    db_session.add_all([Source(test_id=identifier, material_id=data.id), Source(test_id=copied_id, material_id=data.id)])
    attempt = Attempt(test_id=copied_id, user_id=data.reader, score=100, answers=[], result={})
    db_session.add(attempt)
    db_session.flush()
    attempt_id = attempt.id
    db_session.commit()
    assert db_client.get(f"/api/v1/tests/{copied_id}", headers=auth_header(make_token(data.reader))).status_code == 200
    assert remove(db_client, data).status_code == 204
    db_session.expire_all()
    assert db_session.get(Quiz, identifier).payload == payload
    assert db_session.get(Quiz, copied_id).payload == copied_payload
    assert db_session.get(Quiz, copied_id).material_id is None
    assert db_session.get(Quiz, copied_id).source_test_id == identifier
    assert db_session.get(Attempt, attempt_id) is not None
    assert list(db_session.scalars(select(Source.material_id).where(Source.test_id.in_([identifier, copied_id])))) == [None, None]
    assert db_client.get(f"/api/v1/tests/{copied_id}", headers=auth_header(make_token(data.reader))).status_code == 404


def test_saved_space_summary_remains_readable_for_saved_material(db_client, db_session, data):
    db_session.add(SpaceMaterial(space_id=data.target_id, material_id=data.id))
    identifier = uuid.uuid4()
    content = "## Тема\n- Тезис.\n\n## Выводы\n- Вывод."
    payload = SpaceSummaryRead.model_validate({
        "schema_version": "1.0", "id": identifier, "space_id": data.target_id,
        "created_at": datetime.now(timezone.utc), "topic": "Тема",
        "materials": [{"material_id": data.id, "source": {
            "filename": "original.txt", "format": "txt", "sha256": "a" * 64,
            "size_bytes": len(data.content), "text_characters": len(data.content),
        }}],
        "summary": {"content": content, "length": "short", "language": "ru", "max_words": 100,
                    "word_count": len(content.split()), "sections": [{"heading": "Тема", "key_points": ["Тезис."]}],
                    "key_definitions": [], "conclusions": ["Вывод."]},
        "generation": {"kind": "space_summary", "provider": "stub", "model": "offline",
                       "pipeline_version": "1", "prompt_version": "1"},
    }).model_dump(mode="json")
    db_session.add(SpaceSummary(id=identifier, space_id=data.target_id, payload=payload))
    db_session.commit()
    headers = auth_header(make_token(data.reader))
    assert db_client.get(f"/spaces/{data.target_id}", headers=headers).json()["space_summary"] is not None
    assert remove(db_client, data).status_code == 204
    details = db_client.get(f"/spaces/{data.target_id}", headers=headers)
    assert details.status_code == 200
    assert details.json()["space_summary"] is not None
    assert details.json()["materials"]["total"] == 1
    assert db_client.get(f"/api/v1/spaces/{data.target_id}/summary/export-pdf", headers=headers).status_code == 200


def test_missing_file_does_not_block_metadata_cleanup(db_client, db_session, data):
    data.path.unlink()
    assert remove(db_client, data).status_code == 204
    assert db_session.get(Material, data.id) is None


@pytest.mark.parametrize("file_type,file_url", [
    ("txt", "https://external.example/document.txt"),
    ("../../outside", "/materials/other/file"),
    (None, None),
])
def test_legacy_or_forged_file_locations_are_never_followed(db_client, db_session, data, file_type, file_url):
    data.material.file_type, data.material.file_url = file_type, file_url
    db_session.commit()
    assert remove(db_client, data).status_code == 204
    assert db_session.get(Material, data.id) is None
    assert data.path.read_bytes() == data.content


@pytest.mark.parametrize("operation", ["commit", "flush"])
@pytest.mark.parametrize("saved", [False, True])
def test_database_failure_restores_file_and_links(db_client, db_session, data, monkeypatch, operation, saved):
    if saved:
        db_session.add(SpaceMaterial(space_id=data.target_id, material_id=data.id))
    db_session.commit()
    original = getattr(db_session, operation)

    def fail(*args, **kwargs):
        if operation == "commit" or db_session.deleted or db_session.dirty:
            raise SQLAlchemyError("private-database-details")
        return original(*args, **kwargs)

    with monkeypatch.context() as context:
        context.setattr(db_session, operation, fail)
        response = remove(db_client, data)
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    assert str(data.folder) not in response.text
    assert_original(db_session, data)
    assert db_session.get(Material, data.id).space_id == data.source_id
    assert db_session.get(Material, data.id).is_public is True
    assert db_session.scalar(select(func.count()).select_from(SpaceMaterial).where(SpaceMaterial.material_id == data.id)) == int(saved)


def test_unlink_failure_rolls_database_back(db_client, db_session, data, monkeypatch):
    original = Path.unlink

    def fail(path, *args, **kwargs):
        if path == data.path:
            raise PermissionError("private-storage-path")
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", fail)
    response = remove(db_client, data)
    assert response.status_code == 503
    assert "private-storage-path" not in response.text
    assert_original(db_session, data)


def test_backup_failure_preserves_original(db_client, db_session, data, monkeypatch):
    def fail(*args, **kwargs):
        raise OSError("private-storage-details")

    monkeypatch.setattr(material_deletion, "copyfileobj", fail)
    response = remove(db_client, data)
    assert response.status_code == 503
    assert "private-storage-details" not in response.text
    assert_original(db_session, data)


def test_delete_does_not_follow_symlink(db_client, db_session, data, tmp_path):
    outside = tmp_path / "outside.txt"
    outside.write_bytes(b"Do not delete")
    data.path.unlink()
    try:
        data.path.symlink_to(outside)
    except OSError:
        pytest.skip("Создание symlink недоступно для текущего пользователя ОС")
    response = remove(db_client, data)
    assert response.status_code == 503
    assert outside.read_bytes() == b"Do not delete"
    assert data.path.is_symlink()
    assert db_session.get(Material, data.id) is not None


def test_delete_is_documented_in_openapi(client):
    operation = client.get("/openapi.json").json()["paths"]["/materials/{material_id}"]["delete"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert set(operation["responses"]) >= {"204", "401", "404", "422", "503"}
    assert "content" not in operation["responses"]["204"]
