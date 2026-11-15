import uuid

import jwt

from tests.conftest import FOREIGN_KEY, auth_header, make_token


def test_valid_token(client):
    user_id = uuid.uuid4()
    resp = client.get("/auth/me", headers=auth_header(make_token(user_id)))
    assert resp.status_code == 200
    assert resp.json() == {"user_id": str(user_id), "email": "student@example.com"}


def test_no_header(client):
    resp = client.get("/auth/me")
    assert resp.status_code == 401
    assert resp.headers["www-authenticate"] == "Bearer"


def test_expired_token(client):
    token = make_token(expires_in=-60)
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_foreign_signature(client):
    token = make_token(key=FOREIGN_KEY)
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_hs256_token_rejected(client):
    # подмена алгоритма: токен подписан общим секретом, а не ключом проекта
    token = make_token(key="some-shared-secret-at-least-32-bytes!!", algorithm="HS256")
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_unsigned_token_rejected(client):
    token = jwt.encode({"sub": str(uuid.uuid4())}, None, algorithm="none")
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_wrong_audience(client):
    token = make_token(aud="anon")
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_wrong_issuer(client):
    token = make_token(iss="https://other-project.supabase.co/auth/v1")
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_sub_not_uuid(client):
    token = make_token(sub="not-a-uuid")
    assert client.get("/auth/me", headers=auth_header(token)).status_code == 401


def test_garbage_token(client):
    assert client.get("/auth/me", headers=auth_header("abc.def.ghi")).status_code == 401


def test_wrong_scheme(client):
    resp = client.get("/auth/me", headers={"Authorization": f"Basic {make_token()}"})
    assert resp.status_code == 401
