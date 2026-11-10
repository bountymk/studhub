import io
import uuid
from pathlib import Path
from zipfile import ZipFile

import pytest
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.models import Material, Space, Subject
from tests.conftest import auth_header, make_token


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    directory = tmp_path / "uploads"
    monkeypatch.setattr(settings, "UPLOAD_DIR", directory)
    return directory


@pytest.fixture
def owner():
    return uuid.uuid4()


@pytest.fixture
def space(db_session, owner):
    subject = Subject(name=f"test-materials-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    space = Space(user_id=owner, subject_id=subject.id, title="Лекции", is_public=False)
    db_session.add(space)
    db_session.flush()
    return space


def _upload(client, space, owner, filename="lecture.txt", content=b"Lecture notes", **kwargs):
    return client.post(
        f"/spaces/{space.id}/materials",
        headers=auth_header(make_token(owner)),
        files={"file": (filename, content, "application/octet-stream")},
        **kwargs,
    )


def _docx_content():
    content = io.BytesIO()
    with ZipFile(content, "w") as archive:
        archive.writestr(
            "[Content_Types].xml",
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
        )
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
        )
    return content.getvalue()


@pytest.mark.parametrize(
    "filename,content,file_type",
    [
        ("lecture.txt", "Лекция по математике".encode(), "txt"),
        ("lecture.PDF", b"%PDF-1.4\n%%EOF\n", "pdf"),
        ("lecture.docx", _docx_content(), "docx"),
    ],
)
def test_upload_persists_metadata_and_file(
    db_client, db_session, space, owner, upload_dir, filename, content, file_type
):
    resp = _upload(db_client, space, owner, filename, content, data={"title": "  Первая лекция  "})
    assert resp.status_code == 201
    data = resp.json()
    assert set(data) == {"id", "space_id", "subject_id", "user_id", "title", "file_url", "file_type", "created_at"}
    assert data["space_id"] == str(space.id)
    assert data["subject_id"] == str(space.subject_id)
    assert data["user_id"] == str(owner)
    assert data["title"] == "Первая лекция"
    assert data["file_type"] == file_type
    assert data["created_at"]
    material = db_session.get(Material, uuid.UUID(data["id"]))
    assert material is not None
    assert material.space_id == space.id
    assert material.subject_id == space.subject_id
    assert material.user_id == owner
    assert material.title == "Первая лекция"
    assert material.file_type == file_type
    assert material.file_url == data["file_url"] == f"/materials/{material.id}/file"
    assert (upload_dir / f"{data['id']}.{file_type}").read_bytes() == content
    download = db_client.get(data["file_url"], headers=auth_header(make_token(owner)))
    assert download.status_code == 200
    assert download.content == content
    assert download.headers["content-disposition"].startswith("attachment;")


def test_upload_requires_auth(client):
    resp = client.post(f"/spaces/{uuid.uuid4()}/materials", files={"file": ("lecture.txt", b"Notes")})
    assert resp.status_code == 401
    resp = client.post(
        f"/spaces/{uuid.uuid4()}/materials",
        files={"file": ("lecture.txt", b"Notes")},
        headers=auth_header("invalid-token"),
    )
    assert resp.status_code == 401


def test_upload_form_is_documented(client):
    schema = client.get("/openapi.json").json()
    upload = schema["paths"]["/spaces/{space_id}/materials"]["post"]
    body_ref = upload["requestBody"]["content"]["multipart/form-data"]["schema"]["$ref"]
    body = schema["components"]["schemas"][body_ref.rsplit("/", 1)[-1]]
    assert body["required"] == ["file"]
    assert body["properties"]["file"]["format"] == "binary"
    assert "title" in body["properties"]
    assert upload["responses"]["201"]["content"]["application/json"]["schema"]["$ref"].endswith("/MaterialRead")
    assert upload["security"] == [{"HTTPBearer": []}]
    assert schema["paths"]["/materials/{material_id}/file"]["get"]["security"] == [{"HTTPBearer": []}]


