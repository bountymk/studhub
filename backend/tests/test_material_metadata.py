import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from app.schemas.material import MaterialRead
from tests.conftest import auth_header, make_token


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    owner, reader = uuid.uuid4(), uuid.uuid4()
    first, second = [Subject(name=f"metadata-{uuid.uuid4()}") for _ in range(2)]
    db_session.add_all([first, second])
    db_session.flush()
    source = Space(user_id=owner, subject_id=first.id, title="Source", is_public=True)
    target = Space(user_id=reader, subject_id=first.id, title="Target", is_public=False)
    db_session.add_all([source, target])
    db_session.flush()
    identifier = uuid.uuid4()
    row = Material(
        is_public=source.is_public, id=identifier, user_id=owner, space_id=source.id, subject_id=first.id,
        title=f"Original-{identifier}", file_type="txt", file_url=f"/materials/{identifier}/file",
        authors="Original author", description="Description", file_size_bytes=13,
    )
    db_session.add(row)
    db_session.flush()
    link = SpaceMaterial(space_id=target.id, material_id=identifier)
    db_session.add(link)
    db_session.flush()
    path = tmp_path / f"{identifier}.txt"
    path.write_bytes(b"Original data")
    db_session.commit()  # conftest rolls the surrounding transaction back.
    return SimpleNamespace(
        id=identifier, owner=owner, reader=reader, row=row, source_id=source.id,
        target_id=target.id, subject_id=first.id, new_subject_id=second.id,
        path=path, link_id=link.id, folder=tmp_path,
    )


def update(client, data, payload, user=None):
    return client.patch(
        f"/api/v1/materials/{data.id}", json=payload,
        headers=auth_header(make_token(user or data.owner)),
    )


def snapshot(data):
    return MaterialRead.model_validate(data.row).model_dump(mode="json")


def assert_unchanged(db_session, data, before):
    db_session.expire_all()
    assert snapshot(data) == before
    assert data.path.read_bytes() == b"Original data"
    assert list(data.folder.iterdir()) == [data.path]
    assert db_session.get(SpaceMaterial, data.link_id) is not None


@pytest.mark.parametrize("fields", ["title", "subject", "both"])
@pytest.mark.parametrize("public", [False, True])
def test_owner_updates_selected_metadata_only(db_client, db_session, data, fields, public):
    db_session.get(Space, data.source_id).is_public = public
    db_session.commit()
    before = snapshot(data)
    count = db_session.scalar(select(func.count()).select_from(Material))
    payload, expected = {}, dict(before)
    if fields in {"title", "both"}:
        payload["title"], expected["title"] = "  New name  ", "New name"
    if fields in {"subject", "both"}:
        payload["subject_id"] = expected["subject_id"] = str(data.new_subject_id)
    response = update(db_client, data, payload)
    assert response.status_code == 200
    assert response.json() == expected
    db_session.expire_all()
    assert snapshot(data) == expected
    assert db_session.get(Space, data.source_id).subject_id == data.subject_id
    assert db_session.get(Space, data.target_id).subject_id == data.subject_id
    assert db_session.get(SpaceMaterial, data.link_id).material_id == data.id
    assert db_session.scalar(select(func.count()).select_from(Material)) == count
    assert data.path.read_bytes() == b"Original data"
    assert list(data.folder.iterdir()) == [data.path]
    download = db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.owner)))
    assert download.status_code == 200
    assert download.content == b"Original data"


@pytest.mark.parametrize("token", [None, "invalid", "expired"])
def test_update_requires_valid_token(client, token):
    headers = {} if token is None else auth_header(make_token(expires_in=-60) if token == "expired" else token)
    response = client.patch(f"/api/v1/materials/{uuid.uuid4()}", json={"title": "Name"}, headers=headers)
    assert response.status_code == 401


@pytest.mark.parametrize("public", [False, True])
def test_foreign_author_is_forbidden_even_with_subscription_and_link(db_client, db_session, data, public):
    db_session.get(Space, data.source_id).is_public = public
    db_session.add(SpaceSubscription(user_id=data.reader, space_id=data.source_id))
    db_session.commit()
    before = snapshot(data)
    response = update(db_client, data, {"title": "Unauthorized", "subject_id": str(data.new_subject_id)}, data.reader)
    assert response.status_code == 403
    assert_unchanged(db_session, data, before)


def test_missing_material_returns_404(db_client, data):
    response = db_client.patch(f"/api/v1/materials/{uuid.uuid4()}", json={"title": "Name"},
                               headers=auth_header(make_token(data.owner)))
    assert response.status_code == 404


def test_invalid_material_uuid_returns_422(client):
    response = client.patch("/api/v1/materials/not-a-uuid", json={"title": "Name"}, headers=auth_header(make_token()))
    assert response.status_code == 422


