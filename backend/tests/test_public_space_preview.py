import uuid
from copy import deepcopy
from pathlib import Path
from unittest.mock import Mock

import pytest
from app.models import SpaceMaterial, SpaceSubscription, SpaceSummary
from sqlalchemy import event, func, select
from sqlalchemy.exc import SQLAlchemyError

from tests import test_tests_api as quiz_fixtures
from tests.conftest import auth_header, make_token
from tests.test_space_details import details_data as details_data
from tests.test_summaries import _post
from tests.test_summaries import ml_stub as ml_stub
from tests.test_summaries import summary_data as summary_data

quiz_data = quiz_fixtures.data
quiz_ml_stub = quiz_fixtures.ml
PATH = "/api/v1/spaces/public/{space_id}/preview"


def preview(client, data, user=None, **params):
    return client.get(
        PATH.format(space_id=data.target.id),
        params=params,
        headers=auth_header(make_token(user or data.owner)),
    )


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_preview_requires_authentication(client, token):
    response = client.get(
        PATH.format(space_id=uuid.uuid4()),
        headers=auth_header(token) if token else {},
    )
    assert response.status_code == 401


@pytest.mark.parametrize("owner", [True, False])
def test_public_metadata_is_readable_without_subscription(
    db_client, db_session, details_data, owner
):
    data = details_data
    data.target.is_public = True
    db_session.flush()
    response = preview(db_client, data, data.owner if owner else data.author)
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(data.target.id)
    assert body["title"] == data.target.title
    assert body["subject_id"] == str(data.subject.id)
    assert body["user_id"] == str(data.owner)
    assert body["is_public"] is True
    assert body["created_at"]
    assert body["materials"] == {"items": [], "total": 0, "limit": 10, "offset": 0}
    assert body["tests"] == body["summaries"] == []
    assert body["summary_status"] == "not_generated"
    assert body["space_summary"] is None
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize("owner", [True, False])
def test_private_space_is_404_even_for_owner(db_client, details_data, owner):
    data = details_data
    user = data.owner if owner else data.author
    response = preview(db_client, data, user, user_id=str(data.owner))
    missing = db_client.get(
        PATH.format(space_id=uuid.uuid4()), headers=auth_header(make_token(user))
    )
    assert response.status_code == missing.status_code == 404
    assert response.json() == missing.json() == {"detail": "Пространство не найдено"}
    assert data.target.title not in response.text


def test_closing_space_revokes_preview_for_owner_and_subscriber(
    db_client, db_session, details_data
):
    data = details_data
    data.target.is_public = True
    db_session.add(SpaceSubscription(user_id=data.author, space_id=data.target.id))
    db_session.flush()
    assert preview(db_client, data, data.author).status_code == 200
    data.target.is_public = False
    db_session.flush()
    for user in (data.owner, data.author):
        assert preview(db_client, data, user).status_code == 404
    # Existing owner-only and owner/public routes retain their previous contract.
    headers = auth_header(make_token(data.owner))
    assert db_client.get(f"/spaces/{data.target.id}", headers=headers).status_code == 200
    legacy = db_client.get(f"/spaces/{data.target.id}/preview", headers=headers)
    assert legacy.status_code == 200 and "summary_status" not in legacy.json()


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": -1},
        {"limit": 101},
        {"limit": "bad"},
        {"offset": -1},
        {"offset": "bad"},
    ],
)
def test_pagination_validation(db_client, details_data, params):
    assert preview(db_client, details_data, **params).status_code == 422


def test_invalid_uuid_is_422(client):
    response = client.get(PATH.format(space_id="invalid"), headers=auth_header(make_token()))
    assert response.status_code == 422


@pytest.mark.parametrize("method", ["POST", "PATCH", "DELETE"])
def test_preview_route_is_read_only(client, method):
    response = client.request(
        method, PATH.format(space_id=uuid.uuid4()), headers=auth_header(make_token())
    )
    assert response.status_code == 405


