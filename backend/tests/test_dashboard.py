import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import event
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from tests.conftest import auth_header, make_token

URL = "/api/v1/dashboard"


def date(day):
    return datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(days=day)


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    owner, author = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"dashboard-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def space(user=None, public=False, day=0):
        row = Space(user_id=user or owner, subject_id=subject.id, title="Space",
                    is_public=public, created_at=date(day))
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, day=1, **values):
        identifier = uuid.uuid4()
        row = Material(is_public=source.is_public, id=identifier, user_id=source.user_id, subject_id=subject.id,
                       space_id=source.id, title=f"Material-{identifier}", file_type="txt",
                       file_url=f"/materials/{identifier}/file", created_at=date(day), **values)
        db_session.add(row)
        db_session.flush()
        return row

    def link(target, original, day=2):
        row = SpaceMaterial(space_id=target.id, material_id=original.id, created_at=date(day))
        db_session.add(row)
        db_session.flush()
        return row

    def subscribe(target, user=None, day=0):
        db_session.add(SpaceSubscription(user_id=user or owner, space_id=target.id, created_at=date(day)))
        db_session.flush()

    return SimpleNamespace(owner=owner, author=author, subject=subject, space=space,
                           material=material, link=link, subscribe=subscribe)


def dashboard(client, data, **params):
    return client.get(URL, params=params, headers=auth_header(make_token(data.owner)))


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_dashboard_requires_auth(client, token):
    assert client.get(URL, headers=auth_header(token) if token else {}).status_code == 401


def test_empty_dashboard(db_client, data):
    response = dashboard(db_client, data)
    assert response.status_code == 200
    assert response.json() == {"spaces": [], "recent_materials": []}
    assert response.headers["Cache-Control"] == "no-store"


def test_dashboard_has_own_spaces_and_public_subscriptions_only(db_client, data):
    private, public = data.space(), data.space(public=True)
    subscribed = data.space(data.author, True)
    closed = data.space(data.author)
    data.subscribe(subscribed)
    data.subscribe(closed)
    data.space(data.author, True)  # unrelated public space
    response = dashboard(db_client, data).json()
    cards = {row["id"]: row for row in response["spaces"]}
    assert set(cards) == {str(private.id), str(public.id), str(subscribed.id)}
    assert cards[str(private.id)]["is_own"] is True
    assert cards[str(subscribed.id)]["is_own"] is False
    assert all(row["subject_name"] == data.subject.name for row in cards.values())
    assert all(row["materials_count"] == 0 for row in cards.values())


def test_personal_feed_excludes_unrelated_catalog_and_private_foreign_sources(db_client, data):
    own = data.material(data.space())
    subscribed = data.space(data.author, True)
    data.subscribe(subscribed)
    followed = data.material(subscribed)
    data.material(data.space(data.author, True))
    data.material(data.space(data.author))
    result = dashboard(db_client, data).json()
    assert {row["id"] for row in result["recent_materials"]} == {str(own.id), str(followed.id)}


def test_link_counts_and_recent_feed_do_not_duplicate_original(db_client, data):
    source, target = data.space(), data.space()
    original = data.material(source)
    data.link(source, original, day=3)  # legacy self-link must not inflate counts
    data.link(target, original, day=6)
    result = dashboard(db_client, data).json()
    assert len(result["recent_materials"]) == 1
    item = result["recent_materials"][0]
    assert item["space_id"] == str(source.id)
    assert item["user_id"] == str(data.owner)
    assert datetime.fromisoformat(item["created_at"]) == date(1)
    assert datetime.fromisoformat(item["added_at"]) == date(6)
    assert all(row["materials_count"] == 1 for row in result["spaces"])


def test_public_borrowed_material_without_subscription_is_included(db_client, data):
    target = data.space()
    source = data.space(data.author, True)
    original = data.material(source)
    data.link(target, original, day=4)
    result = dashboard(db_client, data).json()
    assert [row["id"] for row in result["spaces"]] == [str(target.id)]
    assert result["spaces"][0]["materials_count"] == 1
    assert result["recent_materials"][0]["id"] == str(original.id)


