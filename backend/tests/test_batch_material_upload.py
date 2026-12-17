import io
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from app.api import materials as materials_api
from app.core import database
from app.core.config import settings
from app.models import Material, Space, SpaceSubscription, Subject
from reportlab.pdfgen import canvas
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError

from tests.conftest import auth_header, make_token
from tests.test_materials import _docx_content

URL = "/api/v1/materials/upload"


@pytest.fixture(autouse=True)
def uploads(tmp_path, monkeypatch):
    folder = tmp_path / "uploads"
    monkeypatch.setattr(settings, "UPLOAD_DIR", folder)
    return folder


@pytest.fixture
def data(db_session):
    owner = uuid.uuid4()
    subject = Subject(name=f"batch-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()
    space = Space(
        user_id=owner, subject_id=subject.id, title="Batch upload", is_public=False
    )
    db_session.add(space)
    db_session.flush()
    return SimpleNamespace(
        owner=owner, space=space, space_id=space.id, subject_id=subject.id
    )


def post(client, data, files=None, **options):
    return client.post(
        URL,
        data={"space_id": str(data.space_id)},
        files=[
            ("files", (name, body, "application/octet-stream"))
            for name, body in (
                files if files is not None else [("lecture.txt", b"Batch lecture")]
            )
        ],
        headers=auth_header(make_token(data.owner)),
        **options,
    )


def records(db_session, space_id):
    return db_session.scalars(
        select(Material).where(Material.space_id == space_id)
    ).all()


def assert_empty(db_session, data, uploads):
    assert records(db_session, data.space_id) == []
    assert not uploads.exists() or list(uploads.iterdir()) == []


@pytest.mark.parametrize("batch", [False, True])
@pytest.mark.parametrize("public", [False, True])
def test_upload_visibility_overrides_space_default(db_client, db_session, data, batch, public):
    data.space.is_public = not public
    db_session.flush()
    fields = {"is_public": str(public).lower()}
    if batch:
        fields["space_id"] = str(data.space_id)
        url, field = URL, "files"
    else:
        url, field = f"/spaces/{data.space_id}/materials", "file"
    response = db_client.post(
        url,
        data=fields,
        files={field: ("lecture.txt", b"Lecture", "text/plain")},
        headers=auth_header(make_token(data.owner)),
    )
    assert response.status_code == 201
    material = response.json()[0] if batch else response.json()
    assert material["is_public"] is public
    assert records(db_session, data.space_id)[0].is_public is public
    assert data.space.is_public is not public


def pdf():
    stream = io.BytesIO()
    document = canvas.Canvas(stream)
    document.drawString(40, 740, "Synthetic batch PDF")
    document.showPage()
    document.save()
    return stream.getvalue()


@pytest.mark.parametrize("count", [1, 5])
@pytest.mark.parametrize("public", [False, True])
def test_batch_saves_all_formats_metadata_and_bytes_once(
    db_client, db_session, data, uploads, monkeypatch, count, public
):
    data.space.is_public = public
    db_session.flush()
    files = [
        ("..\\folder\\Заметки.TXT", "Текст лекции".encode()),
        ("/other/folder/lesson.PDF", pdf()),
        ("lecture.docx", _docx_content()),
        ("same.txt", b"First content"),
        ("same.txt", b"Second content"),
    ][:count]
    commit = Mock(wraps=db_session.commit)
    monkeypatch.setattr(db_session, "commit", commit)
    response = post(db_client, data, files)
    assert response.status_code == 201
    commit.assert_called_once_with()
    rows = response.json()
    assert len(rows) == count and len({row["id"] for row in rows}) == count
    assert len(records(db_session, data.space_id)) == count
    for row, (filename, content) in zip(rows, files, strict=True):
        original = Path(filename.replace("\\", "/")).name
        extension = Path(original).suffix[1:].lower()
        assert row["space_id"] == str(data.space_id)
        assert row["user_id"] == str(data.owner)
        assert row["subject_id"] == str(data.subject_id)
        assert row["is_public"] is public
        assert row["title"] == Path(original).stem
        assert row["file_type"] == extension
        assert row["file_size_bytes"] == len(content)
        assert row["file_url"] == f"/materials/{row['id']}/file"
        assert row["created_at"]
        assert row["authors"] is row["description"] is None
        assert (uploads / f"{row['id']}.{extension}").read_bytes() == content
        stored = db_session.get(Material, uuid.UUID(row["id"]))
        assert stored.title == row["title"] and stored.file_url == row["file_url"]
        assert row["page_count"] is None
        assert stored.preview_structure is None
    assert len(list(uploads.iterdir())) == count


@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_batch_requires_authentication(client, token):
    response = client.post(
        URL,
        data={"space_id": str(uuid.uuid4())},
        files={"files": ("a.txt", b"a")},
        headers=auth_header(token) if token else {},
    )
    assert response.status_code == 401


@pytest.mark.parametrize("public", [False, True])
def test_foreign_space_and_missing_space_are_indistinguishable(
    db_client, db_session, data, uploads, public
):
    data.space.is_public = public
    reader = uuid.uuid4()
    db_session.add(SpaceSubscription(user_id=reader, space_id=data.space_id))
    db_session.flush()
    foreign = post(db_client, SimpleNamespace(owner=reader, space_id=data.space_id))
    missing = post(db_client, SimpleNamespace(owner=reader, space_id=uuid.uuid4()))
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json() == missing.json() == {"detail": "Пространство не найдено"}
    assert not uploads.exists()


@pytest.mark.parametrize("form", [{}, {"space_id": "invalid"}])
def test_batch_requires_valid_space_id(db_client, data, uploads, form):
    response = db_client.post(
        URL,
        data=form,
        files={"files": ("a.txt", b"a")},
        headers=auth_header(make_token(data.owner)),
    )
    assert response.status_code == 422 and not uploads.exists()


@pytest.mark.parametrize("count", [0, 6])
def test_batch_enforces_one_to_five_before_saving(
    db_client, db_session, data, uploads, count
):
    response = post(
        db_client,
        data,
        [(f"{index}.txt", str(index).encode()) for index in range(count)],
    )
    assert response.status_code == 422
    assert_empty(db_session, data, uploads)


def test_batch_ignores_spoofed_author_subject_visibility_and_path(db_client, data):
    response = db_client.post(
        URL,
        data={
            "space_id": str(data.space_id),
            "user_id": str(uuid.uuid4()),
            "subject_id": str(uuid.uuid4()),
            "file_url": "../../escape.txt",
            "is_public": "true",
        },
        files={"files": ("../../lecture.txt", b"Original bytes")},
        headers=auth_header(make_token(data.owner)),
    )
    assert response.status_code == 201
    row = response.json()[0]
    assert row["user_id"] == str(data.owner) and row["subject_id"] == str(
        data.subject_id
    )
    assert row["space_id"] == str(data.space_id) and row["is_public"] is False
    assert (
        row["file_url"] == f"/materials/{row['id']}/file" and row["title"] == "lecture"
    )


@pytest.mark.parametrize(
    "filename,content,status",
    [
        ("file.exe", b"bad", 422),
        (" .txt", b"notes", 422),
        ("x" * 201 + ".txt", b"notes", 422),
        ("empty.txt", b"", 400),
        ("big.txt", b"x" * (1024 * 1024 + 1), 422),
    ],
    ids=["extension", "empty-title", "long-title", "empty-file", "too-large"],
)
def test_invalid_last_file_rolls_back_whole_batch(
    db_client, db_session, data, uploads, monkeypatch, filename, content, status
):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
    response = post(
        db_client, data, [("valid.txt", b"Good notes"), (filename, content)]
    )
    assert response.status_code == status
    assert_empty(db_session, data, uploads)


def test_size_limit_is_per_file_and_allows_exact_boundary(db_client, data, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
    response = post(
        db_client, data, [("a.txt", b"a" * 1024 * 1024), ("b.txt", b"b" * 1024 * 1024)]
    )
    assert response.status_code == 201
    assert [row["file_size_bytes"] for row in response.json()] == [1024 * 1024] * 2


def test_duplicate_bytes_in_batch_cancel_everything(
    db_client, db_session, data, uploads
):
    response = post(
        db_client, data, [("a.txt", b"Same notes"), ("renamed.txt", b"Same notes")]
    )
    assert response.status_code == 409
    assert_empty(db_session, data, uploads)


def test_catalog_duplicate_keeps_original_and_cancels_other_files(
    db_client, db_session, data, uploads
):
    original = db_client.post(
        f"/spaces/{data.space_id}/materials",
        files={"file": ("original.txt", b"Original")},
        headers=auth_header(make_token(data.owner)),
    )
    assert original.status_code == 201
    identifier = original.json()["id"]
    response = post(
        db_client, data, [("new.txt", b"New notes"), ("renamed.txt", b"Original")]
    )
    assert response.status_code == 409
    assert [str(row.id) for row in records(db_session, data.space_id)] == [identifier]
    assert [path.name for path in uploads.iterdir()] == [f"{identifier}.txt"]
    assert (uploads / f"{identifier}.txt").read_bytes() == b"Original"


def test_private_foreign_duplicate_does_not_expose_metadata(
    db_client, db_session, data, uploads
):
    assert post(db_client, data).status_code == 201
    other_owner = uuid.uuid4()
    target = Space(
        user_id=other_owner, subject_id=data.subject_id, title="Other", is_public=True
    )
    db_session.add(target)
    db_session.commit()
    response = post(db_client, SimpleNamespace(owner=other_owner, space_id=target.id))
    assert response.status_code == 409
    assert response.json() == {"detail": "Файл с таким содержимым уже есть в каталоге"}
    assert len(list(uploads.iterdir())) == 1


@pytest.mark.parametrize("operation", ["scalar", "flush", "execute", "commit"])
def test_db_errors_roll_back_all_records_and_files_without_leaking_details(
    db_client, db_session, data, uploads, monkeypatch, operation
):
    db_session.commit()
    rollback = Mock(wraps=db_session.rollback)

    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-database-details")

    with monkeypatch.context() as patch:
        patch.setattr(db_session, operation, fail)
        patch.setattr(db_session, "rollback", rollback)
        response = post(db_client, data, [("a.txt", b"First"), ("b.txt", b"Second")])
    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось сохранить пачку материалов"}
    rollback.assert_called_once_with()
    assert_empty(db_session, data, uploads)
    assert post(db_client, data).status_code == 201  # Сессия пригодна после отката.


def test_second_file_write_failure_cleans_both_files(
    db_client, db_session, data, uploads, monkeypatch
):
    original_open = Path.open
    writes = []

    class BrokenFile:
        def __init__(self, stream):
            self.stream = stream

        def __enter__(self):
            return self

        def write(self, content):
            self.stream.write(content[:2])
            raise OSError("private-storage-path")

        def __exit__(self, *args):
            self.stream.close()

    def open_file(path, mode="r", *args, **kwargs):
        stream = original_open(path, mode, *args, **kwargs)
        if mode == "xb" and path.parent == uploads:
            writes.append(path)
            if len(writes) == 2:
                return BrokenFile(stream)
        return stream

    monkeypatch.setattr(Path, "open", open_file)
    response = post(db_client, data, [("a.txt", b"First"), ("b.txt", b"Second")])
    assert response.status_code == 503 and len(writes) == 2
    assert "private-storage-path" not in response.text
    assert_empty(db_session, data, uploads)


def test_batch_takes_hash_locks_in_stable_order(
    db_client, db_session, data, monkeypatch
):
    original_execute = db_session.execute
    keys = []

    def execute(statement, params=None, *args, **kwargs):
        if "pg_advisory_xact_lock" in str(statement):
            keys.append(params["lock_key"])
        return original_execute(statement, params, *args, **kwargs)

    monkeypatch.setattr(db_session, "execute", execute)
    response = post(
        db_client, data, [("a.txt", b"Alpha"), ("b.txt", b"Beta"), ("c.txt", b"Gamma")]
    )
    assert response.status_code == 201
    expected = [
        int.from_bytes(
            materials_api.hashlib.sha256(content).digest()[:8], "big", signed=True
        )
        for content in (b"Alpha", b"Beta", b"Gamma")
    ]
    assert keys == sorted(expected)


@pytest.mark.parametrize("competitor", ["batch", "single"])
def test_concurrent_batch_and_uploads_do_not_duplicate_or_deadlock(
    client, uploads, competitor
):
    if database.engine is None:
        pytest.skip("DATABASE_URL не задан")
    subject_id = uuid.uuid4()
    space_ids = [uuid.uuid4(), uuid.uuid4()]
    owners = [uuid.uuid4(), uuid.uuid4()]
    contents = [f"Batch concurrent {uuid.uuid4()}".encode() for _ in range(2)]
    barrier = Barrier(2)

    def upload(index):
        barrier.wait(timeout=10)
        headers = auth_header(make_token(owners[index]))
        if index == 1 and competitor == "single":
            return client.post(
                f"/spaces/{space_ids[index]}/materials",
                headers=headers,
                files={"file": ("a.txt", contents[0])},
            )
        order = contents if index == 0 else list(reversed(contents))
        return client.post(
            URL,
            data={"space_id": str(space_ids[index])},
            headers=headers,
            files=[("files", (f"{i}.txt", body)) for i, body in enumerate(order)],
        )

    # Как в тесте одиночной загрузки: отдельным соединениям нужны видимые строки.
    # UUID принадлежат только этому тесту; файлы находятся в tmp_path.
    try:
        with database.SessionLocal.begin() as session:
            session.add(Subject(id=subject_id, name=f"batch-concurrent-{subject_id}"))
            session.flush()
            for space_id, owner in zip(space_ids, owners, strict=True):
                session.add(
                    Space(
                        id=space_id,
                        user_id=owner,
                        subject_id=subject_id,
                        title="Batch concurrency",
                    )
                )
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(upload, range(2)))
        assert sorted(response.status_code for response in responses) == [201, 409]
        winning = next(
            response.json() for response in responses if response.status_code == 201
        )
        count = len(winning) if isinstance(winning, list) else 1
        with database.SessionLocal() as session:
            rows = session.scalars(
                select(Material).where(Material.space_id.in_(space_ids))
            ).all()
            assert len(rows) == count
        assert len(list(uploads.iterdir())) == count
    finally:
        with database.SessionLocal.begin() as session:
            session.execute(
                delete(Material).where(
                    Material.space_id.in_(space_ids), Material.user_id.in_(owners)
                )
            )
            session.execute(
                delete(Space).where(Space.id.in_(space_ids), Space.user_id.in_(owners))
            )
            session.execute(delete(Subject).where(Subject.id == subject_id))


def test_openapi_documents_multipart_array_and_atomic_response(client):
    schema = client.get("/openapi.json").json()
    operation = schema["paths"][URL]["post"]
    assert operation["security"] == [{"HTTPBearer": []}]
    assert {"201", "400", "401", "404", "409", "422", "503"} <= set(
        operation["responses"]
    )
    body = operation["requestBody"]["content"]["multipart/form-data"]["schema"][
        "$ref"
    ].split("/")[-1]
    form = schema["components"]["schemas"][body]
    assert set(form["required"]) == {"space_id", "files"}
    assert form["properties"]["space_id"]["format"] == "uuid"
    files = form["properties"]["files"]
    assert files["type"] == "array" and files["items"]["format"] == "binary"
    assert files["minItems"] == 1 and files["maxItems"] == 5
    response = operation["responses"]["201"]["content"]["application/json"]["schema"]
    assert response["type"] == "array" and response["items"]["$ref"].endswith(
        "/MaterialRead"
    )
