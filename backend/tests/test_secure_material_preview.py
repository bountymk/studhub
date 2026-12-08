import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import anyio
import pytest
from app.api import material_preview
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from tests.conftest import auth_header, make_token

PATH = "/api/v1/catalog/materials/{material_id}/preview"


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    folder = tmp_path / "uploads"
    folder.mkdir()
    monkeypatch.setattr(settings, "UPLOAD_DIR", folder)
    owner, reader = uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"secure-preview-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    space = Space(
        user_id=owner, subject_id=subject.id, title="Preview", is_public=False
    )
    db_session.add(space)
    db_session.flush()
    identifier = uuid.uuid4()
    content = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    material = Material(
        id=identifier,
        user_id=owner,
        space_id=space.id,
        subject_id=subject.id,
        title="../unsafe/header-name",
        is_public=False,
        file_type="txt",
        file_url=f"/materials/{identifier}/file",
        file_size_bytes=len(content),
    )
    db_session.add(material)
    db_session.flush()
    path = folder / f"{identifier}.txt"
    path.write_bytes(content)
    return SimpleNamespace(
        owner=owner,
        reader=reader,
        space=space,
        material=material,
        id=identifier,
        path=path,
        folder=folder,
        content=content,
    )


def preview(client, data, user=None, headers=None, **options):
    return client.get(
        PATH.format(material_id=data.id),
        headers={**auth_header(make_token(user or data.owner)), **(headers or {})},
        **options,
    )


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_preview_requires_valid_token(client, token):
    response = client.get(
        PATH.format(material_id=uuid.uuid4()),
        headers={**(auth_header(token) if token else {}), "Range": "bytes=0-4"},
    )
    assert response.status_code == 401


