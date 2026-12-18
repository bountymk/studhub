"""Saved originals survive removal by their author or their source space."""
import uuid
from pathlib import Path

import pytest
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription
from app.models import Test as Quiz
from app.models import TestMaterial as Source
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from tests import test_material_deletion as deletion_fixtures
from tests.conftest import auth_header, make_token

data = deletion_fixtures.data
quiz_payload = deletion_fixtures.quiz_payload


def headers(user):
    return auth_header(make_token(user))


def save(db_session, data):
    db_session.add(SpaceMaterial(space_id=data.target_id, material_id=data.id))
    db_session.commit()


def discard(client, data, operation):
    path = f"/spaces/{data.source_id}" if operation == "space" else f"/materials/{data.id}"
    response = client.delete(path, headers=headers(data.owner))
    assert response.status_code == 204


@pytest.mark.parametrize("operation", ["material", "space"])
def test_saved_original_survives_without_copies(db_client, db_session, data, operation):
    save(db_session, data)
    original = {key: getattr(data.material, key) for key in (
        "id", "user_id", "subject_id", "title", "file_url", "file_type", "created_at",
    )}
    count = db_session.scalar(select(func.count()).select_from(Material))
    db_session.add(SpaceSubscription(user_id=data.reader, space_id=data.source_id))
    db_session.commit()
    discard(db_client, data, operation)
    db_session.expire_all()
    retained = db_session.get(Material, data.id)
    assert retained.space_id is None and retained.is_public is False
    assert all(getattr(retained, key) == value for key, value in original.items())
    assert db_session.scalar(select(func.count()).select_from(Material)) == count
    assert list(data.folder.iterdir()) == [data.path]
    assert data.path.read_bytes() == data.content
    reader = headers(data.reader)
    listing = db_client.get(f"/materials?space_id={data.target_id}", headers=reader)
    assert listing.status_code == 200
    assert [(row["id"], row["space_id"]) for row in listing.json()] == [(str(data.id), None)]
    for path in (f"/materials/{data.id}/file", f"/api/v1/catalog/materials/{data.id}/preview"):
        result = db_client.get(path, headers=reader)
        assert result.status_code == 200 and result.content == data.content
    partial = db_client.get(f"/api/v1/catalog/materials/{data.id}/preview", headers={**reader, "Range": "bytes=0-7"})
    assert partial.status_code == 206 and partial.content == data.content[:8]
    details = db_client.get(f"/spaces/{data.target_id}", headers=reader)
    assert details.status_code == 200 and details.json()["materials"]["total"] == 1
    dashboard = db_client.get("/api/v1/dashboard", headers=reader)
    assert data.id in {uuid.UUID(row["id"]) for row in dashboard.json()["recent_materials"]}
    if operation == "space":
        assert db_session.get(Space, data.source_id) is None
        assert db_client.get(f"/spaces/{data.source_id}", headers=headers(data.owner)).status_code == 404
        assert db_session.scalar(select(SpaceSubscription.id).where(SpaceSubscription.space_id == data.source_id)) is None


@pytest.mark.parametrize("operation", ["material", "space"])
def test_retention_does_not_publish_or_transfer_ownership(db_client, db_session, data, monkeypatch, operation):
    monkeypatch.setattr(settings, "MATERIAL_LINK_SECRET", SecretStr("retention-test-key-" * 4))
    save(db_session, data)
    public_link = db_client.post(f"/api/v1/materials/{data.id}/download-link", headers=headers(data.reader))
    assert public_link.status_code == 200
    stranger = uuid.uuid4()
    stranger_space = data.space(stranger)
    # A subscription to a public target is not a saved material link.
    db_session.add(SpaceSubscription(user_id=stranger, space_id=data.target_id))
    db_session.commit()
    discard(db_client, data, operation)
    for user in (data.owner, data.reader, stranger):
        auth = headers(user)
        catalog = db_client.get("/api/v1/materials", headers=auth)
        assert str(data.id) not in {row["id"] for row in catalog.json()["items"]}
        mine = db_client.get("/api/v1/users/me/materials", headers=auth)
        assert str(data.id) not in {row["id"] for row in mine.json()["items"]}
        assert db_client.patch(f"/api/v1/materials/{data.id}", json={"title": "Changed"}, headers=auth).status_code == 404
        assert db_client.patch(f"/api/v1/materials/{data.id}/privacy", json={"is_public": True}, headers=auth).status_code == 404
        assert db_client.delete(f"/materials/{data.id}", headers=auth).status_code == 404
    for user in (data.owner, stranger):
        auth = headers(user)
        assert db_client.get(f"/materials/{data.id}/file", headers=auth).status_code == 404
        assert db_client.get(f"/api/v1/catalog/materials/{data.id}/preview", headers=auth).status_code == 403
        listing = db_client.get(f"/materials?space_id={data.target_id}", headers=auth)
        assert listing.json() == []
        preview = db_client.get(f"/api/v1/spaces/public/{data.target_id}/preview", headers=auth)
        assert preview.status_code == 200 and preview.json()["materials"]["total"] == 0
    assert db_client.get(public_link.json()["url"]).status_code == 404
    assert db_client.post(f"/spaces/{stranger_space.id}/materials/{data.id}", headers=headers(stranger)).status_code == 404
    assert data.path.read_bytes() == data.content


