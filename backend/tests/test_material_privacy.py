import uuid
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
from zipfile import ZipFile

import pytest
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from tests import test_tests_api as quiz_fixtures
from tests.conftest import auth_header, make_token
from tests.test_summaries import _post
from tests.test_summaries import ml_stub as ml_stub
from tests.test_summaries import summary_data as summary_data

quiz_data = quiz_fixtures.data
quiz_ml_stub = quiz_fixtures.ml
PATH = "/api/v1/materials/{material_id}/privacy"


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "MATERIAL_LINK_SECRET", SecretStr("privacy-test-key-" * 4))
    owner, reader = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"privacy-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    source = Space(user_id=owner, subject_id=subject.id, title="Private source", is_public=False)
    target = Space(user_id=reader, subject_id=subject.id, title="Reader space", is_public=True)
    db_session.add_all([source, target])
    db_session.flush()
    identifier = uuid.uuid4()
    content = f"Synthetic privacy lecture {identifier}".encode()
    material = Material(
        id=identifier,
        user_id=owner,
        space_id=source.id,
        subject_id=subject.id,
        title=f"Privacy {identifier}",
        file_type="txt",
        is_public=False,
        file_url=f"/materials/{identifier}/file",
        file_size_bytes=len(content),
    )
    db_session.add(material)
    db_session.flush()
    path = tmp_path / f"{identifier}.txt"
    path.write_bytes(content)
    return SimpleNamespace(
        owner=owner,
        reader=reader,
        source=source,
        target=target,
        material=material,
        id=identifier,
        path=path,
        content=content,
        folder=tmp_path,
    )


def change(client, data, public, user=None, **kwargs):
    return client.patch(
        PATH.format(material_id=data.id),
        json={"is_public": public},
        headers=auth_header(make_token(user or data.owner)),
        **kwargs,
    )


def catalog_ids(client, data, user=None):
    response = client.get(
        "/api/v1/materials",
        params={"search": str(data.id)},
        headers=auth_header(make_token(user or data.reader)),
    )
    assert response.status_code == 200, response.text
    return [row["id"] for row in response.json()["items"]]


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_privacy_requires_valid_authentication(client, token):
    response = client.patch(
        PATH.format(material_id=uuid.uuid4()),
        json={"is_public": True},
        headers=auth_header(token) if token else {},
    )
    assert response.status_code == 401


@pytest.mark.parametrize("space_public", [False, True])
def test_publishing_is_independent_of_space_and_does_not_publish_neighbors(
    db_client, db_session, data, space_public
):
    data.source.is_public = space_public
    neighbor = Material(
        space_id=data.source.id,
        subject_id=data.source.subject_id,
        user_id=data.owner,
        title="Private neighbor",
        file_type="txt",
        is_public=False,
    )
    db_session.add(neighbor)
    db_session.flush()
    assert catalog_ids(db_client, data) == []
    response = change(db_client, data, True)
    assert response.status_code == 200
    assert response.json()["id"] == str(data.id) and response.json()["is_public"] is True
    assert response.headers["Cache-Control"] == "no-store"
    assert catalog_ids(db_client, data) == [str(data.id)]
    assert data.source.is_public is space_public
    assert neighbor.is_public is False
    assert data.path.read_bytes() == data.content
    assert (
        db_client.get(
            f"/spaces/{data.source.id}", headers=auth_header(make_token(data.reader))
        ).status_code
        == 404
    )


def test_private_file_stays_hidden_in_public_space(db_client, db_session, data):
    data.source.is_public = True
    db_session.flush()
    assert catalog_ids(db_client, data) == []
    for user in (data.owner, data.reader):
        response = db_client.get(
            "/api/v1/materials",
            params={"space_id": str(data.source.id)},
            headers=auth_header(make_token(user)),
        )
        assert response.status_code == 200
        assert str(data.id) not in [row["id"] for row in response.json()["items"]]


