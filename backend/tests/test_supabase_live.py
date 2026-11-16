"""Проверка с настоящим токеном Supabase и настоящими ключами JWKS.

Пропускается, если в backend/.env нет данных тестового пользователя или Supabase недоступен.
"""
import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from scripts.get_token import get_access_token


@pytest.fixture(scope="module")
def real_token():
    try:
        return get_access_token()
    except Exception as e:
        pytest.skip(f"не удалось получить токен Supabase: {type(e).__name__}")


def test_real_token_is_es256(real_token):
    header = jwt.get_unverified_header(real_token)
    assert header["alg"] == "ES256"
    assert "kid" in header


def test_real_token_accepted(real_token):
    if not settings.SUPABASE_URL:
        pytest.skip("SUPABASE_URL не задан")
    sub = jwt.decode(real_token, options={"verify_signature": False})["sub"]
    with TestClient(app) as client:
        resp = client.get("/auth/me", headers={"Authorization": f"Bearer {real_token}"})
    assert resp.status_code == 200
    assert resp.json()["user_id"] == sub
