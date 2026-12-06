import base64
import json
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from sqlalchemy import event, select
from sqlalchemy.exc import SQLAlchemyError

from tests.conftest import auth_header, make_token

URL = "/api/v1/users/me/materials"
NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


@pytest.fixture
def data(db_session):
    owner, other = uuid.uuid4(), uuid.uuid4()
    subjects = [Subject(name=f"my-materials-{uuid.uuid4()}") for _ in range(2)]
    db_session.add_all(subjects)
    db_session.flush()

    def space(user=None, public=False):
        row = Space(
            user_id=user or owner, subject_id=subjects[0].id, title="Source", is_public=public
        )
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, *, day=0, **values):
        identifier = uuid.uuid4()
        fields = dict(
            id=identifier,
            user_id=source.user_id,
            is_public=source.is_public,
            space_id=source.id,
            subject_id=source.subject_id,
            title="Учебник",
            file_type="txt",
            file_url=f"/materials/{identifier}/file",
            created_at=NOW + timedelta(days=day),
        )
        fields.update(values)
        row = Material(**fields)
        db_session.add(row)
        db_session.flush()
        return row

    return SimpleNamespace(
        owner=owner, other=other, subjects=subjects, space=space, material=material
    )


def listing(client, data, **params):
    return client.get(URL, params=params, headers=auth_header(make_token(data.owner)))


def identifiers(response):
    assert response.status_code == 200, response.text
    return [row["id"] for row in response.json()["items"]]


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_authentication_required(client, token):
    assert client.get(URL, headers=auth_header(token) if token else {}).status_code == 401


def test_empty_collection_and_cache_control(db_client, data):
    response = listing(db_client, data)
    assert response.status_code == 200
    assert response.json() == {"items": [], "next_cursor": None, "has_more": False, "limit": 20}
    assert response.headers["Cache-Control"] == "no-store"


def test_only_uploaded_originals_not_foreign_catalog_subscriptions_or_links(
    db_client, db_session, data
):
    own_space = data.space()
    own = data.material(own_space)
    public = data.space(data.other, True)
    foreign = data.material(public)
    data.material(data.space(data.other))
    target = data.space()
    db_session.add_all(
        [
            SpaceMaterial(space_id=target.id, material_id=own.id),
            SpaceMaterial(space_id=own_space.id, material_id=own.id),
            SpaceMaterial(space_id=target.id, material_id=foreign.id),
            SpaceSubscription(user_id=data.owner, space_id=public.id),
        ]
    )
    db_session.flush()
    response = listing(db_client, data)
    assert identifiers(response) == [str(own.id)]
    assert response.json()["items"][0]["user_id"] == str(data.owner)


@pytest.mark.parametrize("privacy", ["all", "public", "private"])
def test_privacy_follows_material_flag(db_client, data, privacy):
    private = data.material(data.space())
    public = data.material(data.space(public=True))
    data.material(data.space(data.other, True))
    response = listing(db_client, data, privacy=privacy)
    expected = {
        "all": {str(private.id), str(public.id)},
        "public": {str(public.id)},
        "private": {str(private.id)},
    }
    assert set(identifiers(response)) == expected[privacy]
    for row in response.json()["items"]:
        assert row["is_public"] == (row["id"] == str(public.id))


def test_privacy_change_is_visible_without_reupload(db_client, db_session, data):
    source = data.space(public=True)
    item = data.material(source)
    assert identifiers(listing(db_client, data, privacy="public")) == [str(item.id)]
    item.is_public = False
    db_session.flush()
    assert identifiers(listing(db_client, data, privacy="public")) == []
    assert identifiers(listing(db_client, data, privacy="private")) == [str(item.id)]


def test_subject_filter_uses_material_subject_not_space_subject(db_client, data):
    source = data.space()
    wanted = data.material(source, subject_id=data.subjects[1].id)
    data.material(source)
    assert identifiers(listing(db_client, data, subject_id=str(data.subjects[1].id))) == [
        str(wanted.id)
    ]
    assert identifiers(listing(db_client, data, subject_id=str(uuid.uuid4()))) == []


