import logging
import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

logger = logging.getLogger(__name__)

# Supabase подписывает токены асимметрично (ECC P-256), поэтому принимаем только ES256.
# Явный список защищает от подмены алгоритма (alg=none, HS256 с публичным ключом).
ALGORITHMS = ["ES256"]
AUDIENCE = "authenticated"
# допуск на рассинхрон часов между сервером и Supabase, секунды
LEEWAY_SECONDS = 10

# auto_error=False: без заголовка FastAPI сам вернул бы 403, а нам нужен 401
bearer_scheme = HTTPBearer(auto_error=False)

_jwks_client: jwt.PyJWKClient | None = None


def _supabase_url() -> str:
    # убираем завершающий "/", иначе issuer не совпадёт и все токены будут отклоняться
    return (settings.SUPABASE_URL or "").strip().rstrip("/")


def _get_jwks_client() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        # ключи кэшируются в памяти на 10 минут; при неизвестном kid клиент сам перезапросит JWKS
        _jwks_client = jwt.PyJWKClient(
            f"{_supabase_url()}/auth/v1/.well-known/jwks.json",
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
        issuer=f"{_supabase_url()}/auth/v1",
        leeway=LEEWAY_SECONDS,
        options={"require": ["exp", "sub", "aud", "iss"]},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    if credentials is None:
        raise _unauthorized()

    if not _supabase_url():
        # ошибка настройки сервера, а не вина клиента: не маскируем её под 401
        logger.error("SUPABASE_URL не задан в .env, проверка токенов невозможна")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Авторизация не настроена",
        )

    try:
        claims = decode_token(credentials.credentials)
        user_id = uuid.UUID(claims["sub"])
    except jwt.PyJWKClientConnectionError:
        # Supabase недоступен: это не проблема токена, фронт не должен разлогинивать пользователя
        # (ловим раньше общего Exception, потому что это подкласс PyJWKClientError)
        logger.error("Не удалось получить ключи Supabase (JWKS)")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Сервис авторизации недоступен",
        )
    except Exception as exc:
        # клиенту причину не раскрываем: просрочен, чужая подпись, битый токен, неизвестный kid
        # в лог пишем только тип ошибки, сам токен никогда
        logger.info("Токен отклонён: %s", type(exc).__name__)
        raise _unauthorized()

    return CurrentUser(id=user_id, email=claims.get("email"))