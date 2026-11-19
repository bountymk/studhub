import uuid
from types import SimpleNamespace
from urllib.parse import quote

import pytest
from sqlalchemy import event, func, select

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from tests.conftest import auth_header, make_token


@pytest.fixture
def security_data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    alice, bob = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"security-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def space(owner, *, public=False):
        row = Space(user_id=owner, subject_id=subject.id, title="Security test space", is_public=public)
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, *, title="Security test material"):
        identifier = uuid.uuid4()
        row = Material(
            id=identifier, space_id=source.id, user_id=source.user_id,
            subject_id=source.subject_id, title=title, file_type="txt",
            file_url=f"/materials/{identifier}/file",
        )
        db_session.add(row)
        db_session.flush()
        (tmp_path / f"{identifier}.txt").write_bytes(f"Test file {identifier}".encode())
        return row

    own, foreign = space(alice), space(bob)
    return SimpleNamespace(
        alice=alice, bob=bob, own=own, foreign=foreign, subject=subject,
        own_material=material(own), foreign_material=material(foreign),
        space=space, material=material, directory=tmp_path,
    )


@pytest.fixture
def recorded_sql(db_session):
    connection = db_session.connection()
    statements = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append((statement, parameters))

    event.listen(connection, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(connection, "before_cursor_execute", record)


def _snapshot(row):
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}


def _parameter_values(statements):
    for _, parameters in statements:
        yield from (parameters.values() if isinstance(parameters, dict) else parameters)


@pytest.mark.parametrize("public", [False, True])
@pytest.mark.parametrize("operation", ["get", "patch", "delete", "upload", "add_material"])
def test_forged_owner_cannot_access_foreign_space_or_change_its_data(
    db_client, db_session, security_data, public, operation,
):
    data = security_data
    data.foreign.is_public = public
    if public:
        db_session.add(SpaceSubscription(user_id=data.alice, space_id=data.foreign.id))
    db_session.flush()
    space_id, material_id = data.foreign.id, data.foreign_material.id
    before_space, before_material = _snapshot(data.foreign), _snapshot(data.foreign_material)
    files = {path.name: path.read_bytes() for path in data.directory.iterdir()}
    headers = {**auth_header(make_token(data.alice)), "X-User-ID": str(data.bob)}
    forged = {"user_id": str(data.bob), "owner_id": str(data.bob)}

    def attack(identifier):
        url = f"/spaces/{identifier}"
        if operation == "get":
            return db_client.get(url, headers=headers, params=forged)
        if operation == "patch":
            return db_client.patch(url, headers=headers, params=forged, json={
                **forged, "title": "Unauthorized change", "is_public": not public,
            })
        if operation == "delete":
            return db_client.delete(url, headers=headers, params=forged)
        if operation == "upload":
            return db_client.post(url + "/materials", headers=headers, params=forged,
                                  data=forged, files={"file": ("attack.txt", b"Unauthorized upload")})
        return db_client.post(
            url + f"/materials/{data.own_material.id}", headers=headers, params=forged, json=forged,
        )

    for identifier in [space_id, uuid.uuid4()]:
        response = attack(identifier)
        assert response.status_code == 404
        assert response.json() == {"detail": "Пространство не найдено"}
    db_session.expire_all()
    assert _snapshot(db_session.get(Space, space_id)) == before_space
    assert _snapshot(db_session.get(Material, material_id)) == before_material
    assert db_session.scalar(select(func.count()).select_from(Material).where(Material.space_id == space_id)) == 1
    assert db_session.scalar(select(func.count()).select_from(SpaceMaterial).where(SpaceMaterial.space_id == space_id)) == 0
    assert {path.name: path.read_bytes() for path in data.directory.iterdir()} == files


@pytest.mark.parametrize("operation", ["create", "patch"])
def test_mass_assignment_cannot_set_or_transfer_ownership(db_client, db_session, security_data, operation):
    data = security_data
    original_id, original_created_at = data.own.id, data.own.created_at
    payload = {
        "title": "Legitimate title", "subject_id": str(data.subject.id),
        "user_id": str(data.bob), "owner_id": str(data.bob),
        "id": str(data.foreign.id), "created_at": "2000-01-01T00:00:00Z",
    }
    headers = auth_header(make_token(data.alice))
    response = (
        db_client.post("/spaces", json=payload, headers=headers)
        if operation == "create"
        else db_client.patch(f"/spaces/{original_id}", json=payload, headers=headers)
    )
    assert response.status_code == (201 if operation == "create" else 200)
    row = response.json()
    assert row["user_id"] == str(data.alice) and row["id"] != str(data.foreign.id)
    assert row["title"] == payload["title"]
    if operation == "patch":
        db_session.expire_all()
        saved = db_session.get(Space, original_id)
        assert saved.user_id == data.alice and saved.created_at == original_created_at