@pytest.mark.parametrize("search", ["уЧеБнИк", "  Учебник  ", "иванов", "опИСАние"])
def test_case_insensitive_search_across_metadata(db_client, data, search):
    wanted = data.material(data.space(), authors="Иванов", description="Описание материала")
    data.material(data.space(), title="Другое", authors=None, description=None)
    data.material(data.space(data.other, True), authors="Иванов", description="Описание материала")
    assert identifiers(listing(db_client, data, search=search)) == [str(wanted.id)]


@pytest.mark.parametrize(
    "search", ["%", "_", "/", "\\", "' OR 1=1 --", "UNION SELECT", "<script>alert('xss')</script>"]
)
def test_search_treats_wildcards_and_injections_as_literal_data(db_client, data, search):
    wanted = data.material(data.space(), title=f"Prefix {search} suffix")
    data.material(data.space(), title="Unrelated title")
    data.material(data.space(data.other, True), title=f"Prefix {search} suffix")
    assert identifiers(listing(db_client, data, search=search)) == [str(wanted.id)]


def test_filters_are_combined(db_client, data):
    source = data.space(public=True)
    wanted = data.material(source, title="Target", subject_id=data.subjects[1].id)
    data.material(source, title="Other", subject_id=data.subjects[1].id)
    data.material(source, title="Target")
    data.material(data.space(), title="Target", subject_id=data.subjects[1].id)
    result = listing(
        db_client, data, search="target", privacy="public", subject_id=str(data.subjects[1].id)
    )
    assert identifiers(result) == [str(wanted.id)]


def test_filters_stay_active_on_following_pages(db_client, data):
    source = data.space(public=True)
    private = data.space()
    wanted = []
    for day in range(3):
        wanted.append(
            data.material(source, day=day, title="Target", subject_id=data.subjects[1].id)
        )
        data.material(source, day=day, title="Other", subject_id=data.subjects[1].id)
        data.material(private, day=day, title="Target", subject_id=data.subjects[1].id)
        data.material(source, day=day, title="Target")
    params = dict(search="target", privacy="public", subject_id=str(data.subjects[1].id), limit=2)
    first = listing(db_client, data, **params)
    second = listing(db_client, data, cursor=first.json()["next_cursor"], **params)
    assert identifiers(first) + identifiers(second) == [str(row.id) for row in reversed(wanted)]
    assert second.json()["next_cursor"] is None


@pytest.mark.parametrize("limit", [1, 2, 7, 100])
def test_cursor_walk_has_no_gaps_or_duplicates_with_equal_timestamps(db_client, data, limit):
    source = data.space()
    items = [data.material(source, day=i // 3) for i in range(7)]
    expected = sorted(items, key=lambda row: (row.created_at, row.id.int), reverse=True)
    received, cursor = [], None
    for _ in range(10):
        response = listing(db_client, data, limit=limit, **({"cursor": cursor} if cursor else {}))
        received.extend(identifiers(response))
        body = response.json()
        assert body["limit"] == limit
        assert body["has_more"] == (body["next_cursor"] is not None)
        cursor = body["next_cursor"]
        if cursor is None:
            break
    else:
        pytest.fail("Pagination never reached the final page")
    assert received == [str(row.id) for row in expected]
    assert len(set(received)) == 7


def test_cursor_survives_anchor_deletion_and_page_size_change(db_client, db_session, data):
    source = data.space()
    items = [data.material(source, day=i) for i in range(5)]
    first = listing(db_client, data, limit=1).json()
    db_session.delete(items[-1])
    db_session.flush()
    data.material(source, day=20)  # newer uploads belong to a refreshed first page
    second = listing(db_client, data, limit=4, cursor=first["next_cursor"])
    assert identifiers(second) == [str(row.id) for row in reversed(items[:-1])]
    assert second.json()["next_cursor"] is None


@pytest.mark.parametrize(
    "changed",
    [
        {"privacy": "private"},
        {"search": "Учебник"},
        {"subject_id": str(uuid.uuid4())},
    ],
)
def test_cursor_cannot_be_reused_after_filter_change(db_client, data, changed):
    source = data.space()
    for _ in range(2):
        data.material(source)
    cursor = listing(db_client, data, limit=1).json()["next_cursor"]
    assert listing(db_client, data, cursor=cursor, **changed).status_code == 422


def test_foreign_cursor_does_not_expose_owner_materials(db_client, data):
    source = data.space()
    for _ in range(2):
        data.material(source)
    cursor = listing(db_client, data, limit=1).json()["next_cursor"]
    response = db_client.get(
        URL, params={"cursor": cursor}, headers=auth_header(make_token(data.other))
    )
    assert response.status_code == 422
    assert "Учебник" not in response.text


def test_forged_position_never_bypasses_owner_or_privacy_filters(db_client, data):
    source = data.space(public=True)
    own = [data.material(source, day=day) for day in range(2)]
    data.material(data.space(), day=4)
    foreign = data.material(data.space(data.other, True), day=5)
    token = listing(db_client, data, limit=1, privacy="public").json()["next_cursor"]
    payload = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    payload.update(created_at="2099-01-01T00:00:00Z", material_id=str(foreign.id))
    token = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    response = listing(db_client, data, privacy="public", cursor=token)
    assert identifiers(response) == [str(row.id) for row in reversed(own)]


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"limit": "abc"},
        {"privacy": "hidden"},
        {"subject_id": "invalid"},
        {"search": ""},
        {"search": "   "},
        {"search": "a" * 201},
        {"cursor": ""},
        {"cursor": "%"},
        {"cursor": "a"},
        {"cursor": "x" * 513},
        {"cursor": base64.urlsafe_b64encode(b"not-json").decode().rstrip("=")},
        {"cursor": base64.urlsafe_b64encode(b"\xff").decode().rstrip("=")},
    ],
)
def test_invalid_parameters_return_422(db_client, data, params):
    assert listing(db_client, data, **params).status_code == 422