@pytest.mark.parametrize("is_public", [False, True])
def test_upload_to_foreign_space_is_forbidden(db_client, db_session, space, upload_dir, is_public):
    space.is_public = is_public
    db_session.flush()
    resp = _upload(db_client, space, uuid.uuid4())
    assert resp.status_code == 404
    assert db_session.scalar(select(Material).where(Material.space_id == space.id)) is None
    assert not upload_dir.exists()


def test_subscriber_cannot_upload_to_public_space(db_client, db_session, space, upload_dir):
    space.is_public = True
    db_session.flush()
    reader = uuid.uuid4()
    response = db_client.post(f"/spaces/{space.id}/subscription", headers=auth_header(make_token(reader)))
    assert response.status_code == 201
    assert _upload(db_client, space, reader).status_code == 404
    assert db_session.scalar(select(Material).where(Material.space_id == space.id)) is None
    assert not upload_dir.exists()


def test_unknown_space_is_not_found(db_client, owner, upload_dir):
    resp = db_client.post(
        f"/spaces/{uuid.uuid4()}/materials",
        headers=auth_header(make_token(owner)),
        files={"file": ("lecture.txt", b"Notes")},
    )
    assert resp.status_code == 404
    assert not upload_dir.exists()


def test_client_cannot_override_owner_subject_or_path(db_client, space, owner, upload_dir, tmp_path):
    outside = tmp_path / "outside.txt"
    resp = _upload(
        db_client, space, owner,
        data={
            "user_id": str(uuid.uuid4()),
            "subject_id": str(uuid.uuid4()),
            "file_url": str(outside),
            "file_type": "exe",
            "UPLOAD_DIR": str(tmp_path),
        },
    )
    assert resp.status_code == 201
    assert resp.json()["user_id"] == str(owner)
    assert resp.json()["subject_id"] == str(space.subject_id)
    assert resp.json()["file_type"] == "txt"
    assert resp.json()["file_url"] == f"/materials/{resp.json()['id']}/file"
    assert (upload_dir / f"{resp.json()['id']}.txt").read_bytes() == b"Lecture notes"
    assert not outside.exists()


@pytest.mark.parametrize("filename", ["lecture.exe", "lecture", "lecture.pdf.exe"])
def test_unsupported_extension(db_client, space, owner, upload_dir, filename):
    resp = _upload(db_client, space, owner, filename)
    assert resp.status_code == 415
    assert not upload_dir.exists()


@pytest.mark.parametrize("title", ["", "   ", "x" * 201])
def test_invalid_title(db_client, space, owner, upload_dir, title):
    assert _upload(db_client, space, owner, data={"title": title}).status_code == 422
    assert not upload_dir.exists()


def test_missing_file_and_invalid_space_id(db_client, space, owner):
    headers = auth_header(make_token(owner))
    assert db_client.post(f"/spaces/{space.id}/materials", headers=headers).status_code == 422
    resp = db_client.post("/spaces/invalid/materials", headers=headers, files={"file": ("lecture.txt", b"Notes")})
    assert resp.status_code == 422


def test_original_paths_and_duplicate_names_are_safe(db_client, space, owner, upload_dir):
    first = _upload(db_client, space, owner, "../../lecture.txt", b"First").json()
    second = _upload(db_client, space, owner, "..\\..\\lecture.txt", b"Second").json()
    assert first["title"] == second["title"] == "lecture"
    assert first["id"] != second["id"]
    assert (upload_dir / f"{first['id']}.txt").read_bytes() == b"First"
    assert (upload_dir / f"{second['id']}.txt").read_bytes() == b"Second"


@pytest.mark.parametrize(
    "content,expected_status",
    [(b"", 400), (b"x" * (1024 * 1024 + 1), 413)],
    ids=["empty", "too-large"],
)
def test_invalid_size_leaves_no_file_or_record(
    db_client, db_session, space, owner, upload_dir, monkeypatch, content, expected_status
):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
    space_id = space.id
    resp = _upload(db_client, space, owner, content=content)
    assert resp.status_code == expected_status
    assert list(upload_dir.iterdir()) == []
    assert db_session.scalar(select(Material).where(Material.space_id == space_id)) is None


