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
    assert resp.json()["is_public"] is False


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

    # порядок не важен: у пространств из одной транзакции одинаковый created_at
    alice_titles = {s["title"] for s in db_client.get("/spaces", headers=auth_header(alice)).json()}
    bob_titles = {s["title"] for s in db_client.get("/spaces", headers=auth_header(bob)).json()}

    assert alice_titles == {"Alice 1", "Alice 2"}
    assert bob_titles == {"Bob 1"}


def test_unknown_subject(db_client):
    resp = db_client.post(
        "/spaces",
        json={"subject_id": str(uuid.uuid4()), "title": "x"},
        headers=auth_header(make_token()),
    )
    assert resp.status_code == 404


def _create_space(client, subject_id, token, title="Матан"):
    resp = client.post("/spaces", json={"subject_id": subject_id, "title": title}, headers=auth_header(token))
    assert resp.status_code == 201
    return resp.json()["id"]


def test_space_by_id_requires_auth(db_client, subject_id):
    space_id = _create_space(db_client, subject_id, make_token())
    assert db_client.get(f"/spaces/{space_id}").status_code == 401
    assert db_client.patch(f"/spaces/{space_id}", json={"title": "x"}).status_code == 401
    assert db_client.delete(f"/spaces/{space_id}").status_code == 401


def test_owner_gets_updates_and_deletes_space(db_client, db_session, subject_id):
    owner = make_token(uuid.uuid4())
    space_id = _create_space(db_client, subject_id, owner)

    resp = db_client.get(f"/spaces/{space_id}", headers=auth_header(owner))
    assert resp.status_code == 200
    assert resp.json()["title"] == "Матан"

    other_subject = Subject(name=f"test-subject-{uuid.uuid4()}")
    db_session.add(other_subject)
    db_session.flush()
    resp = db_client.patch(
        f"/spaces/{space_id}",
        json={"title": "Матан, 2 семестр", "subject_id": str(other_subject.id)},
        headers=auth_header(owner),
    )
    assert resp.status_code == 200
    assert resp.json()["title"] == "Матан, 2 семестр"
    assert resp.json()["subject_id"] == str(other_subject.id)

    # без subject_id меняется только название
    resp = db_client.patch(f"/spaces/{space_id}", json={"title": "Итог"}, headers=auth_header(owner))
    assert resp.status_code == 200
    assert resp.json()["subject_id"] == str(other_subject.id)

    resp = db_client.delete(f"/spaces/{space_id}", headers=auth_header(owner))
    assert resp.status_code == 204
    assert resp.content == b""
    assert db_client.get(f"/spaces/{space_id}", headers=auth_header(owner)).status_code == 404


def test_foreign_space_is_not_found(db_client, subject_id):
    owner, stranger = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    space_id = _create_space(db_client, subject_id, owner)

    assert db_client.get(f"/spaces/{space_id}", headers=auth_header(stranger)).status_code == 404
    resp = db_client.patch(f"/spaces/{space_id}", json={"title": "Взлом"}, headers=auth_header(stranger))
    assert resp.status_code == 404
    assert db_client.delete(f"/spaces/{space_id}", headers=auth_header(stranger)).status_code == 404

    # у владельца ничего не изменилось
    resp = db_client.get(f"/spaces/{space_id}", headers=auth_header(owner))
    assert resp.status_code == 200
    assert resp.json()["title"] == "Матан"


def test_unknown_space_id(db_client):
    token, missing = make_token(), uuid.uuid4()
    assert db_client.get(f"/spaces/{missing}", headers=auth_header(token)).status_code == 404
    assert db_client.patch(f"/spaces/{missing}", json={"title": "x"}, headers=auth_header(token)).status_code == 404
    assert db_client.delete(f"/spaces/{missing}", headers=auth_header(token)).status_code == 404


def test_update_validation(db_client, subject_id):
    owner = make_token(uuid.uuid4())
    space_id = _create_space(db_client, subject_id, owner)

    resp = db_client.patch(f"/spaces/{space_id}", json={"title": ""}, headers=auth_header(owner))
    assert resp.status_code == 422
    resp = db_client.patch(
        f"/spaces/{space_id}", json={"subject_id": str(uuid.uuid4())}, headers=auth_header(owner)
    )
    assert resp.status_code == 404


def test_is_public_can_be_set_and_changed(db_client, subject_id):
    owner = make_token(uuid.uuid4())
    resp = db_client.post(
        "/spaces",
        json={"subject_id": subject_id, "title": "Открытое", "is_public": True},
        headers=auth_header(owner),
    )
    assert resp.status_code == 201
    assert resp.json()["is_public"] is True
    space_id = resp.json()["id"]

    resp = db_client.patch(f"/spaces/{space_id}", json={"is_public": False}, headers=auth_header(owner))
    assert resp.status_code == 200
    assert resp.json()["is_public"] is False
    assert resp.json()["title"] == "Открытое"


def test_public_spaces_require_auth(db_client):
    assert db_client.get("/spaces/public").status_code == 401


