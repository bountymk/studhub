import io
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from zipfile import ZipFile

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError

from app.api import materials as materials_api
from app.core import database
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


def test_docx_preview_returns_text_and_reuses_material_access(db_client, space, owner):
    content = io.BytesIO()
    with ZipFile(content, "w") as archive:
        archive.writestr(
            "[Content_Types].xml",
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
        )
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            '<w:body><w:p><w:r><w:t>Лекция &lt;текст&gt;</w:t></w:r></w:p></w:body></w:document>',
        )
    uploaded = _upload(db_client, space, owner, "lesson.docx", content.getvalue())
    assert uploaded.status_code == 201
    path = f"/materials/{uploaded.json()['id']}/preview"
    assert db_client.get(path, headers=auth_header(make_token(owner))).json() == {"text": "Лекция <текст>"}
    assert db_client.get(path, headers=auth_header(make_token())).status_code == 404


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
    assert set(data) == {"id", "space_id", "subject_id", "user_id", "title", "is_public", "file_url", "file_type", "created_at", "authors", "description", "page_count", "file_size_bytes"}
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
    assert first["title"] == second["title"] == "lecture.txt"
    assert first["authors"] == second["authors"] == "Не указан"
    download = db_client.get(first["file_url"], headers=auth_header(make_token(owner)))
    assert download.headers["content-disposition"].endswith('filename="lecture.txt"')
    assert first["id"] != second["id"]
    assert (upload_dir / f"{first['id']}.txt").read_bytes() == b"First"
    assert (upload_dir / f"{second['id']}.txt").read_bytes() == b"Second"


