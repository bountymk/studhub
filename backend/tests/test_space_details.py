import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from sqlalchemy import event
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject, Summary
from app.models import Test as Quiz
from app.schemas.material import MaterialRead
from tests.conftest import auth_header, make_token


@pytest.fixture
def details_data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    owner, author = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"space-details-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    timestamp = datetime(2026, 1, 1, tzinfo=timezone.utc)

    def space(user_id=owner, *, public=False):
        row = Space(user_id=user_id, subject_id=subject.id, title="Test space", is_public=public)
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, *, created_at=timestamp):
        identifier = uuid.uuid4()
        row = Material(
            is_public=source.is_public, id=identifier, space_id=source.id, subject_id=source.subject_id,
            user_id=source.user_id, title="Lecture", file_type="txt",
            file_url=f"/materials/{identifier}/file", authors="Author",
            description="Material description", file_size_bytes=123, created_at=created_at,
        )
        db_session.add(row)
        db_session.flush()
        return row

    def link(target, original):
        row = SpaceMaterial(space_id=target.id, material_id=original.id)
        db_session.add(row)
        db_session.flush()
        return row

    def summary(original, *, created_at=timestamp):
        row = Summary(material_id=original.id, content="Saved summary", length="short", created_at=created_at)
        db_session.add(row)
        db_session.flush()
        return row

    def quiz(target, original, *, created_at=timestamp):
        row = Quiz(space_id=target.id, material_id=original.id, title="Saved test", created_at=created_at)
        db_session.add(row)
        db_session.flush()
        return row

    return SimpleNamespace(
        owner=owner, author=author, target=space(), subject=subject, timestamp=timestamp,
        space=space, material=material, link=link, summary=summary, quiz=quiz,
    )


def _get(client, data, **params):
    return client.get(
        f"/spaces/{data.target.id}", params=params, headers=auth_header(make_token(data.owner)),
    )


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_details_requires_auth(client, token):
    headers = auth_header(token) if token else {}
    assert client.get(f"/spaces/{uuid.uuid4()}", headers=headers).status_code == 401


