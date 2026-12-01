"""Password recovery via Supabase; no local password storage or database writes."""

import json
import uuid

import httpx
from fastapi import HTTPException

from app.core.config import settings

MAX_RESPONSE_BYTES = 64 * 1024
SERVICE_UNAVAILABLE = "Сервис восстановления пароля недоступен"
REQUEST_MESSAGE = "Если аккаунт с такой почтой существует, на неё придёт письмо с инструкцией."


def _auth_client():
    return httpx.AsyncClient(timeout=10, trust_env=False, follow_redirects=False)


def _validated_url(value, *, redirect=False):
    try:
        url = httpx.URL(value)
        if (
            not url.host or url.scheme not in {"https", "http"}
            or url.userinfo or url.query or url.fragment
            or any(char.isspace() or ord(char) < 32 for char in value)
            or (url.scheme == "http" and url.host not in {"localhost", "127.0.0.1", "::1"})
            or (redirect and url.path in {"", "/"})
        ):
            raise ValueError("Invalid configured URL")
    except (ValueError, httpx.InvalidURL):
        raise HTTPException(status_code=503, detail=SERVICE_UNAVAILABLE) from None
    return url


def _headers():
    if not settings.SUPABASE_PUBLISHABLE_KEY.strip():
        raise HTTPException(status_code=503, detail=SERVICE_UNAVAILABLE)
    return {"apikey": settings.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json"}


async def _request(method, action, *, body, bearer=None, params=None):
    base = _validated_url(settings.SUPABASE_URL)
    headers = _headers()
    if bearer is not None:
        headers["Authorization"] = f"Bearer {bearer}"
    try:
        async with _auth_client() as client:
            async with client.stream(
                method, f"{str(base).rstrip('/')}/auth/v1/{action}",
                json=body, headers=headers, params=params,
            ) as response:
                content = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(content) + len(chunk) > MAX_RESPONSE_BYTES:
                        raise HTTPException(status_code=502, detail=SERVICE_UNAVAILABLE)
                    content.extend(chunk)
                try:
                    result = json.loads(content) if content else {}
                except (ValueError, UnicodeError, RecursionError):
                    result = None
                return response.status_code, result, response.headers.get("Retry-After")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Истекло время ожидания сервиса восстановления пароля") from None
    except httpx.RequestError:
        raise HTTPException(status_code=502, detail=SERVICE_UNAVAILABLE) from None


def _rate_limited(retry_after):
    headers = None
    if retry_after and retry_after.isascii() and retry_after.isdigit() and len(retry_after) <= 6:
        headers = {"Retry-After": retry_after}
    raise HTTPException(
        status_code=429, detail="Слишком много запросов. Попробуйте позже.", headers=headers,
    )


async def request_reset(email):
    redirect = _validated_url(settings.PASSWORD_RESET_REDIRECT_URL, redirect=True)
    code, body, retry_after = await _request(
        "POST", "recover", body={"email": email}, params={"redirect_to": str(redirect)},
    )
    if code in {200, 204} and isinstance(body, dict):
        return
    # Supabase normally returns success for unknown accounts. Keep the same public response
    # if an installation explicitly returns one of these account-not-found errors.
    if code in {400, 403, 404, 422} and isinstance(body, dict) and body.get("error_code") in {
        "user_not_found", "email_not_found", "user_banned", "email_not_confirmed",
    }:
        return
    if code == 429:
        _rate_limited(retry_after)
    if code in {401, 403}:
        raise HTTPException(status_code=503, detail=SERVICE_UNAVAILABLE)
    raise HTTPException(status_code=502, detail=SERVICE_UNAVAILABLE)


async def confirm_reset(user_id, bearer, new_password):
    code, body, retry_after = await _request(
        "PUT", "user", body={"password": new_password}, bearer=bearer,
    )
    if code == 200 and isinstance(body, dict):
        try:
            returned_id = uuid.UUID(str(body.get("id", "")))
        except ValueError:
            returned_id = None
        if returned_id == user_id:
            return
        raise HTTPException(status_code=502, detail=SERVICE_UNAVAILABLE)
    if code in {401, 403, 404}:
        raise HTTPException(
            status_code=401, detail="Сессия восстановления недействительна или истекла",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if code in {400, 422}:
        raise HTTPException(
            status_code=422,
            detail="Сервис отклонил новый пароль. Проверьте требования к паролю или запросите новое письмо восстановления.",
        )
    if code == 429:
        _rate_limited(retry_after)
    raise HTTPException(status_code=502, detail=SERVICE_UNAVAILABLE)
