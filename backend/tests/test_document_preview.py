import io
import uuid
from contextlib import nullcontext
from types import SimpleNamespace
from zipfile import ZipFile

import httpx
import pytest

from app.api import materials
from app.core import preview_ml
from tests import test_materials as fixtures
from tests.conftest import auth_header, make_token

upload_dir = fixtures.upload_dir
owner = fixtures.owner
space = fixtures.space


def docx(xml=None):
    content = io.BytesIO()
    with ZipFile(content, 'w') as archive:
        archive.writestr('[Content_Types].xml', '<Types/>')
        if xml is not None:
            archive.writestr('word/document.xml', xml)
    return content.getvalue()


@pytest.mark.parametrize('content,expected', [
    (docx('<!DOCTYPE doc [<!ENTITY e "private">]><doc>&e;</doc>'), 422),
    (docx('<!ENTITY e "private"><doc/>'), 422),
    (docx('<!DOCTYPE doc [<!ENTITY e "private">]><doc>&e;</doc>'.encode('utf-16-le')), 422),
    (docx('<doc>'), 422),
    (docx(), 422),
    (b'broken zip', 422),
    (docx('<doc>' + 'x' * (4 * 1024 * 1024) + '</doc>'), 413),
], ids=['dtd', 'entity', 'utf16', 'malformed-xml', 'missing-document', 'broken-zip', 'large-member'])
def test_docx_preview_rejects_unsafe_or_invalid_content(db_client, space, owner, content, expected):
    uploaded = fixtures._upload(db_client, space, owner, 'document.docx', content)
    assert uploaded.status_code == 201
    path = f"/materials/{uploaded.json()['id']}/preview"
    response = db_client.get(path, headers=auth_header(make_token(owner)))
    assert response.status_code == expected
    assert set(response.json()) == {'detail'}
    assert 'private' not in response.text


def test_docx_preview_authorization_publicity_and_missing_file(db_client, db_session, space, owner, upload_dir):
    uploaded = fixtures._upload(db_client, space, owner, 'document.docx', docx('<doc/>')).json()
    path = f"/materials/{uploaded['id']}/preview"
    assert db_client.get(path).status_code == 401
    other = auth_header(make_token(uuid.uuid4()))
    assert db_client.get(path, headers=other).status_code == 404
    space.is_public = True
    db_session.flush()
    assert db_client.get(path, headers=other).status_code == 200
    space.is_public = False
    db_session.flush()
    assert db_client.get(path, headers=other).status_code == 404
    (upload_dir / f"{uploaded['id']}.docx").unlink()
    assert db_client.get(path, headers=auth_header(make_token(owner))).status_code == 404


def test_document_preview_rejects_other_formats(db_client, space, owner):
    uploaded = fixtures._upload(db_client, space, owner).json()
    response = db_client.get(f"/materials/{uploaded['id']}/preview", headers=auth_header(make_token(owner)))
    assert response.status_code == 415


def test_upload_indexes_preview_and_public_read_uses_saved_structure(
    db_client, db_session, space, owner, upload_dir, monkeypatch,
):
    scheduled = []
    requests = []

    async def record(material_id):
        scheduled.append(material_id)

    structure = {
        "format": "txt",
        "page_count": 1,
        "sections": [{"title": "Introduction", "level": 1, "page": 1, "line": 0}],
        "pages": ["# Introduction\nContent"],
    }

    def ml_transport(request):
        assert request.url.path == "/v1/documents/structure"
        assert "authorization" not in request.headers
        assert b"# Introduction" in request.read()
        requests.append(request)
        if len(requests) == 1:
            return httpx.Response(503)
        return httpx.Response(200, json=structure)

    monkeypatch.setattr(materials, "index_material_structure", record)
    monkeypatch.setattr(preview_ml, "SessionLocal", SimpleNamespace(begin=lambda: nullcontext(db_session)))
    monkeypatch.setattr(
        preview_ml, "_ml_client", lambda: httpx.Client(transport=httpx.MockTransport(ml_transport)),
    )
    uploaded = fixtures._upload(
        db_client, space, owner, "notes.txt", b"# Introduction\nContent",
    )
    assert uploaded.status_code == 201
    material_id = uuid.UUID(uploaded.json()["id"])
    assert scheduled == [material_id]
    path = f"/materials/{material_id}/structure"
    assert db_client.get(path).status_code == 401
    headers = auth_header(make_token(uuid.uuid4()))
    assert db_client.get(path, headers=headers).status_code == 404

    preview_ml._index_structure(material_id)
    own_response = db_client.get(path, headers=auth_header(make_token(owner)))
    assert own_response.json() == {"status": "pending", "structure": None}
    assert scheduled == [material_id, material_id]

    preview_ml._index_structure(material_id)
    preview_ml._index_structure(material_id)
    assert len(requests) == 2  # A saved result prevents repeat extraction.
    space.is_public = True
    db_session.flush()
    result = db_client.get(path, headers=headers)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert result.json() == {"status": "ready", "structure": structure}
    assert scheduled == [material_id, material_id]
