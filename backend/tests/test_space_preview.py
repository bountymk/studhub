import uuid

import pytest

from tests.conftest import auth_header, make_token
from tests.test_space_details import details_data as details_data
from tests.test_summaries import summary_data as summary_data, ml_stub as ml_stub, _post


def preview(client, data, user=None, **params):
    return client.get(
        f"/spaces/{data.target.id}/preview", params=params,
        headers=auth_header(make_token(user or data.owner)),
    )


def test_preview_requires_auth(client):
    assert client.get(f"/spaces/{uuid.uuid4()}/preview").status_code == 401


def test_preview_openapi(client):
    operation = client.get('/openapi.json').json()['paths']['/spaces/{space_id}/preview']['get']
    assert operation['security'] == [{'HTTPBearer': []}]
    assert operation['responses']['200']['content']['application/json']['schema']['$ref'].endswith('/SpaceDetailsRead')
    parameters = {item['name']: item for item in operation['parameters']}
    assert parameters['limit']['schema']['default'] == 10
    assert parameters['space_id']['schema']['format'] == 'uuid'


@pytest.mark.parametrize('public', [False, True])
def test_owner_preview_matches_owner_details(db_client, db_session, details_data, public):
    data = details_data
    data.target.is_public = public
    db_session.flush()
    response = preview(db_client, data)
    assert response.status_code == 200
    original = db_client.get(f'/spaces/{data.target.id}', headers=auth_header(make_token(data.owner)))
    assert response.json() == original.json()


def test_public_preview_hides_private_linked_originals(db_client, db_session, details_data):
    data = details_data
    data.target.is_public = True
    own = data.material(data.target)
    hidden = data.material(data.space(public=False))
    visible = data.material(data.space(public=True))
    for item in (hidden, visible):
        data.link(data.target, item)
    for item in (own, hidden, visible):
        data.summary(item)
        data.quiz(data.target, item)
    db_session.flush()
    response = preview(db_client, data, data.author)
    assert response.status_code == 200
    body = response.json()
    assert {item['id'] for item in body['materials']['items']} == {str(own.id), str(visible.id)}
    assert body['materials']['total'] == 2
    assert {item['material_id'] for item in body['summaries']} == {str(own.id), str(visible.id)}
    assert {item['material_id'] for item in body['tests']} == {str(own.id), str(visible.id)}
    assert str(hidden.id) not in response.text
    # Reading a public preview never grants owner operations.
    headers = auth_header(make_token(data.author))
    assert db_client.get(f'/spaces/{data.target.id}', headers=headers).status_code == 404
    assert db_client.patch(f'/spaces/{data.target.id}', headers=headers, json={'title': 'Changed'}).status_code == 404
    assert db_client.delete(f'/spaces/{data.target.id}', headers=headers).status_code == 404
    for invalid in ({'limit': 0}, {'limit': 101}, {'offset': -1}):
        assert preview(db_client, data, data.author, **invalid).status_code == 422
    page = preview(db_client, data, data.author, limit=1, offset=1).json()
    assert len(page['materials']['items']) == 1 and page['materials']['total'] == 2


def test_private_missing_and_closed_preview_are_indistinguishable(db_client, db_session, details_data):
    data = details_data
    private = preview(db_client, data, data.author)
    missing = db_client.get(f'/spaces/{uuid.uuid4()}/preview', headers=auth_header(make_token(data.author)))
    assert private.status_code == missing.status_code == 404
    assert private.json() == missing.json()
    data.target.is_public = True
    db_session.flush()
    assert preview(db_client, data, data.author).status_code == 200
    data.target.is_public = False
    db_session.flush()
    assert preview(db_client, data, data.author).status_code == 404


def test_public_preview_summary_requires_all_sources_to_remain_readable(
    db_client, db_session, summary_data, ml_stub,
):
    data = summary_data
    data.target.is_public = True
    data.original.is_public = True
    source = data.space(public=True)
    material = data.material(source, b'Linked source for summary')
    data.link(data.target, material)
    assert _post(db_client, data).status_code == 200
    response = preview(db_client, data, data.other)
    assert response.status_code == 200 and response.json()['space_summary'] is not None
    material.is_public = False
    db_session.flush()
    assert preview(db_client, data, data.other).json()['space_summary'] is None
    assert preview(db_client, data).json()['space_summary'] is not None