@pytest.mark.parametrize(
    "file_type,media_type",
    [
        ("pdf", "application/pdf"),
        (
            "docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
        ("txt", "text/plain"),
    ],
)
def test_original_is_streamed_inline_without_storage_paths(
    db_client, db_session, data, file_type, media_type
):
    path = data.folder / f"{data.id}.{file_type}"
    if path != data.path:
        data.path.rename(path)
    data.material.file_type = file_type
    db_session.flush()
    response = preview(db_client, data)
    assert response.status_code == 200 and response.content == data.content
    assert response.headers["content-type"].startswith(media_type)
    assert (
        response.headers["content-disposition"]
        == f'inline; filename="material_{data.id}.{file_type}"'
    )
    assert response.headers["accept-ranges"] == "bytes"
    assert response.headers["content-length"] == str(len(data.content))
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in response.headers["content-security-policy"]
    assert "location" not in response.headers
    assert str(data.folder) not in str(response.headers)
    assert "unsafe/header-name" not in str(response.headers)


@pytest.mark.parametrize("space_public", [False, True])
def test_public_material_is_readable_without_subscription_independently_of_space(
    db_client, db_session, data, space_public
):
    data.material.is_public = True
    data.space.is_public = space_public
    db_session.flush()
    response = preview(db_client, data, data.reader)
    assert response.status_code == 200 and response.content == data.content


@pytest.mark.parametrize("space_public", [False, True])
def test_foreign_private_is_403_before_touching_storage(
    db_client, db_session, data, monkeypatch, space_public
):
    data.space.is_public = space_public
    target = Space(
        user_id=data.reader,
        subject_id=data.space.subject_id,
        title="Target",
        is_public=True,
    )
    db_session.add(target)
    db_session.flush()
    db_session.add_all(
        [
            SpaceMaterial(space_id=target.id, material_id=data.id),
            SpaceSubscription(user_id=data.reader, space_id=data.space.id),
        ]
    )
    db_session.flush()
    storage = Mock(
        side_effect=AssertionError("Forbidden requests must not inspect storage")
    )
    monkeypatch.setattr(material_preview, "_get_material_file_path", storage)
    response = preview(
        db_client,
        data,
        data.reader,
        headers={"Range": "bytes=0-4"},
        params={"user_id": str(data.owner)},
    )
    assert response.status_code == 403
    assert response.json() == {"detail": "Нет доступа к материалу"}
    assert response.headers["cache-control"] == "no-store"
    storage.assert_not_called()


def test_hiding_material_revokes_following_range_request(db_client, db_session, data):
    data.material.is_public = True
    db_session.flush()
    first = preview(db_client, data, data.reader, headers={"Range": "bytes=0-4"})
    assert first.status_code == 206 and first.content == data.content[:5]
    hidden = db_client.patch(
        f"/api/v1/materials/{data.id}/privacy",
        json={"is_public": False},
        headers=auth_header(make_token(data.owner)),
    )
    assert hidden.status_code == 200
    second = preview(db_client, data, data.reader, headers={"Range": "bytes=5-9"})
    assert second.status_code == 403
    assert (
        preview(db_client, data, headers={"Range": "bytes=5-9"}).content
        == data.content[5:10]
    )


@pytest.mark.parametrize(
    "range_header,start,end",
    [
        ("bytes=0-4", 0, 5),
        ("bytes=5-", 5, 36),
        ("bytes=-5", 31, 36),
        ("bytes=30-9999", 30, 36),
    ],
)
def test_byte_ranges_return_only_requested_bytes(
    db_client, data, range_header, start, end
):
    response = preview(db_client, data, headers={"Range": range_header})
    assert response.status_code == 206
    assert response.content == data.content[start:end]
    assert (
        response.headers["content-range"]
        == f"bytes {start}-{end - 1}/{len(data.content)}"
    )
    assert response.headers["content-length"] == str(end - start)
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-disposition"].startswith("inline;")


def test_multiple_ranges_are_bounded_and_do_not_reveal_paths(db_client, data):
    response = preview(db_client, data, headers={"Range": "bytes=0-2,10-12"})
    assert response.status_code == 206
    assert response.headers["content-type"].startswith("multipart/byteranges;")
    assert b"Content-Range: bytes 0-2/36" in response.content
    assert b"Content-Range: bytes 10-12/36" in response.content
    assert str(data.folder) not in response.text


@pytest.mark.parametrize(
    "range_header,status",
    [
        ("wrong", 400),
        ("items=0-4", 400),
        ("bytes=abc", 400),
        ("bytes=10-4", 400),
        ("bytes=9999-", 416),
        ("bytes=-0", 416),
    ],
)
def test_invalid_or_unsatisfiable_range_is_safe(db_client, data, range_header, status):
    response = preview(db_client, data, headers={"Range": range_header})
    assert response.status_code == status and response.content != data.content
    assert str(data.folder) not in response.text
    if status == 416:
        assert response.headers["content-range"] == "bytes */36"


def test_if_range_uses_current_etag_or_falls_back_to_full_stream(db_client, data):
    full = preview(db_client, data)
    for validator in (full.headers["etag"], full.headers["last-modified"]):
        partial = preview(
            db_client, data, headers={"Range": "bytes=0-4", "If-Range": validator}
        )
        assert partial.status_code == 206 and partial.content == data.content[:5]
    stale = preview(
        db_client, data, headers={"Range": "bytes=0-4", "If-Range": '"outdated"'}
    )
    assert stale.status_code == 200 and stale.content == data.content


def test_small_range_does_not_read_entire_file(db_client, data, monkeypatch):
    data.path.write_bytes(data.content * 10000)
    real_open = anyio.open_file
    reads = []

    class TracedFile:
        def __init__(self, stream):
            self.stream = stream

        async def __aenter__(self):
            await self.stream.__aenter__()
            return self

        async def __aexit__(self, *args):
            return await self.stream.__aexit__(*args)

        async def read(self, size=-1):
            content = await self.stream.read(size)
            reads.append((size, len(content)))
            return content

        def __getattr__(self, name):
            return getattr(self.stream, name)

    async def open_file(path, *args, **kwargs):
        stream = await real_open(path, *args, **kwargs)
        return TracedFile(stream) if Path(path) == data.path.resolve() else stream

    def forbidden(*args, **kwargs):
        pytest.fail("Preview must not load the complete file into memory")

    monkeypatch.setattr(anyio, "open_file", open_file)
    monkeypatch.setattr(Path, "read_bytes", forbidden)
    response = preview(db_client, data, headers={"Range": "bytes=0-7"})
    assert response.status_code == 206 and response.content == data.content[:8]
    assert reads == [(8, 8)]


def test_missing_material_file_and_invalid_id(db_client, data):
    missing = db_client.get(
        PATH.format(material_id=uuid.uuid4()),
        headers=auth_header(make_token(data.owner)),
    )
    assert missing.status_code == 404
    invalid = db_client.get(
        PATH.format(material_id="invalid"), headers=auth_header(make_token(data.owner))
    )
    assert invalid.status_code == 422
    data.path.unlink()
    assert preview(db_client, data).status_code == 404


@pytest.mark.parametrize(
    "url",
    [
        None,
        "s3://private-bucket/secret.pdf",
        "https://storage.example/secret?key=private",
        "../../private.txt",
    ],
)
def test_external_or_legacy_storage_paths_are_not_returned(
    db_client, db_session, data, url
):
    data.material.file_url = url
    db_session.flush()
    response = preview(db_client, data)
    assert response.status_code == 404
    assert response.json() == {"detail": "Файл материала не найден"}
    assert "location" not in response.headers
    assert "private" not in response.text


def test_preview_rejects_symlink_outside_uploads(db_client, data, tmp_path):
    outside = tmp_path / "outside.txt"
    outside.write_bytes(b"private-storage-contents")
    data.path.unlink()
    try:
        data.path.symlink_to(outside)
    except OSError:
        pytest.skip("Создание symlink недоступно для текущего пользователя ОС")
    response = preview(db_client, data)
    assert response.status_code == 404
    assert "private-storage" not in response.text
    assert outside.read_bytes() == b"private-storage-contents"


def test_storage_failure_is_sanitized(db_client, data, monkeypatch):
    original_open = Path.open

    def fail(path, *args, **kwargs):
        if path == data.path.resolve():
            raise PermissionError("private-storage-path")
        return original_open(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", fail)
    response = preview(db_client, data)
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось прочитать файл материала"}
    assert "private-storage-path" not in response.text


def test_database_failure_rolls_back_without_details(
    db_client, db_session, data, monkeypatch
):
    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    rollback = Mock(wraps=db_session.rollback)
    monkeypatch.setattr(db_session, "get", fail)
    monkeypatch.setattr(db_session, "rollback", rollback)
    response = preview(db_client, data)
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось получить материал"}
    rollback.assert_called_once_with()


def test_get_does_not_change_records_or_create_files(db_client, db_session, data):
    before = db_session.scalar(select(func.count()).select_from(Material))
    files = sorted(path.name for path in data.folder.iterdir())
    for headers in ({}, {"Range": "bytes=0-4"}):
        assert preview(db_client, data, headers=headers).status_code in (200, 206)
    assert db_session.scalar(select(func.count()).select_from(Material)) == before
    assert sorted(path.name for path in data.folder.iterdir()) == files
    assert data.material.is_public is False and data.material.user_id == data.owner


def test_cors_exposes_range_metadata_to_local_frontend(db_client, data):
    response = preview(
        db_client,
        data,
        headers={"Origin": "http://localhost:5173", "Range": "bytes=0-4"},
    )
    assert response.status_code == 206
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    exposed = response.headers["access-control-expose-headers"].lower()
    assert (
        "content-range" in exposed and "accept-ranges" in exposed and "etag" in exposed
    )


def test_openapi_documents_stream_auth_and_range(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][PATH]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert {"200", "206", "400", "401", "403", "404", "416", "422", "503"} <= set(
        operation["responses"]
    )
    parameters = {parameter["name"]: parameter for parameter in operation["parameters"]}
    assert parameters["material_id"]["schema"]["format"] == "uuid"
    assert parameters["Range"]["in"] == parameters["If-Range"]["in"] == "header"
    assert parameters["Range"]["required"] is False
    for status in ("200", "206"):
        content = operation["responses"][status]["content"]
        assert set(content) == set(material_preview.FILE_TYPES.values())
        assert all(value["schema"]["format"] == "binary" for value in content.values())
