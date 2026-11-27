import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.core.config import settings
from app.core.security import CurrentUser, get_current_user
from app.schemas.auth import Me

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=Me)
def me(user: CurrentUser = Depends(get_current_user)):
    return Me(user_id=user.id, email=user.email)


@router.api_route("/v1/{action}", methods=["GET", "POST"], include_in_schema=False)
async def auth_gateway(action: str, request: Request):
    allowed = {"POST": {"token", "signup", "logout"}, "GET": {"user"}}
    if action not in allowed.get(request.method, set()):
        raise HTTPException(status_code=404)

    params = {}
    if action == "token":
        grant = request.query_params.get("grant_type")
        if grant not in {"password", "refresh_token"}:
            raise HTTPException(status_code=400, detail="Неподдерживаемый способ входа")
        params["grant_type"] = grant
    elif action == "logout":
        scope = request.query_params.get("scope", "global")
        if scope not in {"global", "local", "others"}:
            raise HTTPException(status_code=400, detail="Некорректный тип завершения сессии")
        params["scope"] = scope

    key = settings.SUPABASE_PUBLISHABLE_KEY
    if not settings.SUPABASE_URL or not key:
        raise HTTPException(status_code=503, detail="Сервис входа недоступен")
    headers = {"apikey": key, "Content-Type": "application/json"}
    authorization = request.headers.get("Authorization")
    if authorization and authorization != "Bearer studyhub-auth-gateway":
        headers["Authorization"] = authorization

    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 65536:
            raise HTTPException(status_code=413, detail="Слишком большой запрос")
        body.extend(chunk)

    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False, trust_env=False) as client:
            upstream = await client.request(
                request.method,
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/{action}",
                params=params,
                headers=headers,
                content=bytes(body) or None,
            )
    except httpx.RequestError:
        raise HTTPException(status_code=502, detail="Сервис входа недоступен") from None
    if upstream.is_redirect:
        raise HTTPException(status_code=502, detail="Неожиданный ответ сервиса входа")
    return Response(
        upstream.content,
        status_code=upstream.status_code,
        headers={"Cache-Control": "no-store"},
        media_type="application/json",
    )