def test_attached_materials_are_deduplicated_paginated_and_permission_checked(
    db_client,
    db_session,
    details_data,
):
    data = details_data
    data.target.is_public = True
    original = data.material(data.target)
    public = data.material(data.space(public=True))
    private = data.material(data.space())
    for material in (original, public, private):
        data.link(data.target, material)
        data.summary(material)
    db_session.flush()
    response = preview(db_client, data, data.author)
    assert response.status_code == 200
    assert {row["id"] for row in response.json()["materials"]["items"]} == {
        str(original.id),
        str(public.id),
    }
    assert response.json()["materials"]["total"] == 2
    assert {row["material_id"] for row in response.json()["summaries"]} == {
        str(original.id),
        str(public.id),
    }
    assert str(private.id) not in response.text
    ids = sorted([str(original.id), str(public.id)])
    for offset in (0, 1, 100):
        body = preview(db_client, data, data.author, limit=1, offset=offset).json()
        assert [row["id"] for row in body["materials"]["items"]] == ids[offset : offset + 1]
        assert body["materials"]["total"] == 2
        assert len(body["summaries"]) == 2


def test_only_ready_tests_are_returned_without_answer_keys(
    db_client, db_session, quiz_data, quiz_ml_stub
):
    data = quiz_data
    data.target.is_public = True
    data.original.is_public = True
    test = quiz_fixtures.generated(db_client, data)
    legacy = quiz_fixtures.Quiz(
        space_id=data.target.id, material_id=data.original.id, title="No questions"
    )
    db_session.add(legacy)
    db_session.flush()
    response = preview(db_client, data, data.other, limit=1, offset=100)
    assert response.status_code == 200
    assert response.json()["materials"]["items"] == []
    tests = response.json()["tests"]
    assert [row["id"] for row in tests] == [test["id"]]
    assert tests[0]["questions_count"] == 5
    assert tests[0]["difficulty"] == "medium"
    for secret in (
        "correct_answer_ids",
        "correct_pairs",
        "Private explanation",
        "Private source quote",
        "hidden-key",
    ):
        assert secret not in response.text
    old = db_client.get(
        f"/spaces/{data.target.id}/preview", headers=auth_header(make_token(data.owner))
    )
    assert {row["id"] for row in old.json()["tests"]} == {test["id"], str(legacy.id)}


@pytest.mark.parametrize("change", ["close", "delete"])
def test_ready_test_with_lost_foreign_source_is_hidden(
    db_client, db_session, quiz_data, quiz_ml_stub, change
):
    data = quiz_data
    data.target.is_public = True
    data.original.is_public = True
    source = data.space(data.third, public=True)
    material = data.material(source)
    data.link(data.target, material)
    generated = quiz_fixtures.start(
        db_client, data, material_ids=[str(data.original.id), str(material.id)]
    )
    assert generated.status_code == 200
    assert len(preview(db_client, data, data.other).json()["tests"]) == 1
    if change == "close":
        material.is_public = False
    else:
        db_session.delete(material)
    db_session.flush()
    response = preview(db_client, data, data.other)
    assert response.status_code == 200 and response.json()["tests"] == []
    assert generated.json()["id"] not in response.text


def test_saved_summary_is_ready_independently_of_material_page(
    db_client, db_session, summary_data, ml_stub
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    generated = _post(db_client, data)
    assert generated.status_code == 200
    response = preview(db_client, data, data.other, limit=1, offset=100)
    assert response.status_code == 200
    assert response.json()["materials"]["items"] == []
    assert response.json()["summary_status"] == "ready"
    assert response.json()["space_summary"] == generated.json()
    assert len(ml_stub.calls) == 1


@pytest.mark.parametrize("change", ["add", "delete"])
def test_changed_material_set_marks_summary_outdated(
    db_client, db_session, summary_data, ml_stub, change
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    assert _post(db_client, data).status_code == 200
    if change == "add":
        data.material(data.target, b"New synthetic lecture")
    else:
        db_session.delete(data.original)
        db_session.flush()
    response = preview(db_client, data, data.other)
    assert response.status_code == 200
    assert response.json()["summary_status"] == "outdated"
    assert response.json()["space_summary"] is None
    assert (
        db_session.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == data.target.id))
        is not None
    )
    assert len(ml_stub.calls) == 1


