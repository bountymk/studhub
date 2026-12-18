import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.api import subscriptions
from app.models import Space, SpaceSubscription, Subject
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


def test_subscription_unique_constraint_handles_a_racing_request(db_client, db_session, subject_id, author_id, monkeypatch):
    space_id = _make_space(db_session, subject_id, author_id)
    user_id = uuid.uuid4()
    db_session.add(SpaceSubscription(user_id=user_id, space_id=uuid.UUID(space_id)))
    db_session.commit()
    # The pre-check misses the other request; the actual PostgreSQL UNIQUE rejects the insert.
    monkeypatch.setattr(subscriptions, "_get_subscription", lambda *args: None)
    response = db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(make_token(user_id)))
    assert response.status_code == 409
    rows = db_session.scalars(select(SpaceSubscription).where(
        SpaceSubscription.space_id == uuid.UUID(space_id), SpaceSubscription.user_id == user_id,
    )).all()
    assert len(rows) == 1


def test_subscription_deleted_target_is_not_a_duplicate(db_client, db_session, subject_id, author_id, monkeypatch):
    space_id = _make_space(db_session, subject_id, author_id)
    db_session.commit()

    def remove_after_access_check(*args):
        db_session.delete(db_session.get(Space, uuid.UUID(space_id)))
        db_session.flush()
        return None

    # Exercise a real FK violation after the endpoint has already checked the target.
    monkeypatch.setattr(subscriptions, "_get_subscription", remove_after_access_check)
    response = db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(make_token()))
    assert response.status_code == 404
    assert response.json()["detail"] == "Пространство не найдено"
    assert db_session.get(Space, uuid.UUID(space_id)) is not None  # rollback restored the test deletion
    assert db_session.scalar(select(SpaceSubscription.id).where(SpaceSubscription.space_id == uuid.UUID(space_id))) is None


@pytest.mark.parametrize("stage", ["get", "flush", "commit"])
@pytest.mark.parametrize("constraint", [None, "space_subscription_pkey", "unrelated_unique"])
def test_subscription_database_failures_are_sanitized_and_rolled_back(
    db_client, db_session, subject_id, author_id, monkeypatch, stage, constraint,
):
    space_id = _make_space(db_session, subject_id, author_id)
    db_session.commit()
    error = SQLAlchemyError("private-database-details") if constraint is None else IntegrityError(
        "private-sql", {}, SimpleNamespace(
            pgcode="23505", diag=SimpleNamespace(constraint_name=constraint),
        ),
    )

    def fail(*args, **kwargs):
        raise error

    with monkeypatch.context() as patch:
        patch.setattr(db_session, stage, fail)
        response = db_client.post(f"/spaces/{space_id}/subscription", headers=auth_header(make_token()))
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось подписаться на пространство"}
    assert "private-" not in response.text
    assert db_session.scalar(select(SpaceSubscription.id).where(SpaceSubscription.space_id == uuid.UUID(space_id))) is None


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