def test_saved_material_can_be_used_in_another_own_space(db_client, db_session, data):
    save(db_session, data)
    discard(db_client, data, "material")
    second = data.space(data.reader)
    db_session.commit()
    path = f"/spaces/{second.id}/materials/{data.id}"
    assert db_client.post(path, headers=headers(data.reader)).status_code == 201
    assert db_client.post(path, headers=headers(data.reader)).status_code == 409
    rows = db_client.get("/materials", headers=headers(data.reader)).json()
    assert sum(row["id"] == str(data.id) for row in rows) == 1
    assert len(list(data.folder.iterdir())) == 1


@pytest.mark.parametrize("operation", ["material", "space"])
def test_author_can_save_their_retained_original_again(db_client, db_session, data, operation):
    save(db_session, data)
    discard(db_client, data, operation)
    destination = data.space(data.owner, public=True)
    destination_id = destination.id
    db_session.commit()
    count = db_session.scalar(select(func.count()).select_from(Material))
    original = {key: getattr(db_session.get(Material, data.id), key) for key in (
        "user_id", "subject_id", "title", "file_url", "file_type", "created_at",
    )}
    owner = headers(data.owner)
    assert db_client.get(f"/materials/{data.id}/file", headers=owner).status_code == 404
    duplicate = db_client.post(
        "/materials/duplicates/check", headers=owner,
        files={"file": ("renamed.txt", data.content, "text/plain")},
    )
    assert duplicate.status_code == 200
    assert duplicate.json()["is_duplicate"] is True
    assert duplicate.json()["material"]["id"] == str(data.id)
    assert duplicate.json()["material"]["space_id"] is None
    stranger = headers(uuid.uuid4())
    hidden = db_client.post(
        "/materials/duplicates/check", headers=stranger,
        files={"file": ("renamed.txt", data.content, "text/plain")},
    )
    assert hidden.status_code == 200 and hidden.json()["material"] is None
    assert db_client.post(f"/spaces/{data.target_id}/materials/{data.id}", headers=owner).status_code == 404
    path = f"/spaces/{destination_id}/materials/{data.id}"
    assert db_client.post(path, headers=stranger).status_code == 404
    assert db_client.post(path, headers=owner).status_code == 201
    assert db_client.post(path, headers=owner).status_code == 409
    db_session.expire_all()
    retained = db_session.get(Material, data.id)
    assert retained.space_id is None and retained.is_public is False
    assert all(getattr(retained, key) == value for key, value in original.items())
    assert db_session.scalar(select(func.count()).select_from(Material)) == count
    assert db_session.scalar(select(func.count()).select_from(SpaceMaterial).where(SpaceMaterial.material_id == data.id)) == 2
    assert list(data.folder.iterdir()) == [data.path]
    assert data.path.read_bytes() == data.content
    for user in (data.owner, data.reader):
        result = db_client.get(f"/materials/{data.id}/file", headers=headers(user))
        assert result.status_code == 200 and result.content == data.content
    rows = db_client.get(f"/materials?space_id={destination_id}", headers=owner).json()
    assert [(row["id"], row["space_id"]) for row in rows] == [(str(data.id), None)]
    assert db_client.get(f"/materials/{data.id}/file", headers=stranger).status_code == 404
    public = db_client.get(f"/api/v1/spaces/public/{destination_id}/preview", headers=stranger)
    assert public.status_code == 200 and public.json()["materials"]["total"] == 0
    catalog = db_client.get("/api/v1/materials", headers=owner).json()
    assert str(data.id) not in {row["id"] for row in catalog["items"]}
    assert db_client.patch(f"/api/v1/materials/{data.id}/privacy", json={"is_public": True}, headers=owner).status_code == 404