@pytest.mark.parametrize(
    "change",
    [
        {"version": 2},
        {"material_id": "invalid"},
        {"created_at": "2026-01-01T00:00:00"},
        {"scope": "bad"},
        {"extra": "ignored?"},
    ],
)
def test_cursor_payload_is_validated(db_client, data, change):
    source = data.space()
    for _ in range(2):
        data.material(source)
    token = listing(db_client, data, limit=1).json()["next_cursor"]
    payload = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    payload.update(change)
    token = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    assert listing(db_client, data, cursor=token).status_code == 422


def test_page_is_one_query_and_never_reads_uploaded_files(db_client, db_session, data, monkeypatch):
    source = data.space()
    for _ in range(3):
        data.material(source)
    db_session.commit()
    owner = data.owner
    statements = []

    def record(conn, cur, statement, params, context, many):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    def forbidden(*args, **kwargs):
        pytest.fail("Listing must not read uploaded files")

    from pathlib import Path

    monkeypatch.setattr(Path, "read_bytes", forbidden)
    monkeypatch.setattr(Path, "open", forbidden)
    engine = db_session.get_bind().engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        response = db_client.get(URL, params={"limit": 1}, headers=auth_header(make_token(owner)))
        assert len(identifiers(response)) == 1
        assert len(statements) == 1
        assert "OFFSET" not in statements[0].upper()
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_database_failure_returns_safe_503_and_rolls_back(db_client, db_session, data, monkeypatch):
    item = data.material(data.space())
    identifier = item.id
    db_session.commit()
    rollback = db_session.rollback
    calls = []

    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    def rollback_spy():
        calls.append(True)
        rollback()

    monkeypatch.setattr(db_session, "execute", fail)
    monkeypatch.setattr(db_session, "rollback", rollback_spy)
    response = listing(db_client, data)
    assert response.status_code == 503
    assert "private-database-details" not in response.text
    assert calls == [True]
    monkeypatch.undo()
    assert db_session.scalar(select(Material.id).where(Material.id == identifier)) == identifier


def test_openapi_documents_filters_cursor_and_authorization(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][URL]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    parameters = {row["name"] for row in operation["parameters"]}
    assert parameters == {"search", "privacy", "subject_id", "limit", "cursor"}
    assert {"200", "401", "422", "503"} <= set(operation["responses"])
    page = schema["components"]["schemas"]["MyMaterialsPage"]["properties"]
    assert set(page) == {"items", "next_cursor", "has_more", "limit"}