def test_closing_space_does_not_unpublish_explicitly_public_material(db_client, db_session, data):
    data.source.is_public = True
    assert change(db_client, data, True).status_code == 200
    data.source.is_public = False
    db_session.flush()
    assert catalog_ids(db_client, data) == [str(data.id)]
    download = db_client.get(
        f"/materials/{data.id}/file", headers=auth_header(make_token(data.reader))
    )
    assert download.status_code == 200 and download.content == data.content
    assert download.headers["Cache-Control"] == "no-store"


def test_hiding_revokes_catalog_download_links_and_foreign_access(db_client, db_session, data):
    assert change(db_client, data, True).status_code == 200
    signed = db_client.post(
        f"/api/v1/materials/{data.id}/download-link", headers=auth_header(make_token(data.reader))
    )
    assert signed.status_code == 200
    signed_url = signed.json()["url"]
    assert db_client.get(signed_url).status_code == 200
    response = change(db_client, data, False)
    assert response.status_code == 200 and response.json()["is_public"] is False
    assert catalog_ids(db_client, data) == catalog_ids(db_client, data, data.owner) == []
    for request in (
        db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.reader))),
        db_client.get(signed_url),
        db_client.post(
            f"/api/v1/materials/{data.id}/download-link",
            headers=auth_header(make_token(data.owner)),
        ),
    ):
        assert request.status_code == 404
    own = db_client.get(f"/materials/{data.id}/file", headers=auth_header(make_token(data.owner)))
    assert own.status_code == 200 and own.content == data.content
    available = db_client.get("/materials", headers=auth_header(make_token(data.reader)))
    assert str(data.id) not in [row["id"] for row in available.json()]
    own_list = db_client.get("/materials", headers=auth_header(make_token(data.owner)))
    assert str(data.id) in [row["id"] for row in own_list.json()]


def test_hiding_revokes_docx_preview(db_client, db_session, data):
    stream = BytesIO()
    with ZipFile(stream, "w") as archive:
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            '<w:body><w:p><w:r><w:t>Synthetic text</w:t></w:r></w:p></w:body></w:document>',
        )
    data.material.file_type = "docx"
    data.path = data.folder / f"{data.id}.docx"
    data.path.write_bytes(stream.getvalue())
    db_session.flush()
    assert change(db_client, data, True).status_code == 200
    path = f"/materials/{data.id}/preview"
    response = db_client.get(path, headers=auth_header(make_token(data.reader)))
    assert response.status_code == 200 and response.json()["text"] == "Synthetic text"
    assert response.headers["Cache-Control"] == "no-store"
    assert change(db_client, data, False).status_code == 200
    assert db_client.get(path, headers=auth_header(make_token(data.reader))).status_code == 404
    assert db_client.get(path, headers=auth_header(make_token(data.owner))).status_code == 200


@pytest.mark.parametrize("public", [False, True])
def test_only_uploader_can_change_privacy_even_with_subscription_and_link(
    db_client, db_session, data, public
):
    data.material.is_public = public
    db_session.add_all(
        [
            SpaceMaterial(space_id=data.target.id, material_id=data.id),
            SpaceSubscription(user_id=data.reader, space_id=data.source.id),
        ]
    )
    db_session.commit()
    response = change(db_client, data, not public, data.reader, params={"user_id": str(data.owner)})
    assert response.status_code == 403
    db_session.refresh(data.material)
    assert data.material.is_public is public
    assert data.path.read_bytes() == data.content


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"is_public": None},
        {"is_public": "true"},
        {"is_public": "false"},
        {"is_public": 1},
        {"is_public": 0},
        {"is_public": []},
        {"is_public": {}},
        {"is_public": True, "user_id": str(uuid.uuid4())},
        {"is_public": True, "space_id": str(uuid.uuid4())},
        {"is_public": True, "title": "Spoofed"},
        None,
        [],
        "public",
    ],
)
def test_privacy_rejects_non_boolean_missing_or_extra_fields(db_client, data, payload):
    response = db_client.patch(
        PATH.format(material_id=data.id), json=payload, headers=auth_header(make_token(data.owner))
    )
    assert response.status_code == 422
    assert data.material.is_public is False