def test_space_owner_cannot_unsubscribe_another_user_by_spoofing_user_id(db_client, db_session, security_data):
    data = security_data
    data.own.is_public = True
    subscription = SpaceSubscription(user_id=data.bob, space_id=data.own.id)
    db_session.add(subscription)
    db_session.flush()
    identifier = subscription.id
    response = db_client.delete(
        f"/spaces/{data.own.id}/subscription",
        headers=auth_header(make_token(data.alice)), params={"user_id": str(data.bob)},
    )
    assert response.status_code == 404
    db_session.expire_all()
    assert db_session.get(SpaceSubscription, identifier).user_id == data.bob


def test_space_lookup_binds_both_id_and_authenticated_user(db_client, security_data, recorded_sql):
    data = security_data
    for identifier, expected_status in [(data.own.id, 200), (data.foreign.id, 404)]:
        recorded_sql.clear()
        response = db_client.get(f"/spaces/{identifier}", headers=auth_header(make_token(data.alice)))
        assert response.status_code == expected_status
        lookups = [(sql, parameters) for sql, parameters in recorded_sql if "FROM space" in sql]
        assert lookups
        bound = {str(value) for value in _parameter_values(lookups)}
        assert str(identifier) in bound and str(data.alice) in bound
        assert all(str(identifier) not in sql and str(data.alice) not in sql for sql, _ in lookups)


@pytest.mark.parametrize("payload", ["' OR TRUE --", "' UNION SELECT NULL --", "O'Reilly; SELECT 12345 --"])
def test_sql_like_titles_remain_bound_data_and_do_not_modify_other_spaces(
    db_client, db_session, security_data, recorded_sql, payload,
):
    data = security_data
    identifier = data.own.id
    foreign_before = _snapshot(data.foreign)
    headers = auth_header(make_token(data.alice))
    recorded_sql.clear()
    response = db_client.patch(f"/spaces/{identifier}", headers=headers, json={"title": payload})
    assert response.status_code == 200 and response.json()["title"] == payload
    changes = [(sql, parameters) for sql, parameters in recorded_sql if sql.lstrip().startswith("UPDATE")]
    assert changes and all(payload not in sql for sql, _ in changes)
    assert payload in list(_parameter_values(changes))
    assert db_client.get(f"/spaces/{identifier}", headers=headers).json()["title"] == payload
    db_session.expire_all()
    assert _snapshot(db_session.get(Space, data.foreign.id)) == foreign_before


def test_stored_sql_like_material_fields_stay_data_during_upload_and_search(
    db_client, db_session, security_data, recorded_sql,
):
    data = security_data
    data.own.is_public = True
    db_session.flush()
    payload = f"security-{uuid.uuid4()}' OR TRUE --"
    content = f"Unique test contents {uuid.uuid4()}".encode()
    headers = auth_header(make_token(data.alice))
    recorded_sql.clear()
    uploaded = db_client.post(
        f"/spaces/{data.own.id}/materials", headers=headers,
        data={"title": payload, "authors": payload, "description": payload},
        files={"file": ("literal.txt", content)},
    )
    assert uploaded.status_code == 201
    assert all(uploaded.json()[field] == payload for field in ["title", "authors", "description"])
    assert all(payload not in sql for sql, _ in recorded_sql)
    assert payload in list(_parameter_values(recorded_sql))
    # Такой же текст приватного автора не должен попасть в результат поиска.
    private = data.material(data.foreign, title=payload)
    recorded_sql.clear()
    response = db_client.get("/api/v1/materials", headers=headers, params={
        "search": payload, "subject_id": str(data.subject.id),
    })
    assert response.status_code == 200
    page = response.json()
    assert page["total"] == 1 and [row["id"] for row in page["items"]] == [uploaded.json()["id"]]
    assert all(payload not in sql for sql, _ in recorded_sql)
    assert any(payload in str(value) for value in _parameter_values(recorded_sql))
    assert db_client.get(uploaded.json()["file_url"], headers=headers).content == content
    assert db_session.get(Material, private.id) is not None


@pytest.mark.parametrize("field", ["space_path", "material_path", "space_id", "subject_id", "sort", "limit", "offset"])
def test_injection_attempts_in_identifiers_and_query_structure_are_rejected_before_sql(
    db_client, security_data, recorded_sql, field,
):
    data = security_data
    payload = "1' OR TRUE --"
    url, params, method = "/api/v1/materials", {}, "GET"
    if field == "space_path":
        url = "/spaces/" + quote(payload, safe="")
    elif field == "material_path":
        url = f"/spaces/{data.own.id}/materials/" + quote(payload, safe="")
        method = "POST"
    else:
        params[field] = payload
    recorded_sql.clear()
    response = db_client.request(method, url, params=params, headers=auth_header(make_token(data.alice)))
    assert response.status_code == 422
    assert recorded_sql == []