def test_hiding_material_removes_counts_and_hidden_activity(db_client, db_session, data):
    target = data.space(public=True)
    source = data.space(data.author, True)
    original = data.material(source)
    data.link(target, original, day=50)
    assert dashboard(db_client, data).json()["spaces"][0]["materials_count"] == 1
    original.is_public = False
    db_session.flush()
    result = dashboard(db_client, data).json()
    assert result["recent_materials"] == []
    assert result["spaces"][0]["materials_count"] == 0
    assert datetime.fromisoformat(result["spaces"][0]["last_activity_at"]) == date(0)


def test_private_original_in_public_subscribed_space_stays_hidden(db_client, data):
    private = data.material(data.space(data.author))
    subscribed = data.space(uuid.uuid4(), True)
    data.subscribe(subscribed)
    data.link(subscribed, private, day=50)
    result = dashboard(db_client, data).json()
    assert result["recent_materials"] == []
    assert result["spaces"][0]["materials_count"] == 0


def test_closed_subscription_disappears(db_client, db_session, data):
    source = data.space(data.author, True)
    data.subscribe(source)
    data.material(source)
    assert len(dashboard(db_client, data).json()["recent_materials"]) == 1
    source.is_public = False
    db_session.flush()
    assert dashboard(db_client, data).json() == {"spaces": [], "recent_materials": []}


def test_author_keeps_access_to_private_original_in_subscribed_public_space(db_client, data):
    original = data.material(data.space())
    subscribed = data.space(data.author, True)
    data.subscribe(subscribed)
    data.link(subscribed, original, day=5)
    result = dashboard(db_client, data).json()
    assert [row["id"] for row in result["recent_materials"]] == [str(original.id)]
    assert all(row["materials_count"] == 1 for row in result["spaces"])


def test_unlink_updates_feed_and_count(db_client, data):
    original = data.material(data.space(data.author, True))
    target = data.space()
    data.link(target, original)
    assert len(dashboard(db_client, data).json()["recent_materials"]) == 1
    response = db_client.delete(f"/api/v1/spaces/{target.id}/materials/{original.id}",
                                headers=auth_header(make_token(data.owner)))
    assert response.status_code == 204
    result = dashboard(db_client, data).json()
    assert result["recent_materials"] == []
    assert result["spaces"][0]["materials_count"] == 0


def test_physical_deletion_updates_feed_and_count(db_client, data):
    original = data.material(data.space())
    assert len(dashboard(db_client, data).json()["recent_materials"]) == 1
    response = db_client.delete(f"/materials/{original.id}", headers=auth_header(make_token(data.owner)))
    assert response.status_code == 204
    result = dashboard(db_client, data).json()
    assert result["recent_materials"] == []
    assert result["spaces"][0]["materials_count"] == 0


def test_other_users_links_do_not_change_personal_added_date(db_client, data):
    original = data.material(data.space())
    data.link(data.space(data.author, True), original, day=50)
    item = dashboard(db_client, data).json()["recent_materials"][0]
    assert datetime.fromisoformat(item["added_at"]) == date(1)


def test_material_and_space_limits_are_independent(db_client, data):
    old = data.space()
    original = data.material(old)
    newest = data.space(day=20)
    result = dashboard(db_client, data, spaces_limit=1, materials_limit=1).json()
    assert [row["id"] for row in result["spaces"]] == [str(newest.id)]
    assert [row["id"] for row in result["recent_materials"]] == [str(original.id)]


