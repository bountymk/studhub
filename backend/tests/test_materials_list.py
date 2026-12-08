import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import event, select, update

from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from tests.conftest import auth_header, make_token


@pytest.fixture
def catalog(db_session):
    reader_id, author_id = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"test-material-list-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def make_space(owner_id, *, is_public=False):
        space = Space(user_id=owner_id, subject_id=subject.id, title="Лекции", is_public=is_public)
        db_session.add(space)
        db_session.flush()
        return space

    def make_material(space, *, material_id=None, created_at=None):
        material_id = material_id or uuid.uuid4()
        values = {} if created_at is None else {"created_at": created_at}
        material = Material(
            is_public=space.is_public, id=material_id,
            space_id=space.id,
            subject_id=space.subject_id,
            user_id=space.user_id,
            title="Исходный материал",
            file_url=f"/materials/{material_id}/file",
            file_type="txt",
            **values,
        )
        db_session.add(material)
        db_session.flush()
        return material

    def add_link(space, material):
        link = SpaceMaterial(space_id=space.id, material_id=material.id)
        db_session.add(link)
        db_session.flush()
        return link

    return SimpleNamespace(
        reader_id=reader_id,
        author_id=author_id,
        own_private=make_space(reader_id),
        own_public=make_space(reader_id, is_public=True),
        foreign_private=make_space(author_id),
        foreign_public=make_space(author_id, is_public=True),
        make_space=make_space,
        make_material=make_material,
        add_link=add_link,
    )


def _list(client, reader_id, space_id=None, **params):
    if space_id is not None:
        params["space_id"] = str(space_id)
    return client.get("/materials", params=params, headers=auth_header(make_token(reader_id)))


def _ids(response):
    assert response.status_code == 200
    return [item["id"] for item in response.json()]


def test_list_requires_auth(client):
    for params in [{}, {"space_id": str(uuid.uuid4())}, {"space_id": "invalid"}]:
        assert client.get("/materials", params=params).status_code == 401
    assert client.get("/materials", headers=auth_header("invalid-token")).status_code == 401


