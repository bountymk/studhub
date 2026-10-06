import uuid

import pytest

from app.models import Subject
from tests.conftest import auth_header, make_token


@pytest.fixture
def subject_id(db_session):
    # временный предмет внутри транзакции теста, после теста откатится
    subject = Subject(name=f"test-subject-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    return str(subject.id)


def test_spaces_require_auth(db_client, subject_id):
    assert db_client.get("/spaces").status_code == 401
    resp = db_client.post("/spaces", json={"subject_id": subject_id, "title": "x"})
    assert resp.status_code == 401


def test_create_space_uses_user_from_token(db_client, subject_id):
    user_id = uuid.uuid4()
    resp = db_client.post(
        "/spaces",
        json={"subject_id": subject_id, "title": "Матан"},
        headers=auth_header(make_token(user_id)),
    )
    assert resp.status_code == 201
    assert resp.json()["user_id"] == str(user_id)


def test_user_id_in_body_is_ignored(db_client, subject_id):
    owner, other = uuid.uuid4(), uuid.uuid4()
    resp = db_client.post(
        "/spaces",
        json={"subject_id": subject_id, "title": "Попытка", "user_id": str(other)},
        headers=auth_header(make_token(owner)),
    )
    assert resp.status_code == 201
    assert resp.json()["user_id"] == str(owner)


def test_users_see_only_their_spaces(db_client, subject_id):
    alice, bob = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    db_client.post("/spaces", json={"subject_id": subject_id, "title": "Alice 1"}, headers=auth_header(alice))
    db_client.post("/spaces", json={"subject_id": subject_id, "title": "Alice 2"}, headers=auth_header(alice))
    db_client.post("/spaces", json={"subject_id": subject_id, "title": "Bob 1"}, headers=auth_header(bob))

    alice_titles = [s["title"] for s in db_client.get("/spaces", headers=auth_header(alice)).json()]
    bob_titles = [s["title"] for s in db_client.get("/spaces", headers=auth_header(bob)).json()]

    assert alice_titles == ["Alice 1", "Alice 2"]
    assert bob_titles == ["Bob 1"]


def test_unknown_subject(db_client):
    resp = db_client.post(
        "/spaces",
        json={"subject_id": str(uuid.uuid4()), "title": "x"},
        headers=auth_header(make_token()),
    )
    assert resp.status_code == 404
