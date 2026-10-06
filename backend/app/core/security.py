import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

# Supabase подписывает токены асимметрично (ECC P-256), поэтому принимаем только ES256.
# Явный список защищает от подмены алгоритма (alg=none, HS256 с публичным ключом).
ALGORITHMS = ["ES256"]
AUDIENCE = "authenticated"

# auto_error=False: без заголовка FastAPI сам вернул бы 403, а нам нужен 401
bearer_scheme = HTTPBearer(auto_error=False)

_jwks_client: jwt.PyJWKClient | None = None


def _get_jwks_client() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        # ключи кэшируются в памяти на 10 минут; при неизвестном kid клиент сам перезапросит JWKS
        _jwks_client = jwt.PyJWKClient(
            f"{settings.SUPABASE_URL}/auth/v1/.well-known/jwks.json",
            cache_jwk_set=True,
            lifespan=600,
            timeout=10,
        )
    return _jwks_client


def get_signing_key(token: str):
    return _get_jwks_client().get_signing_key_from_jwt(token).key


@dataclass
class CurrentUser:
    id: uuid.UUID
    email: str | None


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Требуется авторизация",
        headers={"WWW-Authenticate": "Bearer"},
    )


def decode_token(token: str) -> dict:
    return jwt.decode(
        token,
        get_signing_key(token),
        algorithms=ALGORITHMS,
        audience=AUDIENCE,
        issuer=f"{settings.SUPABASE_URL}/auth/v1",
        options={"require": ["exp", "sub", "aud", "iss"]},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    if credentials is None or not settings.SUPABASE_URL:
        raise _unauthorized()
    try:
        claims = decode_token(credentials.credentials)
        user_id = uuid.UUID(claims["sub"])
    except Exception:
        # причину не раскрываем клиенту: просрочен, чужая подпись, битый токен — всё 401
        raise _unauthorized()
    return CurrentUser(id=user_id, email=claims.get("email"))