def test_list_contract_in_openapi(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"]["/materials"]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert "requestBody" not in operation
    assert len(operation["parameters"]) == 1
    parameter = operation["parameters"][0]
    assert parameter["name"] == "space_id" and parameter["in"] == "query"
    assert parameter["required"] is False
    assert {"type": "string", "format": "uuid"} in parameter["schema"]["anyOf"]
    response = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert response["type"] == "array"
    assert response["items"]["$ref"].endswith("/MaterialRead")


def test_list_shows_own_and_public_sources_without_subscription(db_client, db_session, catalog):
    own_private = catalog.make_material(catalog.own_private)
    own_public = catalog.make_material(catalog.own_public)
    foreign_public = catalog.make_material(catalog.foreign_public)
    foreign_private = catalog.make_material(catalog.foreign_private)
    assert db_session.scalar(select(SpaceSubscription.id).where(
        SpaceSubscription.user_id == catalog.reader_id
    )) is None
    # Необъявленный user_id не меняет пользователя, определённого токеном.
    ids = _ids(_list(db_client, catalog.reader_id, user_id=str(catalog.author_id)))
    assert {str(item.id) for item in [own_private, own_public, foreign_public]} <= set(ids)
    assert str(foreign_private.id) not in ids


def test_empty_global_list_is_an_array(db_client, db_session):
    # Изолируем пустой каталог в транзакции; фикстура откатит изменения публичности.
    db_session.execute(update(Material).where(Material.is_public.is_(True)).values(is_public=False))
    response = _list(db_client, uuid.uuid4())
    assert response.status_code == 200
    assert response.json() == []


def test_empty_space_returns_an_array(db_client, catalog):
    response = _list(db_client, catalog.reader_id, catalog.own_private.id)
    assert response.status_code == 200
    assert response.json() == []


def test_global_list_does_not_duplicate_linked_material(db_client, catalog):
    material = catalog.make_material(catalog.foreign_public)
    catalog.add_link(catalog.own_private, material)
    catalog.add_link(catalog.own_public, material)
    catalog.add_link(catalog.make_space(catalog.author_id, is_public=True), material)
    ids = _ids(_list(db_client, catalog.reader_id))
    assert ids.count(str(material.id)) == 1


def test_own_space_filter_combines_originals_and_links(db_client, catalog):
    original = catalog.make_material(catalog.own_private)
    added = catalog.make_material(catalog.foreign_public)
    unrelated = catalog.make_material(catalog.own_public)
    catalog.add_link(catalog.own_private, added)
    ids = _ids(_list(db_client, catalog.reader_id, catalog.own_private.id))
    assert set(ids) == {str(original.id), str(added.id)}
    assert len(ids) == 2
    assert str(unrelated.id) not in ids


def test_foreign_public_space_is_an_allowed_filter(db_client, catalog):
    original = catalog.make_material(catalog.foreign_public)
    own_private = catalog.make_material(catalog.own_private)
    catalog.add_link(catalog.foreign_public, own_private)
    assert set(_ids(_list(db_client, catalog.reader_id, catalog.foreign_public.id))) == {
        str(original.id), str(own_private.id)
    }


@pytest.mark.parametrize("with_subscription", [False, True])
def test_private_and_missing_filter_spaces_are_indistinguishable(
    db_client, db_session, catalog, with_subscription
):
    if with_subscription:
        # Подписка могла остаться после закрытия исходного пространства.
        db_session.add(SpaceSubscription(user_id=catalog.reader_id, space_id=catalog.foreign_private.id))
        db_session.flush()
    private = _list(db_client, catalog.reader_id, catalog.foreign_private.id)
    missing = _list(db_client, catalog.reader_id, uuid.uuid4())
    assert private.status_code == missing.status_code == 404
    assert private.json() == missing.json() == {"detail": "Пространство не найдено"}


@pytest.mark.parametrize("value", ["not-a-uuid", "", "123"])
def test_invalid_space_filter(db_client, value):
    assert _list(db_client, uuid.uuid4(), value).status_code == 422


def test_hidden_material_disappears_despite_link_and_subscription(db_client, db_session, catalog):
    material = catalog.make_material(catalog.foreign_public)
    link = catalog.add_link(catalog.own_private, material)
    db_session.add(SpaceSubscription(user_id=catalog.reader_id, space_id=catalog.foreign_public.id))
    db_session.flush()
    assert str(material.id) in _ids(_list(db_client, catalog.reader_id))
    assert _ids(_list(db_client, catalog.reader_id, catalog.own_private.id)) == [str(material.id)]
    catalog.foreign_public.is_public = False
    material.is_public = False
    db_session.flush()
    assert str(material.id) not in _ids(_list(db_client, catalog.reader_id))
    assert _ids(_list(db_client, catalog.reader_id, catalog.own_private.id)) == []
    assert _list(db_client, catalog.reader_id, catalog.foreign_public.id).status_code == 404
    assert db_session.get(SpaceMaterial, link.id) is not None


@pytest.mark.parametrize("viewer", ["target_owner", "source_owner", "stranger"])
def test_public_target_does_not_publish_private_original(db_client, catalog, viewer):
    material = catalog.make_material(catalog.foreign_private)
    catalog.add_link(catalog.own_public, material)
    viewer_id = {
        "target_owner": catalog.reader_id,
        "source_owner": catalog.author_id,
        "stranger": uuid.uuid4(),
    }[viewer]
    expected = [str(material.id)] if viewer == "source_owner" else []
    assert _ids(_list(db_client, viewer_id, catalog.own_public.id)) == expected
    assert (str(material.id) in _ids(_list(db_client, viewer_id))) == (viewer == "source_owner")


def test_sorting_uses_newest_created_at_then_id(db_client, catalog):
    timestamp = datetime(2026, 1, 1, tzinfo=timezone.utc)
    low, middle, high = sorted([uuid.uuid4() for _ in range(3)])
    catalog.make_material(catalog.own_private, material_id=high, created_at=timestamp)
    catalog.make_material(catalog.own_private, material_id=low, created_at=timestamp)
    catalog.make_material(catalog.own_private, material_id=middle, created_at=timestamp - timedelta(days=1))
    expected = [str(low), str(high), str(middle)]
    assert _ids(_list(db_client, catalog.reader_id, catalog.own_private.id)) == expected
    assert _ids(_list(db_client, catalog.reader_id, catalog.own_private.id)) == expected
    global_ids = _ids(_list(db_client, catalog.reader_id))
    assert [item for item in global_ids if item in expected] == expected


def test_response_keeps_original_fields(db_client, db_session, catalog):
    material = catalog.make_material(catalog.foreign_public)
    original = {column.name: getattr(material, column.name) for column in Material.__table__.columns}
    catalog.add_link(catalog.own_private, material)
    response = _list(db_client, catalog.reader_id, catalog.own_private.id)
    assert response.status_code == 200
    assert len(response.json()) == 1
    data = response.json()[0]
    assert set(data) == {"id", "space_id", "subject_id", "user_id", "title", "is_public", "file_url", "file_type", "created_at", "authors", "description", "page_count", "file_size_bytes"}
    for name in ["id", "space_id", "subject_id", "user_id"]:
        assert data[name] == str(original[name])
    for name in ["title", "file_url", "file_type"]:
        assert data[name] == original[name]
    assert datetime.fromisoformat(data["created_at"].replace("Z", "+00:00")) == original["created_at"]
    db_session.expire_all()
    saved = db_session.get(Material, original["id"])
    assert {column.name: getattr(saved, column.name) for column in Material.__table__.columns} == original


def test_metadata_list_does_not_read_files(db_client, catalog, tmp_path, monkeypatch):
    material = catalog.make_material(catalog.own_private)
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "nonexistent")

    def forbid_file_read(*args, **kwargs):
        raise AssertionError("Listing metadata must not read files")

    with monkeypatch.context() as patch:
        patch.setattr(Path, "open", forbid_file_read)
        response = _list(db_client, catalog.reader_id, catalog.own_private.id)
    assert _ids(response) == [str(material.id)]


@pytest.mark.parametrize("with_filter", [False, True])
def test_query_count_does_not_grow_with_materials(db_client, db_session, catalog, with_filter):
    material_ids = []
    for _ in range(6):
        source = catalog.make_space(catalog.reader_id)
        material = catalog.make_material(source)
        material_ids.append(str(material.id))
        catalog.add_link(catalog.own_private, material)
    target_id = catalog.own_private.id
    # Убираем объекты из кэша Session, чтобы он не скрывал отдельные запросы по материалам.
    db_session.expunge_all()
    selects = []
    connection = db_session.get_bind()

    def count_selects(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            selects.append(statement)

    event.listen(connection, "before_cursor_execute", count_selects)
    try:
        response = _list(db_client, catalog.reader_id, target_id if with_filter else None)
    finally:
        event.remove(connection, "before_cursor_execute", count_selects)
    assert set(material_ids) <= set(_ids(response))
    assert len(selects) == (2 if with_filter else 1)