def test_details_openapi_contract(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"]["/spaces/{space_id}"]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert "requestBody" not in operation
    params = {parameter["name"]: parameter for parameter in operation["parameters"]}
    assert params["space_id"]["schema"]["format"] == "uuid"
    assert params["space_id"]["required"] is True
    assert params["limit"]["required"] is False
    assert params["limit"]["schema"]["default"] == 10
    assert params["limit"]["schema"]["minimum"] == 1
    assert params["limit"]["schema"]["maximum"] == 100
    assert params["offset"]["schema"]["default"] == 0
    assert params["offset"]["schema"]["minimum"] == 0
    assert operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("/SpaceDetailsRead")
    assert {"401", "404", "422", "503"} <= operation["responses"].keys()
    properties = schema["components"]["schemas"]["SpaceDetailsRead"]["properties"]
    assert {"id", "user_id", "subject_id", "title", "is_public", "created_at", "materials", "tests", "summaries", "space_summary"} == properties.keys()
    # Расширение затрагивает только GET по ID, а не создание/редактирование и списки.
    for path, method in [("/spaces", "post"), ("/spaces/{space_id}", "patch")]:
        assert schema["paths"][path][method]["responses"]["200" if method == "patch" else "201"]["content"]["application/json"]["schema"]["$ref"].endswith("/SpaceRead")


@pytest.mark.parametrize("public", [False, True])
def test_owner_gets_metadata_and_empty_collections(db_client, db_session, details_data, public):
    data = details_data
    data.target.is_public = public
    db_session.flush()
    response = _get(db_client, data)
    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == str(data.target.id)
    assert payload["user_id"] == str(data.owner)
    assert payload["subject_id"] == str(data.subject.id)
    assert payload["title"] == data.target.title and payload["is_public"] == public
    assert datetime.fromisoformat(payload["created_at"].replace("Z", "+00:00")) == data.target.created_at
    assert payload["materials"] == {"items": [], "total": 0, "limit": 10, "offset": 0}
    assert payload["tests"] == payload["summaries"] == []
    assert payload["space_summary"] is None


@pytest.mark.parametrize("public", [False, True])
def test_foreign_missing_and_subscribed_spaces_return_same_404(db_client, db_session, details_data, public):
    data = details_data
    foreign = data.space(data.author, public=public)
    db_session.add(SpaceSubscription(user_id=data.owner, space_id=foreign.id))
    db_session.flush()
    headers = auth_header(make_token(data.owner))
    for identifier in [foreign.id, uuid.uuid4()]:
        response = db_client.get(f"/spaces/{identifier}", headers=headers, params={"user_id": str(data.author)})
        assert response.status_code == 404
        assert response.json() == {"detail": "Пространство не найдено"}


@pytest.mark.parametrize("params", [
    {"limit": 0}, {"limit": -1}, {"limit": 101}, {"limit": "bad"},
    {"offset": -1}, {"offset": "bad"},
])
def test_details_pagination_validation(db_client, details_data, params):
    assert _get(db_client, details_data, **params).status_code == 422


def test_details_invalid_uuid(client):
    assert client.get("/spaces/not-a-uuid", headers=auth_header(make_token())).status_code == 422


def test_default_page_stable_order_and_out_of_range_total(db_client, details_data):
    data = details_data
    originals = [data.material(data.target) for _ in range(11)]
    recent = data.material(data.target, created_at=data.timestamp + timedelta(days=1))
    expected = [str(recent.id)] + sorted(str(row.id) for row in originals)
    first = _get(db_client, data).json()["materials"]
    assert (first["total"], first["limit"], first["offset"]) == (12, 10, 0)
    assert [row["id"] for row in first["items"]] == expected[:10]
    assert _get(db_client, data).json()["materials"] == first
    second = _get(db_client, data, limit=10, offset=10).json()["materials"]
    assert [row["id"] for row in second["items"]] == expected[10:]
    assert second["offset"] == 10 and second["total"] == 12
    assert _get(db_client, data, offset=100).json()["materials"] == {
        "items": [], "total": 12, "limit": 10, "offset": 100,
    }


def test_materials_include_accessible_links_once_and_preserve_originals(db_client, db_session, details_data):
    data = details_data
    original = data.material(data.target)
    own_private = data.material(data.space())
    public = data.material(data.space(data.author, public=True))
    private = data.material(data.space(data.author))
    unrelated = data.material(data.space(data.author, public=True))
    for row in [original, own_private, public, private]:
        data.link(data.target, row)
    data.link(data.space(), public)
    snapshots = {str(row.id): MaterialRead.model_validate(row) for row in [original, own_private, public]}
    expected = {identifier: row.model_dump(mode="json") for identifier, row in snapshots.items()}
    response = _get(db_client, data)
    assert response.status_code == 200
    page = response.json()["materials"]
    assert page["total"] == len(page["items"]) == 3
    assert {row["id"]: row for row in page["items"]} == expected
    assert str(private.id) not in expected and str(unrelated.id) not in expected
    db_session.expire_all()
    for identifier, before in snapshots.items():
        assert MaterialRead.model_validate(db_session.get(Material, uuid.UUID(identifier))) == before


def test_tests_and_summaries_cover_whole_space_not_just_page(db_client, details_data):
    data = details_data
    originals = [data.material(data.target) for _ in range(2)]
    linked = data.material(data.space(data.author, public=True))
    data.link(data.target, linked)
    foreign_space = data.space(data.author, public=True)
    unrelated = data.material(foreign_space)
    expected_tests = [data.quiz(data.target, row) for row in originals + [linked]]
    expected_summaries = [data.summary(row) for row in originals + [linked]]
    expected_summaries.append(data.summary(linked, created_at=data.timestamp + timedelta(days=1)))
    # Тест исходного автора не становится тестом целевого пространства из-за привязки.
    data.quiz(foreign_space, linked)
    data.quiz(foreign_space, unrelated)
    data.summary(unrelated)
    for offset in [0, 100]:
        response = _get(db_client, data, limit=1, offset=offset)
        assert response.status_code == 200
        payload = response.json()
        assert len(payload["materials"]["items"]) == (1 if offset == 0 else 0)
        assert [row["id"] for row in payload["tests"]] == sorted(str(row.id) for row in expected_tests)
        expected_summary_order = sorted(expected_summaries, key=lambda row: (-row.created_at.timestamp(), row.id))
        assert [row["id"] for row in payload["summaries"]] == [str(row.id) for row in expected_summary_order]
        assert all(row["space_id"] == str(data.target.id) for row in payload["tests"])
        assert all(row["content"] == "Saved summary" and row["length"] == "short" for row in payload["summaries"])


def test_hiding_material_hides_summary_and_test_despite_links(db_client, db_session, details_data):
    data = details_data
    source = data.space(data.author, public=True)
    original = data.material(source)
    data.link(data.target, original)
    data.quiz(data.target, original)
    data.summary(original)
    db_session.add(SpaceSubscription(user_id=data.owner, space_id=source.id))
    data.target.is_public = True
    db_session.flush()
    visible = _get(db_client, data).json()
    assert visible["materials"]["total"] == 1
    assert len(visible["tests"]) == len(visible["summaries"]) == 1
    original.is_public = False
    db_session.flush()
    hidden = _get(db_client, data).json()
    assert hidden["materials"]["items"] == [] and hidden["materials"]["total"] == 0
    assert hidden["tests"] == hidden["summaries"] == []


def test_details_only_read_metadata_with_constant_query_count(db_client, db_session, details_data, monkeypatch):
    data = details_data

    def forbidden(*args, **kwargs):
        raise AssertionError("Listing metadata must not read material files")

    monkeypatch.setattr(Path, "read_bytes", forbidden)
    statements = []

    def record(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith(("SELECT", "WITH")):
            statements.append(statement)

    engine = db_session.get_bind().engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        for count in [1, 12]:
            for _ in range(count):
                original = data.material(data.target)
                data.quiz(data.target, original)
                data.summary(original)
            statements.clear()
            response = _get(db_client, data, limit=100)
            assert response.status_code == 200
            assert len(statements) <= 5
    finally:
        event.remove(engine, "before_cursor_execute", record)


@pytest.mark.parametrize("operation", ["get", "execute", "scalars"])
def test_database_errors_are_rolled_back_and_sanitized(db_client, db_session, details_data, monkeypatch, operation):
    def fail(*args, **kwargs):
        raise SQLAlchemyError("internal-database-details-not-for-response")

    rollback = Mock(wraps=db_session.rollback)
    monkeypatch.setattr(db_session, "rollback", rollback)
    monkeypatch.setattr(db_session, operation, fail)
    response = _get(db_client, details_data)
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось получить пространство"}
    rollback.assert_called_once_with()