@pytest.mark.parametrize("operation", ["unlink", "space"])
def test_last_saved_link_cleans_up_original_and_file(db_client, db_session, data, operation):
    save(db_session, data)
    second = data.space(uuid.uuid4())
    second_owner, second_id = second.user_id, second.id
    db_session.add(SpaceMaterial(space_id=second_id, material_id=data.id))
    db_session.commit()
    discard(db_client, data, "space")
    removed = db_client.delete(f"/api/v1/spaces/{data.target_id}/materials/{data.id}", headers=headers(data.reader))
    assert removed.status_code == 204
    assert db_client.get(f"/materials/{data.id}/file", headers=headers(data.reader)).status_code == 404
    assert db_client.get(f"/materials/{data.id}/file", headers=headers(second_owner)).status_code == 200
    last_path = f"/spaces/{second_id}" if operation == "space" else f"/api/v1/spaces/{second_id}/materials/{data.id}"
    assert db_client.delete(last_path, headers=headers(second_owner)).status_code == 204
    db_session.expire_all()
    assert db_session.get(Material, data.id) is None
    assert not list(data.folder.iterdir())


@pytest.mark.parametrize("operation", ["unlink", "space"])
def test_last_link_commit_failure_restores_file_and_link(db_client, db_session, data, monkeypatch, operation):
    save(db_session, data)
    discard(db_client, data, "material")

    def fail():
        raise SQLAlchemyError("private-database-details")

    with monkeypatch.context() as patch:
        patch.setattr(db_session, "commit", fail)
        path = f"/spaces/{data.target_id}" if operation == "space" else f"/api/v1/spaces/{data.target_id}/materials/{data.id}"
        response = db_client.delete(path, headers=headers(data.reader))
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    assert data.path.read_bytes() == data.content
    assert db_session.get(Space, data.target_id) is not None
    assert db_client.get(f"/materials/{data.id}/file", headers=headers(data.reader)).status_code == 200


def test_space_deletion_restores_all_removed_files_on_failure(db_client, db_session, data, monkeypatch):
    other_id = uuid.uuid4()
    other = Material(id=other_id, space_id=data.source_id, subject_id=data.material.subject_id,
                     user_id=data.owner, title="Other", file_type="txt", file_url=f"/materials/{other_id}/file")
    other_path = data.folder / f"{other_id}.txt"
    other_path.write_bytes(b"Another original")
    db_session.add(other)
    db_session.commit()
    original_unlink = Path.unlink
    calls = []

    def fail_second(path, *args, **kwargs):
        if path in {data.path, other_path}:
            calls.append(path)
            if len(calls) == 2:
                raise OSError("private-storage-path")
        return original_unlink(path, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(Path, "unlink", fail_second)
        response = db_client.delete(f"/spaces/{data.source_id}", headers=headers(data.owner))
    assert response.status_code == 503 and "private-storage-path" not in response.text
    assert len(calls) == 2
    assert data.path.read_bytes() == data.content
    assert other_path.read_bytes() == b"Another original"
    assert db_session.get(Material, data.id).space_id == data.source_id
    assert db_session.get(Material, other_id).space_id == data.source_id
    assert db_session.get(Space, data.source_id) is not None


@pytest.mark.parametrize("operation", ["material", "space"])
def test_saved_test_sources_remain_readable(db_client, db_session, data, operation):
    save(db_session, data)
    identifier = uuid.uuid4()
    payload = quiz_payload(identifier, data.id)
    db_session.add(Quiz(id=identifier, space_id=data.target_id, material_id=data.id, title="Saved", payload=payload))
    db_session.flush()
    db_session.add(Source(test_id=identifier, material_id=data.id))
    db_session.commit()
    discard(db_client, data, operation)
    result = db_client.get(f"/api/v1/tests/{identifier}", headers=headers(data.reader))
    assert result.status_code == 200
    assert db_session.get(Quiz, identifier).payload == payload
    assert db_client.get(f"/api/v1/tests/{identifier}", headers=headers(uuid.uuid4())).status_code == 404
