import pytest

from tests.conftest import auth_header, make_token


@pytest.mark.parametrize("title", ["   ", "Заголовок\x00", "Две\nстроки"])
def test_invalid_space_title_is_rejected(client, title):
    headers = auth_header(make_token())
    identifier = "00000000-0000-0000-0000-000000000001"
    assert client.post(
        "/spaces", json={"title": title, "subject_id": identifier}, headers=headers
    ).status_code == 422
    assert client.patch(
        f"/spaces/{identifier}", json={"title": title}, headers=headers
    ).status_code == 422


@pytest.mark.parametrize("path", ["/api/v1/materials", "/api/v1/users/me/materials"])
def test_search_rejects_nul_before_querying_database(client, path):
    assert client.get(
        path, params={"search": "bad\x00query"}, headers=auth_header(make_token())
    ).status_code == 422
