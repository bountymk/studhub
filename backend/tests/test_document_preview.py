import io
import uuid
from zipfile import ZipFile

import pytest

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
    assert db_client.get(path, headers=other).status_code == 404
    privacy_path = f"/api/v1/materials/{uploaded['id']}/privacy"
    owner_headers = auth_header(make_token(owner))
    assert db_client.patch(privacy_path, json={"is_public": True}, headers=owner_headers).status_code == 200
    assert db_client.get(path, headers=other).status_code == 200
    space.is_public = False
    db_session.flush()
    assert db_client.get(path, headers=other).status_code == 200
    assert db_client.patch(privacy_path, json={"is_public": False}, headers=owner_headers).status_code == 200
    assert db_client.get(path, headers=other).status_code == 404
    (upload_dir / f"{uploaded['id']}.docx").unlink()
    assert db_client.get(path, headers=auth_header(make_token(owner))).status_code == 404


def test_document_preview_rejects_other_formats(db_client, space, owner):
    uploaded = fixtures._upload(db_client, space, owner).json()
    response = db_client.get(f"/materials/{uploaded['id']}/preview", headers=auth_header(make_token(owner)))
    assert response.status_code == 415