@pytest.mark.parametrize("payload", [
    {}, None, [], {"title": ""}, {"title": " \t\n "}, {"title": "x" * 201},
    {"title": None}, {"title": 123}, {"title": True}, {"title": ["Name"]},
    {"title": "Two\nlines"}, {"title": "Bad\x00name"},
    {"subject_id": None}, {"subject_id": "invalid"}, {"subject_id": 123},
    {"title": "Name", "user_id": str(uuid.uuid4())},
    {"space_id": None}, {"space_id": "invalid"},
    {"title": "Name", "file_url": "../../other-file"},
    {"title": "Name", "file_type": "pdf"},
    {"authors": None}, {"authors": "A" * 501}, {"authors": "A\x00B"},
    {"is_public": None}, {"is_public": "true"}, {"is_public": 1},
    {"title": "Name", "topics": ["Topic"]},
])
def test_invalid_or_forbidden_fields_do_not_change_original(db_client, db_session, data, payload):
    before = snapshot(data)
    assert update(db_client, data, payload).status_code == 422
    assert_unchanged(db_session, data, before)


@pytest.mark.parametrize("length", [1, 200])
def test_title_length_boundaries(db_client, data, length):
    response = update(db_client, data, {"title": "x" * length})
    assert response.status_code == 200
    assert response.json()["title"] == "x" * length


def test_missing_subject_does_not_apply_partial_title_change(db_client, db_session, data):
    before = snapshot(data)
    response = update(db_client, data, {"title": "Do not save", "subject_id": str(uuid.uuid4())})
    assert response.status_code == 422
    assert_unchanged(db_session, data, before)


def test_changes_are_visible_in_catalog_and_all_links(db_client, db_session, data):
    old_title = data.row.title
    title = f"Updated-{uuid.uuid4()}"
    headers = auth_header(make_token(data.reader))
    assert update(db_client, data, {"title": title, "subject_id": str(data.new_subject_id)}).status_code == 200
    catalog = db_client.get("/api/v1/materials", params={"subject_id": str(data.new_subject_id), "search": title}, headers=headers)
    assert catalog.status_code == 200
    assert catalog.json()["total"] == 1
    assert catalog.json()["items"][0]["id"] == str(data.id)
    old = db_client.get("/api/v1/materials", params={"subject_id": str(data.subject_id), "search": old_title}, headers=headers)
    assert old.json()["items"] == []
    linked = db_client.get("/materials", params={"space_id": str(data.target_id)}, headers=headers)
    item = next(row for row in linked.json() if row["id"] == str(data.id))
    assert item["title"] == title
    assert item["subject_id"] == str(data.new_subject_id)
    assert item["space_id"] == str(data.source_id)
    details = db_client.get(f"/spaces/{data.target_id}", headers=headers)
    assert details.json()["materials"]["items"][0]["title"] == title


def test_metadata_update_does_not_access_file_storage(db_client, data, monkeypatch):
    original = Path.open

    def guarded(path, *args, **kwargs):
        if path == data.path:
            raise AssertionError("Metadata update must not open the file")
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", guarded)
    assert update(db_client, data, {"title": "Metadata only"}).status_code == 200


@pytest.mark.parametrize("operation", ["execute", "commit"])
def test_database_failure_rolls_changes_back(db_client, db_session, data, monkeypatch, operation):
    before = snapshot(data)

    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    with monkeypatch.context() as context:
        context.setattr(db_session, operation, fail)
        response = update(db_client, data, {"title": "Do not save", "subject_id": str(data.new_subject_id)})
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    assert str(data.folder) not in response.text
    assert_unchanged(db_session, data, before)


def test_material_and_source_space_ownership_must_match(db_client, db_session, data):
    data.row.user_id = data.reader
    db_session.commit()
    before = snapshot(data)
    for user in (data.reader, data.owner):
        assert update(db_client, data, {"title": "Unauthorized"}, user).status_code == 403
    assert_unchanged(db_session, data, before)


def test_sql_like_title_is_stored_as_data(db_client, db_session, data):
    title = "'; DROP TABLE material; --"
    assert update(db_client, data, {"title": title}).json()["title"] == title
    db_session.expire_all()
    assert db_session.get(Material, data.id).title == title
    assert db_session.get(Subject, data.new_subject_id) is not None


def test_owner_can_edit_and_clear_author(db_client, data):
    assert update(db_client, data, {"authors": "Другой"}, data.reader).status_code == 403
    assert update(db_client, data, {"authors": " А. Иванов "}).json()["authors"] == "А. Иванов"
    assert update(db_client, data, {"authors": " "}).json()["authors"] == "Не указан"


