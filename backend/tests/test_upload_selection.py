"""Upload form selections must survive a real save, including atomic batches."""

import uuid

import pytest
from sqlalchemy import select

from app.models import Material, Subject
from tests import test_materials as fixtures
from tests.conftest import auth_header, make_token

owner = fixtures.owner
space = fixtures.space
upload_dir = fixtures.upload_dir


@pytest.mark.parametrize("batch", [False, True])
@pytest.mark.parametrize("public", [False, True])
def test_upload_respects_selected_subject_and_visibility(
    db_client, db_session, space, owner, upload_dir, batch, public,
):
    subject = Subject(name=f"upload-selection-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.commit()
    data = {"subject_id": str(subject.id), "is_public": str(public).lower()}
    if batch:
        data["space_id"] = str(space.id)
        path = "/api/v1/materials/upload"
        files = [("files", ("first.txt", b"First lesson", "text/plain")),
                 ("files", ("second.txt", b"Second lesson", "text/plain"))]
    else:
        path = f"/spaces/{space.id}/materials"
        files = {"file": ("lesson.txt", b"Selected lesson", "text/plain")}
    result = db_client.post(path, headers=auth_header(make_token(owner)), data=data, files=files)
    assert result.status_code == 201
    rows = result.json() if batch else [result.json()]
    for row in rows:
        assert row["subject_id"] == str(subject.id)
        assert row["is_public"] is public
        assert row["user_id"] == str(owner)
        assert row["space_id"] == str(space.id)
        saved = db_session.get(Material, uuid.UUID(row["id"]))
        assert saved.subject_id == subject.id and saved.is_public is public
    assert space.subject_id != subject.id


@pytest.mark.parametrize("batch", [False, True])
def test_upload_missing_subject_saves_no_records_or_files(db_client, db_session, space, owner, upload_dir, batch):
    before = set(db_session.scalars(select(Material.id)))
    data = {"subject_id": str(uuid.uuid4()), "is_public": "true"}
    if batch:
        data["space_id"] = str(space.id)
    path = "/api/v1/materials/upload" if batch else f"/spaces/{space.id}/materials"
    files = {"files" if batch else "file": ("lesson.txt", b"Must not save", "text/plain")}
    result = db_client.post(path, headers=auth_header(make_token(owner)), data=data, files=files)
    assert result.status_code == 422
    assert set(db_session.scalars(select(Material.id))) == before
    assert not upload_dir.exists() or not list(upload_dir.iterdir())
