import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import pytest
from pydantic import SecretStr
from sqlalchemy import event
from sqlalchemy.exc import SQLAlchemyError

from app.api import catalog as catalog_api
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, Subject
from tests.conftest import auth_header, make_token

CATALOG_URL = "/api/v1/materials"


@pytest.mark.parametrize("sort", ["size_asc", "popular_asc"])
def test_ascending_size_and_popularity_have_stable_order(db_client, db_session, catalog_data, sort):
    data = catalog_data
    small, _ = data.create("Small")
    large, _ = data.create("Large")
    unknown, _ = data.create("Unknown")
    small.file_size_bytes = 10
    large.file_size_bytes = 100
    db_session.flush()
    link_space = Space(user_id=data.user_id, subject_id=data.subject.id, title="Saved")
    db_session.add(link_space)
    db_session.flush()
    db_session.add(SpaceMaterial(space_id=link_space.id, material_id=large.id))
    db_session.commit()
    page = _page(db_client, data, sort=sort)
    ids = [row["id"] for row in page["items"]]
    if sort == "size_asc":
        assert ids == [str(small.id), str(large.id), str(unknown.id)]
    else:
        assert ids == [str(row.id) for row in sorted([small, unknown], key=lambda row: row.id)] + [str(large.id)]


@pytest.fixture
def catalog_data(db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "MATERIAL_LINK_SECRET", SecretStr("catalog-test-secret-" * 3))
    user_id = uuid.uuid4()
    subject = Subject(name=f"catalog-test-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    prefix = str(uuid.uuid4())

    def create(title="Lecture", *, public=True, owner=None, subject_id=None, created_at=None):
        space = Space(
            user_id=owner or user_id,
            subject_id=subject_id or subject.id,
            title="Catalog space",
            is_public=public,
        )
        db_session.add(space)
        db_session.flush()
        material = Material(
            is_public=space.is_public, id=uuid.uuid4(), space_id=space.id, subject_id=space.subject_id,
            user_id=space.user_id, title=f"{prefix} {title}", file_type="txt",
        )
        if created_at is not None:
            material.created_at = created_at
        material.file_url = f"/materials/{material.id}/file"
        db_session.add(material)
        db_session.flush()
        (tmp_path / f"{material.id}.txt").write_bytes(b"Catalog file contents")
        return material, space

    return SimpleNamespace(user_id=user_id, subject=subject, prefix=prefix, create=create)


def _page(client, data, **params):
    params.setdefault("search", data.prefix)
    response = client.get(CATALOG_URL, params=params, headers=auth_header(make_token(data.user_id)))
    assert response.status_code == 200, response.text
    return response.json()


def _create_link(client, data, material_id, **params):
    return client.post(
        f"{CATALOG_URL}/{material_id}/download-link",
        params=params, headers=auth_header(make_token(data.user_id)),
    )


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_catalog_requires_auth(client, token):
    headers = auth_header(token) if token else {}
    assert client.get(CATALOG_URL, headers=headers).status_code == 401
    assert client.post(f"{CATALOG_URL}/{uuid.uuid4()}/download-link", headers=headers).status_code == 401


def test_public_catalog_and_personal_list_have_correct_visibility(db_client, catalog_data):
    data = catalog_data
    own_public, _ = data.create()
    foreign_public, _ = data.create(owner=uuid.uuid4())
    own_private, _ = data.create(public=False)
    foreign_private, _ = data.create(public=False, owner=uuid.uuid4())
    page = _page(db_client, data)
    assert set(page) == {"items", "total", "limit", "offset"}
    assert (page["total"], page["limit"], page["offset"]) == (2, 20, 0)
    assert {item["id"] for item in page["items"]} == {str(own_public.id), str(foreign_public.id)}
    personal = db_client.get("/materials", headers=auth_header(make_token(data.user_id))).json()
    ids = {item["id"] for item in personal}
    assert str(own_private.id) in ids
    assert str(foreign_private.id) not in ids


def test_subject_filter_and_case_insensitive_search_combine(db_client, db_session, catalog_data):
    data = catalog_data
    other_subject = Subject(name=f"catalog-other-{uuid.uuid4()}")
    db_session.add(other_subject)
    db_session.flush()
    expected, _ = data.create("АлГеБрА")
    data.create("Геометрия")
    data.create("АлГеБрА", subject_id=other_subject.id)
    data.create("АлГеБрА", public=False)
    page = _page(db_client, data, search="  алгебра  ", subject_id=str(data.subject.id))
    assert page["total"] == 1
    assert [item["id"] for item in page["items"]] == [str(expected.id)]
    assert _page(db_client, data, subject_id=str(uuid.uuid4()))["total"] == 0


@pytest.mark.parametrize("value", ["%", "_", "/", "' OR 1=1 --"])
def test_search_treats_special_characters_literally(db_client, catalog_data, value):
    material, _ = catalog_data.create(value)
    catalog_data.create("Unrelated")
    page = _page(db_client, catalog_data, search=f"{catalog_data.prefix} {value}")
    assert page["total"] == 1
    assert page["items"][0]["id"] == str(material.id)


@pytest.mark.parametrize("sort", ["date_desc", "date_asc", "title_asc", "title_desc"])
def test_sort_and_pagination_are_stable(db_client, catalog_data, sort):
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    alpha, _ = catalog_data.create("Alpha", created_at=now)
    beta, _ = catalog_data.create("beta", created_at=now - timedelta(days=1))
    gamma, _ = catalog_data.create("Gamma", created_at=now + timedelta(days=1))
    expected = {"date_desc": [gamma, alpha, beta], "date_asc": [beta, alpha, gamma], "title_asc": [alpha, beta, gamma], "title_desc": [gamma, beta, alpha]}[sort]
    rows = [_page(db_client, catalog_data, sort=sort, limit=1, offset=i) for i in range(3)]
    assert [page["items"][0]["id"] for page in rows] == [str(item.id) for item in expected]
    assert all(page["total"] == 3 and page["limit"] == 1 for page in rows)
    assert _page(db_client, catalog_data, sort=sort, limit=100, offset=100) == {
        "items": [], "total": 3, "limit": 100, "offset": 100,
    }


def test_equal_sort_values_use_uuid_and_links_do_not_duplicate_rows(db_client, db_session, catalog_data):
    data = catalog_data
    timestamp = datetime(2026, 1, 1, tzinfo=timezone.utc)
    first, source = data.create("Same", created_at=timestamp)
    second, _ = data.create("Same", created_at=timestamp)
    _, target = data.create("Target")
    db_session.add(SpaceMaterial(space_id=target.id, material_id=first.id))
    db_session.flush()
    for sort in ("date_desc", "title_asc"):
        page = _page(db_client, data, search=f"{data.prefix} Same", sort=sort)
        assert page["total"] == 2
        assert [item["id"] for item in page["items"]] == sorted([str(first.id), str(second.id)])
    first.is_public = False
    db_session.flush()
    assert _page(db_client, data, search=f"{data.prefix} Same")["total"] == 1


@pytest.mark.parametrize("params", [
    {"limit": 0}, {"limit": 101}, {"limit": "bad"}, {"offset": -1},
    {"subject_id": "bad"}, {"sort": "unknown"}, {"search": ""}, {"search": "x" * 201},
])
def test_invalid_catalog_parameters(db_client, params):
    response = db_client.get(CATALOG_URL, params=params, headers=auth_header(make_token()))
    assert response.status_code == 422


def test_empty_catalog_result(db_client, catalog_data):
    assert _page(db_client, catalog_data) == {"items": [], "total": 0, "limit": 20, "offset": 0}


def test_catalog_uses_one_query_for_page_and_total(db_client, db_session, catalog_data):
    for _ in range(6):
        catalog_data.create()
    statements = []
    connection = db_session.get_bind()

    def record_statement(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(connection, "before_cursor_execute", record_statement)
    try:
        assert _page(db_client, catalog_data, limit=1)["total"] == 6
    finally:
        event.remove(connection, "before_cursor_execute", record_statement)
    assert len(statements) == 1


def test_catalog_database_failure_returns_503(db_client, db_session, monkeypatch):
    def fail(*args, **kwargs):
        raise SQLAlchemyError("Internal database details")

    monkeypatch.setattr(db_session, "execute", fail)
    response = db_client.get(CATALOG_URL, headers=auth_header(make_token()))
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось получить каталог материалов"}


def test_temporary_link_downloads_without_bearer_and_expires(db_client, catalog_data, monkeypatch):
    material, _ = catalog_data.create()
    monkeypatch.setattr(catalog_api, "time", lambda: 2000000000)
    response = _create_link(db_client, catalog_data, material.id)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    result = response.json()
    assert result["expires_at"] == "2033-05-18T03:38:20Z"
    download = db_client.get(result["url"])
    assert download.status_code == 200
    assert download.content == b"Catalog file contents"
    assert download.headers["cache-control"] == "no-store"
    monkeypatch.setattr(catalog_api, "time", lambda: 2000000300)
    assert db_client.get(result["url"]).status_code == 403


@pytest.mark.parametrize("part", ["signature", "expires", "material_id"])
def test_temporary_link_cannot_be_modified(db_client, catalog_data, part):
    material, _ = catalog_data.create()
    result = _create_link(db_client, catalog_data, material.id).json()
    url = urlsplit(result["url"])
    params = parse_qs(url.query)
    path = url.path
    if part == "signature":
        signature = params["signature"][0]
        params["signature"] = [("0" if signature[0] != "0" else "1") + signature[1:]]
    elif part == "expires":
        params["expires"] = [str(int(params["expires"][0]) + 1)]
    else:
        other, _ = catalog_data.create()
        path = path.replace(str(material.id), str(other.id))
    tampered = urlunsplit((url.scheme, url.netloc, path, urlencode(params, doseq=True), ""))
    assert db_client.get(tampered).status_code == 403


def test_link_revoked_when_material_becomes_private(db_client, db_session, catalog_data):
    material, source = catalog_data.create()
    url = _create_link(db_client, catalog_data, material.id, expires_in=10).json()["url"]
    material.is_public = False
    db_session.flush()
    assert db_client.get(url).status_code == 404
    assert _create_link(db_client, catalog_data, material.id).status_code == 404
    assert _create_link(db_client, catalog_data, uuid.uuid4()).status_code == 404


@pytest.mark.parametrize("kind", ["missing", "external", "null"])
def test_links_require_an_existing_local_file(db_client, db_session, catalog_data, tmp_path, kind):
    material, _ = catalog_data.create()
    url = _create_link(db_client, catalog_data, material.id).json()["url"]
    if kind == "missing":
        (tmp_path / f"{material.id}.txt").unlink()
    else:
        material.file_url = "https://example.com/file" if kind == "external" else None
        db_session.flush()
    assert _create_link(db_client, catalog_data, material.id).status_code == 404
    assert db_client.get(url).status_code == 404


@pytest.mark.parametrize("value", [0, -1, 3601, "bad"])
def test_invalid_link_lifetime(db_client, value):
    response = db_client.post(
        f"{CATALOG_URL}/{uuid.uuid4()}/download-link", params={"expires_in": value},
        headers=auth_header(make_token()),
    )
    assert response.status_code == 422


def test_missing_signing_secret_returns_503(db_client, catalog_data, monkeypatch):
    material, _ = catalog_data.create()
    monkeypatch.setattr(settings, "MATERIAL_LINK_SECRET", SecretStr(""))
    response = _create_link(db_client, catalog_data, material.id)
    assert response.status_code == 503
    assert response.json() == {"detail": "Подписание ссылок не настроено"}


def test_catalog_is_documented(client):
    paths = client.get("/openapi.json").json()["paths"]
    operation = paths[CATALOG_URL]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert {param["name"] for param in operation["parameters"]} == {"subject_id", "space_id", "search", "sort", "limit", "offset"}
    assert paths[CATALOG_URL + "/{material_id}/download-link"]["post"]["security"] == [{"HTTPBearer": []}]
    assert "security" not in paths[CATALOG_URL + "/{material_id}/file"]["get"]



def test_catalog_searches_authors_and_description(db_client, db_session, catalog_data):
    material, _ = catalog_data.create()
    material.authors = 'ИВАНОВ ' + catalog_data.prefix
    material.description = 'ИНТЕГРАЛЫ ' + catalog_data.prefix
    db_session.flush()
    for search in ['иванов ' + catalog_data.prefix, 'интегралы ' + catalog_data.prefix]:
        page = _page(db_client, catalog_data, search=search)
        assert page['total'] == 1
        assert page['items'][0]['id'] == str(material.id)


def test_catalog_sorts_real_link_counts_and_file_sizes(db_client, db_session, catalog_data):
    smaller, _ = catalog_data.create('Smaller')
    larger, target = catalog_data.create('Larger')
    unknown, _ = catalog_data.create('Unknown')
    smaller.file_size_bytes = 10
    larger.file_size_bytes = 100
    db_session.add(SpaceMaterial(space_id=target.id, material_id=smaller.id))
    db_session.flush()
    by_popularity = _page(db_client, catalog_data, sort='popular')['items']
    assert by_popularity[0]['id'] == str(smaller.id)
    assert by_popularity[0]['additions_count'] == 1
    assert all(row['additions_count'] == 0 for row in by_popularity[1:])
    by_size = _page(db_client, catalog_data, sort='size')['items']
    assert [row['id'] for row in by_size] == [str(larger.id), str(smaller.id), str(unknown.id)]


def test_catalog_space_scope_only_returns_public_materials(db_client, db_session, catalog_data):
    own_private, target = catalog_data.create('Own private', public=False)
    public, _ = catalog_data.create('Public', owner=uuid.uuid4())
    foreign_private, _ = catalog_data.create('Foreign private', public=False, owner=uuid.uuid4())
    db_session.add_all([
        SpaceMaterial(space_id=target.id, material_id=public.id),
        SpaceMaterial(space_id=target.id, material_id=foreign_private.id),
    ])
    db_session.flush()
    rows = _page(db_client, catalog_data, space_id=str(target.id))
    assert {row['id'] for row in rows['items']} == {str(public.id)}
    global_rows = _page(db_client, catalog_data)
    assert str(own_private.id) not in {row['id'] for row in global_rows['items']}
    response = db_client.get(CATALOG_URL, params={'space_id': str(foreign_private.space_id)},
                             headers=auth_header(make_token(catalog_data.user_id)))
    assert response.status_code == 404