def test_stable_ordering_and_limits(db_client, data):
    spaces = [data.space() for _ in range(8)]
    materials = [data.material(space) for space in spaces]
    first = dashboard(db_client, data).json()
    second = dashboard(db_client, data).json()
    assert first == second
    assert [row["id"] for row in first["spaces"]] == sorted(str(row.id) for row in spaces)[:6]
    assert [row["id"] for row in first["recent_materials"]] == sorted(str(row.id) for row in materials)[:5]
    limited = dashboard(db_client, data, spaces_limit=2, materials_limit=3).json()
    assert len(limited["spaces"]) == 2
    assert len(limited["recent_materials"]) == 3


def test_subscription_and_upload_activity_order(db_client, data):
    old = data.space()
    active = data.space()
    data.material(active, day=10)
    subscribed = data.space(data.author, True)
    data.subscribe(subscribed, day=20)
    result = dashboard(db_client, data).json()
    assert [row["id"] for row in result["spaces"]] == [str(subscribed.id), str(active.id), str(old.id)]


def test_table_fields_use_current_material_metadata(db_client, db_session, data):
    source = data.space()
    original = data.material(source, authors="Author", description="Description", page_count=12, file_size_bytes=100)
    subject = Subject(name=f"updated-dashboard-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    response = db_client.patch(f"/api/v1/materials/{original.id}",
                               json={"title": "Updated", "subject_id": str(subject.id)},
                               headers=auth_header(make_token(data.owner)))
    assert response.status_code == 200
    result = dashboard(db_client, data).json()
    item = result["recent_materials"][0]
    assert {key: item[key] for key in ["title", "authors", "subject_name", "file_type", "page_count", "file_size_bytes", "description"]} == {
        "title": "Updated", "authors": "Author", "subject_name": subject.name, "file_type": "txt",
        "page_count": 12, "file_size_bytes": 100, "description": "Description",
    }
    assert datetime.fromisoformat(item["added_at"]) == date(1)
    assert item["space_id"] == str(source.id)
    assert result["spaces"][0]["subject_name"] == data.subject.name


def test_null_metadata_stays_null_and_user_id_cannot_be_forged(db_client, data):
    own = data.material(data.space())
    data.material(data.space(data.author, True))
    result = dashboard(db_client, data, user_id=str(data.author)).json()
    assert [row["id"] for row in result["recent_materials"]] == [str(own.id)]
    assert result["recent_materials"][0]["page_count"] is None
    assert result["recent_materials"][0]["authors"] is None


@pytest.mark.parametrize("name", ["spaces_limit", "materials_limit"])
@pytest.mark.parametrize("value", [0, 101, "invalid"])
def test_invalid_limits(client, name, value):
    assert client.get(URL, params={name: value}, headers=auth_header(make_token())).status_code == 422


@pytest.mark.parametrize("fail_at", [1, 2])
def test_database_failure_is_safe(db_client, db_session, data, monkeypatch, fail_at):
    data.space()
    db_session.commit()
    execute = db_session.execute
    calls = 0

    def fail(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == fail_at:
            raise SQLAlchemyError("private-database-details")
        return execute(*args, **kwargs)

    monkeypatch.setattr(db_session, "execute", fail)
    response = dashboard(db_client, data)
    assert response.status_code == 503
    assert "private-database-details" not in response.text


def test_dashboard_uses_two_queries_and_never_opens_files(db_client, db_session, data, monkeypatch):
    for _ in range(15):
        data.material(data.space())

    def forbidden(*args, **kwargs):
        pytest.fail("Dashboard must not read files")

    monkeypatch.setattr(Path, "open", forbidden)
    statements = []

    def record(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith(("SELECT", "WITH")):
            statements.append(statement)

    engine = db_session.get_bind().engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        assert dashboard(db_client, data).status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", record)
    assert len(statements) == 2


def test_dashboard_is_documented(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][URL]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert set(operation["responses"]) >= {"200", "401", "422", "503"}
    fields = schema["components"]["schemas"]["DashboardMaterialRead"]["properties"]
    assert set(fields) >= {"title", "authors", "subject_name", "file_type", "added_at", "page_count", "file_size_bytes", "description"}