def test_hidden_material_hides_summary_text_and_source_identifiers(
    db_client, db_session, summary_data, ml_stub
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    source = data.space(public=True)
    material = data.material(source, b"Synthetic private source")
    data.link(data.target, material)
    assert _post(db_client, data).status_code == 200
    assert preview(db_client, data, data.other).json()["summary_status"] == "ready"
    material.is_public = False
    db_session.flush()
    response = preview(db_client, data, data.other)
    assert response.json()["summary_status"] == "outdated"
    assert response.json()["space_summary"] is None
    assert str(material.id) not in response.text


@pytest.mark.parametrize("field", ["id", "space_id", "shape"])
def test_invalid_stored_summary_returns_safe_503(
    db_client, db_session, summary_data, ml_stub, field
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    assert _post(db_client, data).status_code == 200
    row = db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == data.target.id))
    payload = deepcopy(row.payload)
    if field == "shape":
        payload = {"private": "private-stored-data"}
    else:
        payload[field] = str(uuid.uuid4())
    row.payload = payload
    db_session.flush()
    response = preview(db_client, data, data.other)
    assert response.status_code == 503
    assert "private-stored-data" not in response.text
    assert str(row.id) not in response.text


@pytest.mark.parametrize("operation", ["scalar", "execute", "scalars"])
def test_database_failure_is_sanitized_and_rolled_back(
    db_client, db_session, details_data, monkeypatch, operation
):
    data = details_data
    data.target.is_public = True
    db_session.flush()

    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    rollback = Mock(wraps=db_session.rollback)
    monkeypatch.setattr(db_session, "rollback", rollback)
    monkeypatch.setattr(db_session, operation, fail)
    response = preview(db_client, data)
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    rollback.assert_called_once_with()


def test_preview_only_reads_metadata_and_never_subscribes_or_calls_ml(
    db_client,
    db_session,
    summary_data,
    ml_stub,
    monkeypatch,
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    assert _post(db_client, data).status_code == 200
    identifier = data.target.id
    headers = auth_header(make_token(data.other))
    db_session.commit()
    before = [
        db_session.scalar(select(func.count()).select_from(table))
        for table in (SpaceSubscription, SpaceMaterial)
    ]

    def forbidden(*args, **kwargs):
        pytest.fail("Preview must not read files or invoke ML")

    monkeypatch.setattr(Path, "read_bytes", forbidden)
    monkeypatch.setattr(Path, "open", forbidden)
    monkeypatch.setattr("app.core.summary_ml._ml_client", forbidden)
    statements = []

    def record(conn, cur, statement, params, context, many):
        statements.append(statement)

    engine = db_session.get_bind().engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        for _ in range(2):
            db_session.expire_all()
            statements.clear()
            response = db_client.get(PATH.format(space_id=identifier), headers=headers)
            assert response.status_code == 200
            assert response.json()["summary_status"] == "ready"
            assert len(statements) <= 5
            assert all(sql.lstrip().upper().startswith(("SELECT", "WITH")) for sql in statements)
    finally:
        event.remove(engine, "before_cursor_execute", record)
    after = [
        db_session.scalar(select(func.count()).select_from(table))
        for table in (SpaceSubscription, SpaceMaterial)
    ]
    assert after == before
    assert len(ml_stub.calls) == 1


def test_openapi_documents_exact_route_statuses_and_authentication(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][PATH]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert "requestBody" not in operation
    parameters = {row["name"]: row for row in operation["parameters"]}
    assert set(parameters) == {"space_id", "limit", "offset"}
    assert parameters["space_id"]["schema"]["format"] == "uuid"
    assert parameters["limit"]["schema"]["default"] == 10
    assert {"200", "401", "404", "422", "503"} <= set(operation["responses"])
    properties = schema["components"]["schemas"]["PublicSpacePreviewRead"]["properties"]
    assert set(properties["summary_status"]["enum"]) == {"not_generated", "ready", "outdated"}
    assert {"materials", "tests", "summaries", "space_summary"} <= set(properties)
