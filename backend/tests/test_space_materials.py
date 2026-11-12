import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, Subject
from app.models.space_material import SPACE_MATERIAL_UNIQUE
from tests.conftest import auth_header, make_token


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    directory = tmp_path / "uploads"
    monkeypatch.setattr(settings, "UPLOAD_DIR", directory)
    return directory


@pytest.fixture
def reader_id():
    return uuid.uuid4()


def _make_space(db_session, user_id, *, is_public=False):
    subject = Subject(name=f"test-reuse-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    space = Space(user_id=user_id, subject_id=subject.id, title="Материалы", is_public=is_public)
    db_session.add(space)
    db_session.flush()
    return space


@pytest.fixture
def target_space(db_session, reader_id):
    return _make_space(db_session, reader_id)


@pytest.fixture
def source_space(db_session):
    return _make_space(db_session, uuid.uuid4(), is_public=True)


@pytest.fixture
def material(db_session, source_space, upload_dir):
    material = Material(
        space_id=source_space.id,
        subject_id=source_space.subject_id,
        user_id=source_space.user_id,
        title="Исходная лекция",
        file_type="txt",
    )
    db_session.add(material)
    db_session.flush()
    material.file_url = f"/materials/{material.id}/file"
    db_session.flush()
    upload_dir.mkdir()
    (upload_dir / f"{material.id}.txt").write_bytes(b"Original lecture")
    return material


def _add(client, space_id, material_id, user_id):
    return client.post(f"/spaces/{space_id}/materials/{material_id}", headers=auth_header(make_token(user_id)))


def _link_count(db_session, space_id, material_id):
    return db_session.scalar(
        select(func.count()).select_from(SpaceMaterial).where(
            SpaceMaterial.space_id == space_id, SpaceMaterial.material_id == material_id
        )
    )


def test_add_existing_material_requires_auth(client):
    path = f"/spaces/{uuid.uuid4()}/materials/{uuid.uuid4()}"
    assert client.post(path).status_code == 401
    assert client.post(path, headers=auth_header("invalid-token")).status_code == 401


def test_add_existing_material_is_documented_without_request_body(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"]["/spaces/{space_id}/materials/{material_id}"]["post"]
    assert "requestBody" not in operation
    assert operation["security"] == [{"HTTPBearer": []}]
    response = operation["responses"]["201"]["content"]["application/json"]["schema"]
    assert response["$ref"].endswith("/SpaceMaterialRead")
    assert set(schema["components"]["schemas"]["SpaceMaterialRead"]["properties"]) == {
        "id", "space_id", "material_id", "created_at"
    }


def test_add_saves_link_without_changing_original(
    db_client, db_session, target_space, source_space, material, reader_id, upload_dir
):
    original = {column.name: getattr(material, column.name) for column in Material.__table__.columns}
    material_id = material.id
    count_before = db_session.scalar(select(func.count()).select_from(Material))
    files_before = {path.name: path.read_bytes() for path in upload_dir.iterdir()}
    # Разные предметы не мешают добавлению.
    assert target_space.subject_id != source_space.subject_id
    resp = _add(db_client, target_space.id, material_id, reader_id)
    assert resp.status_code == 201
    data = resp.json()
    assert set(data) == {"id", "space_id", "material_id", "created_at"}
    assert data["space_id"] == str(target_space.id)
    assert data["material_id"] == str(material_id)
    assert data["created_at"]
    link = db_session.get(SpaceMaterial, uuid.UUID(data["id"]))
    assert link.space_id == target_space.id
    assert link.material_id == material_id
    db_session.expire_all()
    saved = db_session.get(Material, material_id)
    assert {column.name: getattr(saved, column.name) for column in Material.__table__.columns} == original
    assert db_session.scalar(select(func.count()).select_from(Material)) == count_before
    assert {path.name: path.read_bytes() for path in upload_dir.iterdir()} == files_before


@pytest.mark.parametrize("is_public", [False, True])
def test_foreign_target_and_unknown_target_are_not_found(
    db_client, db_session, target_space, material, reader_id, is_public
):
    target_space.user_id = uuid.uuid4()
    target_space.is_public = is_public
    db_session.flush()
    foreign = _add(db_client, target_space.id, material.id, reader_id)
    missing = _add(db_client, uuid.uuid4(), material.id, reader_id)
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json() == missing.json() == {"detail": "Пространство не найдено"}
    assert _link_count(db_session, target_space.id, material.id) == 0


def test_private_foreign_material_and_unknown_material_are_not_found(
    db_client, db_session, target_space, source_space, material, reader_id
):
    source_space.is_public = False
    db_session.flush()
    private = _add(db_client, target_space.id, material.id, reader_id)
    missing = _add(db_client, target_space.id, uuid.uuid4(), reader_id)
    assert private.status_code == missing.status_code == 404
    assert private.json() == missing.json() == {"detail": "Материал не найден"}
    assert _link_count(db_session, target_space.id, material.id) == 0


def test_own_private_material_can_be_added_to_another_space(
    db_client, db_session, target_space, source_space, material, reader_id
):
    source_space.user_id = material.user_id = reader_id
    source_space.is_public = False
    db_session.flush()
    assert _add(db_client, target_space.id, material.id, reader_id).status_code == 201


def test_original_is_already_in_its_source_space(db_client, db_session, source_space, material):
    resp = _add(db_client, source_space.id, material.id, source_space.user_id)
    assert resp.status_code == 409
    assert _link_count(db_session, source_space.id, material.id) == 0


def test_repeated_addition_returns_conflict_and_keeps_one_link(
    db_client, db_session, target_space, material, reader_id
):
    space_id, material_id = target_space.id, material.id
    first = _add(db_client, space_id, material_id, reader_id)
    assert first.status_code == 201
    # Второй INSERT проверяет настоящий UNIQUE PostgreSQL и обработку IntegrityError.
    second = _add(db_client, space_id, material_id, reader_id)
    assert second.status_code == 409
    assert second.json() == {"detail": "Материал уже есть в пространстве"}
    assert _link_count(db_session, space_id, material_id) == 1
    assert str(db_session.scalar(select(SpaceMaterial.id).where(
        SpaceMaterial.space_id == space_id, SpaceMaterial.material_id == material_id
    ))) == first.json()["id"]


def test_material_can_be_added_to_spaces_of_different_users(
    db_client, db_session, target_space, material, reader_id
):
    other_id = uuid.uuid4()
    other_space = _make_space(db_session, other_id)
    assert _add(db_client, target_space.id, material.id, reader_id).status_code == 201
    assert _add(db_client, other_space.id, material.id, other_id).status_code == 201
    assert _link_count(db_session, target_space.id, material.id) == 1
    assert _link_count(db_session, other_space.id, material.id) == 1


def test_deleting_target_only_removes_link(
    db_client, db_session, target_space, material, reader_id, upload_dir
):
    space_id, material_id = target_space.id, material.id
    response = _add(db_client, space_id, material_id, reader_id)
    assert response.status_code == 201
    assert db_client.delete(f"/spaces/{space_id}", headers=auth_header(make_token(reader_id))).status_code == 204
    db_session.expire_all()
    assert _link_count(db_session, space_id, material_id) == 0
    assert db_session.get(Material, material_id) is not None
    assert (upload_dir / f"{material_id}.txt").read_bytes() == b"Original lecture"


def test_deleting_original_removes_links_but_keeps_target(
    db_client, db_session, target_space, material, reader_id
):
    space_id, material_id = target_space.id, material.id
    assert _add(db_client, space_id, material_id, reader_id).status_code == 201
    db_session.delete(material)
    db_session.flush()
    assert _link_count(db_session, space_id, material_id) == 0
    assert db_session.get(Space, space_id) is not None


def test_link_does_not_grant_access_after_source_becomes_private(
    db_client, db_session, target_space, source_space, material, reader_id
):
    material_id, space_id = material.id, target_space.id
    file_url = material.file_url
    headers = auth_header(make_token(reader_id))
    assert _add(db_client, space_id, material_id, reader_id).status_code == 201
    assert db_client.get(file_url, headers=headers).status_code == 200
    source_space.is_public = False
    target_space.is_public = True
    db_session.flush()
    assert db_client.get(file_url, headers=headers).status_code == 404
    assert _add(db_client, space_id, material_id, reader_id).status_code == 404
    assert _link_count(db_session, space_id, material_id) == 1


@pytest.mark.parametrize("code_attribute", ["pgcode", "sqlstate"])
@pytest.mark.parametrize(
    "error_code,constraint,expected",
    [
        ("23505", SPACE_MATERIAL_UNIQUE, 409),
        ("23505", "some_other_unique", 503),
        ("23503", SPACE_MATERIAL_UNIQUE, 503),
        (None, None, 503),
    ],
)
def test_only_link_unique_violation_is_a_conflict(
    db_client, db_session, target_space, material, reader_id, monkeypatch,
    code_attribute, error_code, constraint, expected
):
    space_id, material_id = target_space.id, material.id
    error = Exception("Simulated database failure with internal details")
    setattr(error, code_attribute, error_code)
    error.diag = SimpleNamespace(constraint_name=constraint)

    def fail_commit():
        raise IntegrityError("INSERT", {}, error)

    with monkeypatch.context() as patch:
        patch.setattr(db_session, "commit", fail_commit)
        response = _add(db_client, space_id, material_id, reader_id)
    assert response.status_code == expected
    detail = "Материал уже есть в пространстве" if expected == 409 else "Не удалось добавить материал в пространство"
    assert response.json() == {"detail": detail}
    assert _link_count(db_session, space_id, material_id) == 0


def test_database_error_rolls_back_link(db_client, db_session, target_space, material, reader_id, monkeypatch):
    space_id, material_id = target_space.id, material.id

    def fail_commit():
        raise SQLAlchemyError("Simulated database failure with internal details")

    monkeypatch.setattr(db_session, "commit", fail_commit)
    response = _add(db_client, space_id, material_id, reader_id)
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось добавить материал в пространство"}
    assert _link_count(db_session, space_id, material_id) == 0