def test_exact_size_limit_is_allowed(db_client, space, owner, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
    resp = _upload(db_client, space, owner, content=b"x" * (1024 * 1024))
    assert resp.status_code == 201


@pytest.mark.parametrize("operation", ["flush", "commit"])
def test_database_failure_removes_saved_file(db_client, db_session, space, owner, upload_dir, monkeypatch, operation):
    def fail_save():
        raise SQLAlchemyError("Simulated database failure")

    space_id = space.id
    with monkeypatch.context() as patch:
        patch.setattr(db_session, operation, fail_save)
        resp = _upload(db_client, space, owner)
    assert resp.status_code == 503
    assert resp.json() == {"detail": "Не удалось сохранить материал"}
    assert not upload_dir.exists() or list(upload_dir.iterdir()) == []
    assert db_session.scalar(select(Material).where(Material.space_id == space_id)) is None


def test_write_failure_removes_partial_file(db_client, db_session, space, owner, upload_dir, monkeypatch):
    original_open = Path.open
    written = []

    class FailingFile:
        def __init__(self, file):
            self.file = file

        def __enter__(self):
            return self

        def write(self, content):
            written.append(self.file.write(content[:3]))
            raise OSError(f"Simulated storage failure at {upload_dir}")

        def __exit__(self, *args):
            self.file.close()

    def fail_write(path, mode="r", *args, **kwargs):
        file = original_open(path, mode, *args, **kwargs)
        if path.parent == upload_dir and mode == "xb":
            return FailingFile(file)
        return file

    space_id = space.id
    monkeypatch.setattr(Path, "open", fail_write)
    resp = _upload(db_client, space, owner)
    assert written == [3]
    assert resp.status_code == 503
    assert resp.json() == {"detail": "Не удалось сохранить материал"}
    assert list(upload_dir.iterdir()) == []
    assert db_session.scalar(select(Material).where(Material.space_id == space_id)) is None


def test_storage_failure_rolls_back_record(db_client, db_session, space, owner, upload_dir):
    upload_dir.write_bytes(b"A file blocks creation of the upload directory")
    space_id = space.id
    resp = _upload(db_client, space, owner)
    assert resp.status_code == 503
    assert db_session.scalar(select(Material).where(Material.space_id == space_id)) is None


def test_download_checks_current_space_visibility(db_client, db_session, space, owner):
    data = _upload(db_client, space, owner).json()
    reader = auth_header(make_token(uuid.uuid4()))
    assert db_client.get(data["file_url"]).status_code == 401
    assert db_client.get(data["file_url"], headers=auth_header("invalid-token")).status_code == 401
    assert db_client.get(data["file_url"], headers=reader).status_code == 404
    space.is_public = True
    db_session.flush()
    assert db_client.get(data["file_url"], headers=reader).status_code == 200
    space.is_public = False
    db_session.flush()
    assert db_client.get(data["file_url"], headers=reader).status_code == 404


def test_missing_file_and_material(db_client, space, owner, upload_dir):
    data = _upload(db_client, space, owner).json()
    (upload_dir / f"{data['id']}.txt").unlink()
    headers = auth_header(make_token(owner))
    assert db_client.get(data["file_url"], headers=headers).status_code == 404
    assert db_client.get(f"/materials/{uuid.uuid4()}/file", headers=headers).status_code == 404


@pytest.mark.parametrize(
    "file_url,file_type",
    [(None, None), ("https://example.com/legacy.pdf", "pdf"), ("/old/file", "../../secret")],
)
def test_legacy_materials_do_not_expose_local_paths(db_client, db_session, space, owner, file_url, file_type):
    material = Material(
        space_id=space.id,
        subject_id=space.subject_id,
        user_id=owner,
        title="Old",
        file_url=file_url,
        file_type=file_type,
    )
    db_session.add(material)
    db_session.flush()
    resp = db_client.get(f"/materials/{material.id}/file", headers=auth_header(make_token(owner)))
    assert resp.status_code == 404