def test_metadata_patch_is_documented(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"]["/api/v1/materials/{material_id}"]["patch"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert set(operation["responses"]) >= {"200", "401", "403", "404", "422", "503"}
    assert operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("/MaterialRead")
    payload = schema["components"]["schemas"]["MaterialUpdate"]
    assert payload["minProperties"] == 1
    assert payload["additionalProperties"] is False
    assert payload["properties"]["title"]["maxLength"] == 200
    assert payload["properties"]["title"]["type"] == "string"
    assert payload["properties"]["subject_id"]["format"] == "uuid"


def own_destination(db_session, data):
    space = Space(user_id=data.owner, subject_id=data.new_subject_id, title="Destination", is_public=False)
    db_session.add(space)
    db_session.flush()
    return space


def test_move_preserves_original_file_author_and_other_users_links(db_client, db_session, data):
    destination = own_destination(db_session, data)
    db_session.add(SpaceMaterial(space_id=destination.id, material_id=data.id))
    db_session.commit()
    before = snapshot(data)
    count = db_session.scalar(select(func.count()).select_from(Material))
    response = update(db_client, data, {"space_id": str(destination.id)})
    assert response.status_code == 200
    assert response.json() == {**before, "space_id": str(destination.id)}
    db_session.expire_all()
    assert db_session.get(Material, data.id).space_id == destination.id
    assert db_session.scalar(select(func.count()).select_from(Material)) == count
    assert db_session.get(SpaceMaterial, data.link_id) is not None
    assert db_session.scalar(select(SpaceMaterial.id).where(
        SpaceMaterial.space_id == destination.id, SpaceMaterial.material_id == data.id,
    )) is None
    assert data.path.read_bytes() == b"Original data"
    assert list(data.folder.iterdir()) == [data.path]
    headers = auth_header(make_token(data.owner))
    for space_id, present in [(data.source_id, False), (destination.id, True)]:
        result = db_client.get("/materials", params={"space_id": str(space_id)}, headers=headers)
        assert result.status_code == 200
        assert (str(data.id) in [item["id"] for item in result.json()]) is present
    assert db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.reader))).content == b"Original data"
    assert db_client.delete(f"/spaces/{data.source_id}", headers=headers).status_code == 204
    db_session.expire_all()
    assert db_session.get(Material, data.id).space_id == destination.id
    assert data.path.exists()


@pytest.mark.parametrize("missing", [False, True])
def test_move_rejects_foreign_or_missing_destination_identically(db_client, db_session, data, missing):
    before = snapshot(data)
    identifier = uuid.uuid4() if missing else data.target_id
    response = update(db_client, data, {"space_id": str(identifier), "title": "Do not save", "is_public": False})
    assert response.status_code == 404
    assert response.json()["detail"] == "Пространство не найдено"
    assert_unchanged(db_session, data, before)


def test_reader_cannot_move_original_into_their_own_space(db_client, db_session, data):
    before = snapshot(data)
    assert update(db_client, data, {"space_id": str(data.target_id)}, data.reader).status_code == 403
    assert_unchanged(db_session, data, before)


@pytest.mark.parametrize("failure", ["subject", "commit"])
def test_move_metadata_and_privacy_roll_back_together(db_client, db_session, data, monkeypatch, failure):
    destination = own_destination(db_session, data)
    link = SpaceMaterial(space_id=destination.id, material_id=data.id)
    db_session.add(link)
    db_session.commit()
    link_id = link.id
    before = snapshot(data)
    payload = {"space_id": str(destination.id), "title": "Changed", "is_public": False,
               "subject_id": str(uuid.uuid4() if failure == "subject" else data.new_subject_id)}
    with monkeypatch.context() as context:
        if failure == "commit":
            def fail():
                raise SQLAlchemyError("private database details")
            context.setattr(db_session, "commit", fail)
        response = update(db_client, data, payload)
    assert response.status_code == (422 if failure == "subject" else 503)
    assert "private database details" not in response.text
    assert_unchanged(db_session, data, before)
    assert db_session.get(SpaceMaterial, link_id) is not None


def test_owner_can_save_move_metadata_and_privacy_atomically(db_client, db_session, data):
    destination = own_destination(db_session, data)
    db_session.commit()
    response = update(db_client, data, {"space_id": str(destination.id), "subject_id": str(data.new_subject_id),
                                       "title": "Moved lecture", "authors": "New author", "is_public": False})
    assert response.status_code == 200
    assert response.json()["is_public"] is False
    assert response.json()["space_id"] == str(destination.id)
    assert response.json()["subject_id"] == str(data.new_subject_id)
    assert response.json()["user_id"] == str(data.owner)
    assert db_session.get(SpaceMaterial, data.link_id) is not None
    assert data.path.read_bytes() == b"Original data"
    assert db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.reader))).status_code == 404


def test_move_to_current_space_is_safe(db_client, db_session, data):
    before = snapshot(data)
    assert update(db_client, data, {"space_id": str(data.source_id)}).status_code == 200
    assert_unchanged(db_session, data, before)
