import uuid

import pytest

from app.models import Space, Subject
from tests.conftest import auth_header, make_token


@pytest.fixture
def subject_id(db_session):
    # временный предмет внутри транзакции теста, после теста откатится
    subject = Subject(name=f"test-subject-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    return subject.id


@pytest.fixture
def author_id():
    return uuid.uuid4()


def _make_space(db_session, subject_id, user_id, *, is_public=True):
    space = Space(user_id=user_id, subject_id=subject_id, title="Матан", is_public=is_public)
    db_session.add(space)
    db_session.flush()
    return str(space.id)


def _subscribed_ids(client, token):
    resp = client.get("/spaces/subscribed", headers=auth_header(token))
    assert resp.status_code == 200
    return {s["id"] for s in resp.json()}


def test_subscriptions_require_auth(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    assert db_client.get("/spaces/subscribed").status_code == 401
    assert db_client.post(f"/spaces/{space_id}/subscription").status_code == 401
    assert db_client.delete(f"/spaces/{space_id}/subscription").status_code == 401


def test_subscribe_to_public_space(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    reader_id = uuid.uuid4()
    reader = make_token(reader_id)

    resp = db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(reader))
    assert resp.status_code == 201
    assert resp.json()["space_id"] == space_id
    assert resp.json()["user_id"] == str(reader_id)
    assert space_id in _subscribed_ids(db_client, reader)


def test_subscribe_to_private_unknown_or_own_space(db_client, db_session, subject_id, author_id):
    private_id = _make_space(db_session, subject_id, author_id, is_public=False)
    own_id = _make_space(db_session, subject_id, author_id)
    reader = make_token(uuid.uuid4())

    assert db_client.post(f"/spaces/{private_id}/subscription", headers=auth_header(reader)).status_code == 404
    assert db_client.post(f"/spaces/{uuid.uuid4()}/subscription", headers=auth_header(reader)).status_code == 404
    resp = db_client.post(f"/spaces/{own_id}/subscription", headers=auth_header(make_token(author_id)))
    assert resp.status_code == 400


def test_repeat_subscription_conflict(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    reader = make_token(uuid.uuid4())

    assert db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(reader)).status_code == 201
    assert db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(reader)).status_code == 409


def test_unsubscribe(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    reader = make_token(uuid.uuid4())
    db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(reader))

    resp = db_client.delete(f"/spaces/{space_id}/subscription", headers=auth_header(reader))
    assert resp.status_code == 204
    assert space_id not in _subscribed_ids(db_client, reader)
    assert db_client.delete(f"/spaces/{space_id}/subscription", headers=auth_header(reader)).status_code == 404


def test_subscriptions_are_private_to_user(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    alice, bob = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(alice))

    assert space_id not in _subscribed_ids(db_client, bob)
    # чужую подписку удалить нельзя
    assert db_client.delete(f"/spaces/{space_id}/subscription", headers=auth_header(bob)).status_code == 404
    assert space_id in _subscribed_ids(db_client, alice)


def test_space_made_private_disappears_from_list(db_client, db_session, subject_id, author_id):
    space_id = _make_space(db_session, subject_id, author_id)
    reader = make_token(uuid.uuid4())
    db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(reader))

    author = make_token(author_id)
    resp = db_client.patch(f"/spaces/{space_id}", json={"is_public": False}, headers=auth_header(author))
    assert resp.status_code == 200
    assert space_id not in _subscribed_ids(db_client, reader)