def test_public_list_shows_only_public_spaces(db_client, subject_id):
    author, reader = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    public = db_client.post(
        "/spaces",
        json={"subject_id": subject_id, "title": "Публичное", "is_public": True},
        headers=auth_header(author),
    ).json()["id"]
    private = _create_space(db_client, subject_id, author, title="Приватное")

    resp = db_client.get("/spaces/public", headers=auth_header(reader))
    assert resp.status_code == 200
    ids = {s["id"] for s in resp.json()}
    assert public in ids
    assert private not in ids
    assert all(s["is_public"] for s in resp.json())


def _public_ids(client, token):
    return {s["id"] for s in client.get("/spaces/public", headers=auth_header(token)).json()}


def test_owner_can_publish_space(db_client, subject_id):
    owner, reader = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    space_id = _create_space(db_client, subject_id, owner)

    assert space_id not in _public_ids(db_client, reader)
    resp = db_client.patch(f"/spaces/{space_id}", json={"is_public": True}, headers=auth_header(owner))
    assert resp.status_code == 200
    assert space_id in _public_ids(db_client, reader)


def test_stranger_cannot_change_is_public(db_client, subject_id):
    owner, stranger = make_token(uuid.uuid4()), make_token(uuid.uuid4())
    space_id = _create_space(db_client, subject_id, owner)

    resp = db_client.patch(f"/spaces/{space_id}", json={"is_public": True}, headers=auth_header(stranger))
    assert resp.status_code == 404
    assert db_client.get(f"/spaces/{space_id}", headers=auth_header(owner)).json()["is_public"] is False



def test_delete_space_cascades_materials_and_keeps_other_spaces(db_client, db_session, subject_id):
    from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Summary
    from app.models import Test as Quiz, TestAttempt as Attempt
    from sqlalchemy import text

    rule = db_session.scalar(text("SELECT confdeltype FROM pg_constraint WHERE conrelid='public.material'::regclass AND conname='material_space_id_fkey'"))
    if rule != 'c':
        pytest.skip('В этой БД действуют ограничивающие правила удаления')
    owner_id = uuid.uuid4()
    token = make_token(owner_id)
    source_id = uuid.UUID(_create_space(db_client, subject_id, token))
    target = Space(user_id=uuid.uuid4(), subject_id=uuid.UUID(subject_id), title='Other space', is_public=True)
    material = Material(space_id=source_id, subject_id=uuid.UUID(subject_id), user_id=owner_id, title='Cascade')
    db_session.add_all([target, material])
    db_session.flush()
    quiz = Quiz(space_id=source_id, material_id=material.id, title='Quiz')
    summary = Summary(material_id=material.id, content='Summary', length='short')
    link = SpaceMaterial(space_id=target.id, material_id=material.id)
    subscription = SpaceSubscription(user_id=target.user_id, space_id=source_id)
    db_session.add_all([quiz, summary, link, subscription])
    db_session.flush()
    attempt = Attempt(test_id=quiz.id, user_id=owner_id)
    db_session.add(attempt)
    db_session.flush()
    records = [(Material, material.id), (Quiz, quiz.id), (Summary, summary.id),
               (SpaceMaterial, link.id), (SpaceSubscription, subscription.id), (Attempt, attempt.id)]
    target_id = target.id
    response = db_client.delete(f'/spaces/{source_id}', headers=auth_header(token))
    assert response.status_code == 204
    db_session.expire_all()
    for model, identifier in records:
        assert db_session.get(model, identifier) is None
    assert db_session.get(Space, target_id) is not None



@pytest.mark.parametrize('attribute', ['sqlstate', 'pgcode'])
def test_delete_space_reports_foreign_key_conflict(db_client, db_session, subject_id, monkeypatch, attribute):
    from sqlalchemy.exc import IntegrityError
    from app.models import Space

    token = make_token()
    space_id = uuid.UUID(_create_space(db_client, subject_id, token))
    error = Exception('Foreign key violation')
    setattr(error, attribute, '23503')

    def fail_commit():
        raise IntegrityError('DELETE', {}, error)

    with monkeypatch.context() as patch:
        patch.setattr(db_session, 'commit', fail_commit)
        response = db_client.delete(f'/spaces/{space_id}', headers=auth_header(token))
    assert response.status_code == 409
    assert response.json() == {'detail': 'Удаление пространства заблокировано связанными материалами или тестами'}
    assert db_session.get(Space, space_id) is not None


def test_delete_space_with_materials_obeys_database_rules(db_client, db_session, subject_id):
    from sqlalchemy import text
    from app.models import Material, Space

    owner_id = uuid.uuid4()
    token = make_token(owner_id)
    space_id = uuid.UUID(_create_space(db_client, subject_id, token))
    material = Material(space_id=space_id, subject_id=uuid.UUID(subject_id), user_id=owner_id, title='Protected material')
    db_session.add(material)
    db_session.flush()
    material_id = material.id
    db_session.commit()
    rule = db_session.scalar(text("SELECT confdeltype FROM pg_constraint WHERE conrelid='public.material'::regclass AND conname='material_space_id_fkey'"))
    response = db_client.delete(f'/spaces/{space_id}', headers=auth_header(token))
    db_session.expire_all()
    if rule == 'c':
        assert response.status_code == 204
        assert db_session.get(Material, material_id) is None
    else:
        assert response.status_code == 409
        assert db_session.get(Material, material_id) is not None
        assert db_session.get(Space, space_id) is not None
