import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.api import materials
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, Subject
from tests.conftest import auth_header, make_token


@pytest.fixture
def make_space(db_session):
    def create(owner_id, *, is_public=False):
        subject = Subject(name=f"test-material-list-{uuid.uuid4()}")
        db_session.add(subject)
        db_session.flush()
        space = Space(user_id=owner_id, subject_id=subject.id, title="Материалы", is_public=is_public)
        db_session.add(space)
        db_session.flush()
        return space

    return create


@pytest.fixture
def make_material(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)

    def create(space, *, created_at=None):
        material = Material(
            is_public=space.is_public, space_id=space.id,
            subject_id=space.subject_id,
            user_id=space.user_id,
            title=f"Лекция {uuid.uuid4()}",
            file_type="txt",
        )
        if created_at is not None:
            material.created_at = created_at
        db_session.add(material)
        db_session.flush()
        material.file_url = f"/materials/{material.id}/file"
        db_session.flush()
        (tmp_path / f"{material.id}.txt").write_bytes(b"Material contents")
        return material

    return create


def _list_materials(client, user_id, **kwargs):
    response = client.get("/materials", headers=auth_header(make_token(user_id)), **kwargs)
    assert response.status_code == 200
    assert isinstance(response.json(), list)
    return response.json()


@pytest.mark.parametrize("token", [None, "invalid-token", make_token(expires_in=-60)])
def test_list_requires_auth(client, token):
    headers = auth_header(token) if token is not None else {}
    response = client.get("/materials", headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_list_is_documented(client):
    routes = [
        route for route in materials.router.routes
        if route.path == "/materials" and "GET" in route.methods
    ]
    assert len(routes) == 1
    operation = client.get("/openapi.json").json()["paths"]["/materials"]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert "requestBody" not in operation
    schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert schema["type"] == "array"
    assert schema["items"]["$ref"].endswith("/MaterialRead")


def test_list_returns_own_and_public_materials(db_client, make_space, make_material):
    user_id, other_id = uuid.uuid4(), uuid.uuid4()
    own_private = make_material(make_space(user_id))
    own_public = make_material(make_space(user_id, is_public=True))
    foreign_public = make_material(make_space(other_id, is_public=True))
    foreign_private = make_material(make_space(other_id))
    rows = _list_materials(db_client, user_id)
    ids = {row["id"] for row in rows}
    expected = {str(material.id) for material in (own_private, own_public, foreign_public)}
    assert expected <= ids
    assert str(foreign_private.id) not in ids

    for row in rows:
        if row["id"] in expected:
            assert set(row) == {"id", "space_id", "subject_id", "user_id", "title", "is_public", "file_url", "file_type", "created_at", "authors", "description", "page_count", "file_size_bytes"}
            download = db_client.get(row["file_url"], headers=auth_header(make_token(user_id)))
            assert download.status_code == 200
            assert download.content == b"Material contents"


def test_list_uses_current_material_visibility(db_client, db_session, make_space, make_material):
    owner_id, reader_id = uuid.uuid4(), uuid.uuid4()
    source = make_space(owner_id, is_public=True)
    material = make_material(source)
    material_id = str(material.id)
    assert material_id in {row["id"] for row in _list_materials(db_client, reader_id)}
    material.is_public = False
    db_session.flush()
    assert material_id not in {row["id"] for row in _list_materials(db_client, reader_id)}
    assert material_id in {row["id"] for row in _list_materials(db_client, owner_id)}
    material.is_public = True
    db_session.flush()
    assert material_id in {row["id"] for row in _list_materials(db_client, reader_id)}


def test_uploader_ownership_matches_download_rules(db_client, db_session, make_space, make_material):
    user_id, other_id = uuid.uuid4(), uuid.uuid4()
    own = make_material(make_space(user_id))
    foreign = make_material(make_space(other_id))
    own.user_id = other_id
    foreign.user_id = user_id
    db_session.flush()
    ids = {row["id"] for row in _list_materials(db_client, user_id)}
    assert str(own.id) not in ids
    assert str(foreign.id) in ids


def test_added_material_is_listed_once_and_keeps_source_access_rules(
    db_client, db_session, make_space, make_material
):
    owner_id, reader_id = uuid.uuid4(), uuid.uuid4()
    source = make_space(owner_id, is_public=True)
    material = make_material(source)
    for target in (make_space(reader_id), make_space(reader_id, is_public=True)):
        db_session.add(SpaceMaterial(space_id=target.id, material_id=material.id))
    db_session.flush()
    ids = [row["id"] for row in _list_materials(db_client, reader_id)]
    assert ids.count(str(material.id)) == 1

    material.is_public = False
    db_session.flush()
    assert str(material.id) not in {row["id"] for row in _list_materials(db_client, reader_id)}
    response = db_client.get(material.file_url, headers=auth_header(make_token(reader_id)))
    assert response.status_code == 404


def test_list_orders_newest_first_with_stable_ties(db_client, make_space, make_material):
    user_id = uuid.uuid4()
    space = make_space(user_id)
    older = make_material(space, created_at=datetime(2020, 1, 1, tzinfo=timezone.utc))
    recent_date = datetime(2020, 1, 2, tzinfo=timezone.utc)
    recent = [make_material(space, created_at=recent_date), make_material(space, created_at=recent_date)]
    expected = sorted(str(material.id) for material in recent) + [str(older.id)]
    rows = _list_materials(db_client, user_id)
    assert [row["id"] for row in rows if row["id"] in expected] == expected


def test_legacy_material_metadata_is_returned(db_client, db_session, make_space, make_material):
    user_id = uuid.uuid4()
    material = make_material(make_space(user_id))
    material.file_url = material.file_type = None
    db_session.flush()
    row = next(row for row in _list_materials(db_client, user_id) if row["id"] == str(material.id))
    assert row["file_url"] is None
    assert row["file_type"] is None


def test_query_cannot_override_current_user(db_client, make_space, make_material):
    user_id, other_id = uuid.uuid4(), uuid.uuid4()
    foreign = make_material(make_space(other_id))
    rows = _list_materials(db_client, user_id, params={"user_id": str(other_id)})
    assert str(foreign.id) not in {row["id"] for row in rows}


@pytest.mark.parametrize("operation,with_filter", [("scalars", False), ("scalars", True), ("get", True)])
def test_database_failure_returns_service_unavailable(
    db_client, db_session, make_space, monkeypatch, operation, with_filter
):
    user_id = uuid.uuid4()
    space = make_space(user_id)
    params = {"space_id": str(space.id)} if with_filter else {}

    def fail_query(*args, **kwargs):
        raise SQLAlchemyError("Simulated failure with internal database details")

    monkeypatch.setattr(db_session, operation, fail_query)
    response = db_client.get("/materials", params=params, headers=auth_header(make_token(user_id)))
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось получить материалы"}