@pytest.mark.parametrize("filename", ["lecture.txt", "renamed.txt", "copy.PDF"])
def test_duplicate_content_is_rejected(db_client, db_session, space, owner, upload_dir, filename):
    original = _upload(db_client, space, owner, data={"title": "Original"}).json()
    response = _upload(db_client, space, owner, filename, data={"title": "Copy"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Файл с таким содержимым уже есть в каталоге"}
    materials = db_session.scalars(select(Material).where(Material.space_id == space.id)).all()
    assert len(materials) == 1
    assert str(materials[0].id) == original["id"]
    assert materials[0].title == "Original"
    assert [path.name for path in upload_dir.iterdir()] == [f"{original['id']}.txt"]
    download = db_client.get(original["file_url"], headers=auth_header(make_token(owner)))
    assert download.status_code == 200
    assert download.content == b"Lecture notes"


@pytest.mark.parametrize("same_owner", [True, False], ids=["own", "foreign"])
@pytest.mark.parametrize("same_subject", [True, False], ids=["same-subject", "other-subject"])
@pytest.mark.parametrize("is_public", [True, False], ids=["public", "private"])
def test_duplicate_is_found_across_entire_catalog(
    db_client, db_session, space, owner, upload_dir, same_owner, same_subject, is_public
):
    space.is_public = is_public
    db_session.flush()
    original = _upload(db_client, space, owner, data={"title": "Original material"}).json()
    subject_id = space.subject_id
    if not same_subject:
        subject = Subject(name=f"test-other-subject-{uuid.uuid4()}")
        db_session.add(subject)
        db_session.flush()
        subject_id = subject.id
    other_owner = owner if same_owner else uuid.uuid4()
    other_space = Space(user_id=other_owner, subject_id=subject_id, title="Other space")
    db_session.add(other_space)
    db_session.flush()
    other_space_id = other_space.id
    db_session.commit()

    response = _upload(db_client, other_space, other_owner, "renamed.txt")
    assert response.status_code == 409
    # Одинаковый ответ для публичных и приватных материалов любого автора.
    assert response.json() == {"detail": "Файл с таким содержимым уже есть в каталоге"}
    assert db_session.scalar(select(Material).where(Material.space_id == other_space_id)) is None
    assert [path.name for path in upload_dir.iterdir()] == [f"{original['id']}.txt"]
    assert db_session.get(Material, uuid.UUID(original["id"])).title == "Original material"


def test_same_name_and_size_with_different_content_is_allowed(db_client, space, owner):
    first = _upload(db_client, space, owner, content=b"First")
    second = _upload(db_client, space, owner, content=b"Other")
    assert first.status_code == second.status_code == 201
    assert first.json()["id"] != second.json()["id"]


def test_duplicate_check_reads_content_after_first_chunk(db_client, space, owner):
    prefix = b"x" * (1024 * 1024)
    assert _upload(db_client, space, owner, content=prefix + b"A").status_code == 201
    assert _upload(db_client, space, owner, content=prefix + b"B").status_code == 201
    assert _upload(db_client, space, owner, content=prefix + b"A").status_code == 409


def test_previously_uploaded_material_is_detected(db_client, db_session, space, owner, upload_dir):
    material_id = uuid.uuid4()
    material = Material(
        id=material_id,
        space_id=space.id,
        subject_id=space.subject_id,
        user_id=owner,
        title="Previously uploaded material",
        file_url=f"/materials/{material_id}/file",
        file_type="txt",
    )
    db_session.add(material)
    db_session.flush()
    upload_dir.mkdir()
    (upload_dir / f"{material_id}.txt").write_bytes(b"Lecture notes")
    assert _upload(db_client, space, owner).status_code == 409


@pytest.mark.parametrize("file_url", [None, "https://example.com/old.txt", "local"])
def test_unavailable_old_files_allow_upload(db_client, db_session, space, owner, file_url):
    material_id = uuid.uuid4()
    if file_url == "local":
        file_url = f"/materials/{material_id}/file"
    material = Material(
        id=material_id,
        space_id=space.id,
        subject_id=space.subject_id,
        user_id=owner,
        title="Unavailable file",
        file_url=file_url,
        file_type="txt",
    )
    db_session.add(material)
    db_session.flush()
    assert _upload(db_client, space, owner).status_code == 201


def test_hash_read_failure_leaves_original_file(db_client, db_session, space, owner, upload_dir, monkeypatch):
    original = _upload(db_client, space, owner).json()

    def fail_digest(_file, _algorithm):
        raise PermissionError("Simulated file read failure")

    monkeypatch.setattr(materials_api.hashlib, "file_digest", fail_digest)
    response = _upload(db_client, space, owner)
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось сохранить материал"}
    assert [path.name for path in upload_dir.iterdir()] == [f"{original['id']}.txt"]
    assert len(db_session.scalars(select(Material).where(Material.space_id == space.id)).all()) == 1


def test_concurrent_uploads_in_different_spaces_create_one_material(client, upload_dir):
    if database.engine is None:
        pytest.skip("DATABASE_URL не задан")
    subject_id = uuid.uuid4()
    space_ids = [uuid.uuid4(), uuid.uuid4()]
    owner_ids = [uuid.uuid4(), uuid.uuid4()]
    content = f"Global duplicate {uuid.uuid4()}".encode() * 32768
    barrier = Barrier(2)

    def upload(index):
        barrier.wait(timeout=10)
        return client.post(
            f"/spaces/{space_ids[index]}/materials",
            headers=auth_header(make_token(owner_ids[index])),
            files={"file": ("lecture.txt", content)},
        )

    # Отдельным соединениям нужны видимые строки. Удаляем тестовые данные в finally.
    try:
        with database.SessionLocal.begin() as db:
            db.add(Subject(id=subject_id, name=f"test-global-duplicates-{subject_id}"))
            db.flush()
            for space_id, owner_id in zip(space_ids, owner_ids):
                db.add(Space(id=space_id, user_id=owner_id, subject_id=subject_id, title="Concurrent uploads"))
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(upload, range(2)))
        assert sorted(response.status_code for response in responses) == [201, 409]
        created = next(response.json() for response in responses if response.status_code == 201)
        duplicate = next(response.json() for response in responses if response.status_code == 409)
        assert duplicate == {"detail": "Файл с таким содержимым уже есть в каталоге"}
        with database.SessionLocal() as db:
            materials = db.scalars(select(Material).where(Material.space_id.in_(space_ids))).all()
            assert len(materials) == 1
        assert [path.name for path in upload_dir.iterdir()] == [f"{created['id']}.txt"]
    finally:
        with database.SessionLocal.begin() as db:
            db.execute(delete(Material).where(Material.space_id.in_(space_ids), Material.user_id.in_(owner_ids)))
            db.execute(delete(Space).where(Space.id.in_(space_ids), Space.user_id.in_(owner_ids)))
            db.execute(delete(Subject).where(Subject.id == subject_id))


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


def test_download_checks_current_material_visibility(db_client, db_session, space, owner):
    data = _upload(db_client, space, owner).json()
    reader = auth_header(make_token(uuid.uuid4()))
    assert db_client.get(data["file_url"]).status_code == 401
    assert db_client.get(data["file_url"], headers=auth_header("invalid-token")).status_code == 401
    assert db_client.get(data["file_url"], headers=reader).status_code == 404
    space.is_public = True
    db_session.flush()
    assert db_client.get(data["file_url"], headers=reader).status_code == 404
    path = f"/api/v1/materials/{data['id']}/privacy"
    assert db_client.patch(path, json={"is_public": True}, headers=auth_header(make_token(owner))).status_code == 200
    assert db_client.get(data["file_url"], headers=reader).status_code == 200
    space.is_public = False
    db_session.flush()
    assert db_client.get(data["file_url"], headers=reader).status_code == 200
    assert db_client.patch(path, json={"is_public": False}, headers=auth_header(make_token(owner))).status_code == 200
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



def test_upload_saves_authors_description_and_size_before_indexing(db_client, db_session, space, owner):
    from pypdf import PdfWriter

    pdf = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.add_blank_page(width=100, height=100)
    writer.write(pdf)
    content = pdf.getvalue()
    response = _upload(db_client, space, owner, 'pages.pdf', content,
                       data={'authors': '  Иванов И.  ', 'description': '  Лекции  '})
    assert response.status_code == 201
    data = response.json()
    assert data['authors'] == 'Иванов И.'
    assert data['description'] == 'Лекции'
    assert data['file_size_bytes'] == len(content)
    assert data['page_count'] is None
    saved = db_session.get(Material, uuid.UUID(data['id']))
    assert saved.authors == data['authors']
    assert saved.page_count is None


@pytest.mark.parametrize('field,content', [('authors', 'x' * 501), ('description', 'x' * 5001)], ids=['authors-too-long', 'description-too-long'])
def test_upload_rejects_excessive_metadata(db_client, space, owner, field, content):
    assert _upload(db_client, space, owner, data={field: content}).status_code == 422


def test_upload_options_match_configured_limit(client, monkeypatch):
    monkeypatch.setattr(settings, 'MAX_UPLOAD_SIZE_MB', 7)
    assert client.get('/materials/upload-options').status_code == 401
    response = client.get('/materials/upload-options', headers=auth_header(make_token()))
    assert response.status_code == 200
    assert response.json() == {'max_size_bytes': 7 * 1024 * 1024, 'allowed_extensions': ['pdf', 'docx', 'txt']}


def test_duplicate_check_finds_renamed_file_and_performs_no_writes(db_client, db_session, space, owner, upload_dir):
    original = _upload(db_client, space, owner).json()
    before = set(upload_dir.iterdir())
    response = db_client.post('/materials/duplicates/check', headers=auth_header(make_token(owner)),
                              files={'file': ('renamed.PDF', b'Lecture notes')})
    assert response.status_code == 200
    assert response.json()['is_duplicate'] is True
    assert response.json()['material']['id'] == original['id']
    assert set(upload_dir.iterdir()) == before
    assert len(db_session.scalars(select(Material).where(Material.space_id == space.id)).all()) == 1


@pytest.mark.parametrize('is_public', [False, True])
def test_duplicate_check_hides_private_metadata(db_client, db_session, space, owner, is_public):
    space.is_public = is_public
    db_session.flush()
    original = _upload(db_client, space, owner).json()
    response = db_client.post('/materials/duplicates/check', headers=auth_header(make_token(uuid.uuid4())),
                              files={'file': ('lecture.txt', b'Lecture notes')})
    assert response.status_code == 200
    data = response.json()
    assert data['is_duplicate'] is True
    if is_public:
        assert data['material']['id'] == original['id']
    else:
        assert data['material'] is None
        assert original['id'] not in response.text
        assert original['title'] not in response.text


@pytest.mark.parametrize('filename,content,expected', [
    ('lecture.txt', b'', 400), ('lecture.exe', b'Notes', 415),
    ('lecture.txt', b'x' * (1024 * 1024 + 1), 413), ('lecture.txt', b'Unique contents', 200),
], ids=['empty', 'unsupported', 'too-large', 'unique'])
def test_duplicate_check_validation(db_client, owner, monkeypatch, filename, content, expected):
    monkeypatch.setattr(settings, 'MAX_UPLOAD_SIZE_MB', 1)
    response = db_client.post('/materials/duplicates/check', headers=auth_header(make_token(owner)),
                              files={'file': (filename, content)})
    assert response.status_code == expected
    if expected == 200:
        assert response.json() == {'is_duplicate': False, 'material': None}


def test_duplicate_check_requires_auth(client):
    response = client.post('/materials/duplicates/check', files={'file': ('lecture.txt', b'Notes')})
    assert response.status_code == 401


@pytest.mark.parametrize("data", [
    {"title": "Bad\x00title"},
    {"authors": "Bad\x00author"},
    {"description": "Bad\x00description"},
])
def test_multipart_metadata_rejects_nul(db_client, space, owner, data):
    assert _upload(db_client, space, owner, data=data).status_code == 422
