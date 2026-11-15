import time
import uuid

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core import database, security
from app.core.config import settings
from app.core.database import get_db
from app.main import app

TEST_SUPABASE_URL = "https://test-project.supabase.co"

# ключ, которым «подписывает Supabase» в тестах, и посторонний ключ для проверки чужой подписи
PROJECT_KEY = ec.generate_private_key(ec.SECP256R1())
FOREIGN_KEY = ec.generate_private_key(ec.SECP256R1())


def make_token(
    sub: str | uuid.UUID | None = None,
    *,
    key=PROJECT_KEY,
    algorithm: str = "ES256",
    expires_in: int = 3600,
    **overrides,
) -> str:
    now = int(time.time())
    claims = {
        "sub": str(sub or uuid.uuid4()),
        "aud": "authenticated",
        "iss": f"{TEST_SUPABASE_URL}/auth/v1",
        "role": "authenticated",
        "email": "student@example.com",
        "iat": now,
        "exp": now + expires_in,
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm=algorithm, headers={"kid": "test-key"})


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def fake_jwks(monkeypatch):
    # вместо JWKS Supabase сервер получает публичный ключ тестового «проекта»
    monkeypatch.setattr(settings, "SUPABASE_URL", TEST_SUPABASE_URL)
    monkeypatch.setattr(security, "get_signing_key", lambda token: PROJECT_KEY.public_key())


@pytest.fixture
def client(fake_jwks):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db_session():
    if database.engine is None:
        pytest.skip("DATABASE_URL не задан")
    # всё, что сделает тест, откатывается: в общей БД ничего не остаётся
    conn = database.engine.connect()
    trans = conn.begin()
    session = Session(bind=conn, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        trans.rollback()
        conn.close()


@pytest.fixture
def db_client(client, db_session):
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        yield client
    finally:
        app.dependency_overrides.pop(get_db, None)
