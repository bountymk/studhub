import io
import uuid

import pytest
from pypdf import PdfWriter
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.material_structure_worker import process_next
from app.models import Material
from tests import test_materials as fixtures
from tests.conftest import auth_header, make_token
from tests.test_document_preview import docx

upload_dir = fixtures.upload_dir
owner = fixtures.owner
space = fixtures.space


def bookmarked_pdf():
    stream = io.BytesIO()
    writer = PdfWriter()
    for _ in range(3):
        writer.add_blank_page(width=100, height=100)
    chapter = writer.add_outline_item("Введение", 0)
    writer.add_outline_item("Термины", 2, parent=chapter)
    writer.write(stream)
    return stream.getvalue()


WORD_DOCUMENT = """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Введение 📘</w:t></w:r></w:p>
<w:p><w:r><w:br w:type="page"/><w:lastRenderedPageBreak/></w:r></w:p>
<w:p><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:r><w:t>Термины</w:t></w:r></w:p>
</w:body></w:document>"""


@pytest.mark.parametrize(
    "file_type,content,expected_pages,second_section",
    [
        ("pdf", bookmarked_pdf(), 3, {"title": "Термины", "page": 3, "level": 2}),
        (
            "docx", docx(WORD_DOCUMENT), 2,
            {"title": "Термины", "page": 2, "level": 2, "offset": 14},
        ),
        (
            "txt", "\ufeff# Введение 📘\r\n\f## Термины".encode(), 2,
            {"title": "Термины", "page": 2, "level": 2, "offset": 16},
        ),
    ],
    ids=("pdf", "docx", "txt"),
)
def test_upload_structure_is_indexed_after_response(
    db_client, db_session, space, owner, upload_dir, file_type, content, expected_pages, second_section
):
    headers = auth_header(make_token(owner))
    response = fixtures._upload(db_client, space, owner, f"outline.{file_type}", content)
    assert response.status_code == 201
    assert response.json()["page_count"] is None
    material_id = response.json()["id"]
    path = f"/api/v1/catalog/materials/{material_id}/preview-structure"
    assert db_client.get(path).status_code == 401
    assert db_client.get(path, headers=auth_header(make_token(uuid.uuid4()))).status_code == 403
    pending = db_client.get(path, headers=headers)
    assert pending.json() == {"status": "pending"}
    assert pending.headers["cache-control"] == "no-store"

    factory = sessionmaker(bind=db_session.connection(), join_transaction_mode="create_savepoint")
    assert process_next(factory, settings.upload_dir_path)
    assert not process_next(factory, settings.upload_dir_path)
    db_session.expire_all()
    result = db_client.get(path, headers=headers).json()
    assert result["status"] == "ready"
    assert result["page_count"] == expected_pages
    assert result["sections"][0]["title"].startswith("Введение")
    assert result["sections"][1] == second_section
    assert db_session.get(Material, uuid.UUID(material_id)).page_count == expected_pages

    if file_type == "docx":
        text = db_client.get(f"/materials/{material_id}/preview", headers=headers).json()["text"]
        start = second_section["offset"] * 2
        assert text.encode("utf-16-le")[start:].decode("utf-16-le").startswith("Термины")


def test_broken_file_does_not_hold_up_pending_queue(db_client, db_session, space, owner, upload_dir):
    headers = auth_header(make_token(owner))
    fixtures._upload(db_client, space, owner, "notes.txt", b"# Introduction")
    failed = fixtures._upload(db_client, space, owner, "bad.pdf", b"broken pdf").json()
    factory = sessionmaker(bind=db_session.connection(), join_transaction_mode="create_savepoint")
    assert process_next(factory, settings.upload_dir_path)
    assert process_next(factory, settings.upload_dir_path)
    assert not process_next(factory, settings.upload_dir_path)
    db_session.expire_all()
    path = f"/api/v1/catalog/materials/{failed['id']}/preview-structure"
    assert db_client.get(path, headers=headers).json() == {"status": "unavailable"}