def test_missing_or_invalid_id(db_client, data):
    headers = auth_header(make_token(data.owner))
    assert (
        db_client.patch(
            PATH.format(material_id=uuid.uuid4()), json={"is_public": True}, headers=headers
        ).status_code
        == 404
    )
    assert (
        db_client.patch(
            PATH.format(material_id="invalid"), json={"is_public": True}, headers=headers
        ).status_code
        == 422
    )


def test_repeated_toggle_does_not_change_file_or_other_metadata(
    db_client, db_session, data, monkeypatch
):
    original = (
        data.material.title,
        data.material.subject_id,
        data.material.space_id,
        data.material.user_id,
        data.material.created_at,
    )

    def forbidden(*args, **kwargs):
        pytest.fail("Privacy changes must not read uploaded files or invoke ML")

    with monkeypatch.context() as guard:
        guard.setattr(Path, "open", forbidden)
        guard.setattr("app.core.summary_ml._ml_client", forbidden)
        for value in (True, True, False, False):
            response = change(db_client, data, value)
            assert response.status_code == 200 and response.json()["is_public"] is value
    db_session.refresh(data.material)
    assert (
        data.material.title,
        data.material.subject_id,
        data.material.space_id,
        data.material.user_id,
        data.material.created_at,
    ) == original
    assert data.path.read_bytes() == data.content


def test_link_and_subscription_never_keep_hidden_material_readable(db_client, db_session, data):
    data.material.is_public = True
    db_session.add_all(
        [
            SpaceMaterial(space_id=data.target.id, material_id=data.id),
            SpaceSubscription(user_id=data.reader, space_id=data.source.id),
        ]
    )
    db_session.flush()
    headers = auth_header(make_token(data.reader))
    path = f"/spaces/{data.target.id}"
    assert [
        row["id"] for row in db_client.get(path, headers=headers).json()["materials"]["items"]
    ] == [str(data.id)]
    assert change(db_client, data, False).status_code == 200
    details = db_client.get(path, headers=headers)
    assert details.status_code == 200 and details.json()["materials"]["items"] == []
    assert (
        db_client.post(f"/spaces/{data.target.id}/materials/{data.id}", headers=headers).status_code
        == 404
    )
    assert (
        db_session.scalar(select(SpaceMaterial.id).where(SpaceMaterial.material_id == data.id))
        is not None
    )
    dashboard = db_client.get("/api/v1/dashboard", headers=headers)
    assert dashboard.status_code == 200
    assert str(data.id) not in [row["id"] for row in dashboard.json()["recent_materials"]]


def test_duplicate_check_does_not_reveal_hidden_metadata(db_client, data):
    response = db_client.post(
        "/materials/duplicates/check",
        files={"file": ("lecture.txt", data.content, "text/plain")},
        headers=auth_header(make_token(data.reader)),
    )
    assert response.status_code == 200
    assert response.json() == {"is_duplicate": True, "material": None}
    own = db_client.post(
        "/materials/duplicates/check",
        files={"file": ("lecture.txt", data.content, "text/plain")},
        headers=auth_header(make_token(data.owner)),
    )
    assert own.json()["material"]["id"] == str(data.id)


@pytest.mark.parametrize("operation", ["scalar", "flush", "commit"])
def test_database_failure_rolls_back_flag_without_exposing_details(
    db_client, db_session, data, monkeypatch, operation
):
    db_session.commit()
    identifier = data.id

    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    rollback = Mock(wraps=db_session.rollback)
    monkeypatch.setattr(db_session, "rollback", rollback)
    monkeypatch.setattr(db_session, operation, fail)
    response = change(db_client, data, True)
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    rollback.assert_called_once_with()
    monkeypatch.undo()
    assert db_session.get(Material, identifier).is_public is False
    assert data.path.read_bytes() == data.content


def test_hiding_source_hides_saved_summary_for_borrower(
    db_client, db_session, summary_data, ml_stub
):
    data = summary_data
    data.original.is_public = True
    borrower = data.space(data.other, public=True)
    data.link(borrower, data.original)
    generated = _post(db_client, SimpleNamespace(target=borrower, owner=data.other))
    assert generated.status_code == 200
    headers = auth_header(make_token(data.other))
    assert (
        db_client.get(f"/spaces/{borrower.id}", headers=headers).json()["space_summary"] is not None
    )
    response = db_client.patch(
        PATH.format(material_id=data.original.id),
        json={"is_public": False},
        headers=auth_header(make_token(data.owner)),
    )
    assert response.status_code == 200
    details = db_client.get(f"/spaces/{borrower.id}", headers=headers)
    assert details.status_code == 200 and details.json()["space_summary"] is None
    assert len(ml_stub.calls) == 1


def test_hiding_source_revokes_original_and_copied_tests(
    db_client, db_session, quiz_data, quiz_ml_stub
):
    data = quiz_data
    data.target.is_public = True
    data.original.is_public = True
    generated = quiz_fixtures.generated(db_client, data)
    target = data.space(data.other)
    headers = auth_header(make_token(data.other))
    copied = db_client.post(
        f"/api/v1/tests/{generated['id']}/copy", json={"space_id": str(target.id)}, headers=headers
    )
    assert copied.status_code == 201
    result = db_client.post(
        f"/api/v1/tests/{copied.json()['id']}/submit", json={"answers": []}, headers=headers
    )
    assert result.status_code == 200
    hidden = db_client.patch(
        PATH.format(material_id=data.original.id),
        json={"is_public": False},
        headers=auth_header(make_token(data.owner)),
    )
    assert hidden.status_code == 200
    for identifier in (generated["id"], copied.json()["id"]):
        assert db_client.get(f"/api/v1/tests/{identifier}", headers=headers).status_code == 404
    assert (
        db_client.get(f"/api/v1/test-attempts/{result.json()['id']}", headers=headers).status_code
        == 404
    )


def test_openapi_documents_privacy_contract(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][PATH]["patch"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert {"200", "401", "403", "404", "422", "503"} <= set(operation["responses"])
    body = schema["components"]["schemas"]["MaterialPrivacyUpdate"]
    assert body["required"] == ["is_public"]
    assert body["properties"]["is_public"]["type"] == "boolean"
    assert body["additionalProperties"] is False


@pytest.mark.parametrize("space_public", [False, True])
def test_toggle_updates_my_materials_filters_independently_of_space(
    db_client, db_session, data, space_public
):
    data.source.is_public = space_public
    db_session.flush()
    headers = auth_header(make_token(data.owner))

    def own_list(privacy):
        response = db_client.get(
            "/api/v1/users/me/materials",
            params={"privacy": privacy, "search": str(data.id)},
            headers=headers,
        )
        assert response.status_code == 200, response.text
        return response.json()["items"]

    assert [row["id"] for row in own_list("private")] == [str(data.id)]
    assert own_list("public") == []
    assert change(db_client, data, True).status_code == 200
    assert [row["id"] for row in own_list("public")] == [str(data.id)]
    assert own_list("all")[0]["is_public"] is True
    assert own_list("private") == []
    assert catalog_ids(db_client, data) == [str(data.id)]
    changed_space = db_client.patch(
        f"/spaces/{data.source.id}", json={"is_public": not space_public}, headers=headers
    )
    assert changed_space.status_code == 200
    assert own_list("public")[0]["is_public"] is True
    assert change(db_client, data, False).status_code == 200
    assert own_list("public") == []
    assert own_list("private")[0]["is_public"] is False
    assert catalog_ids(db_client, data) == []
    foreign = db_client.get(
        "/api/v1/users/me/materials",
        params={"search": str(data.id)},
        headers=auth_header(make_token(data.reader)),
    )
    assert foreign.status_code == 200 and foreign.json()["items"] == []
