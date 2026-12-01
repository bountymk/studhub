from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials

from app.core import password_recovery
from app.core.security import CurrentUser, bearer_scheme, get_current_user
from app.schemas.auth import PasswordResetConfirm, PasswordResetMessage, PasswordResetRequest


class RecoveryRoute(APIRoute):
    """Never echo password fields or upstream details, including validation failures."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def safe_handler(request: Request):
            try:
                response = await handler(request)
            except RequestValidationError:
                detail = (
                    "Введите корректный email. Лишние поля запрещены."
                    if request.url.path.endswith("/reset-request")
                    else "Проверьте пароль: 8–128 символов, заглавная буква, спецсимвол; пароли должны совпадать. Лишние поля запрещены."
                )
                return JSONResponse(
                    status_code=422,
                    content={"detail": detail},
                    headers={"Cache-Control": "no-store"},
                )
            except HTTPException as error:
                error.headers = {**(error.headers or {}), "Cache-Control": "no-store"}
                raise
            response.headers["Cache-Control"] = "no-store"
            return response

        return safe_handler


router = APIRouter(prefix="/auth/password", tags=["password recovery"], route_class=RecoveryRoute)
ERRORS = {
    422: {"description": "Некорректные данные"},
    429: {"description": "Лимит запросов Supabase; повторить позже"},
    502: {"description": "Ошибка связи или неожиданный ответ Supabase"},
    503: {"description": "Восстановление пароля не настроено"},
    504: {"description": "Истекло время ожидания Supabase"},
}


@router.post(
    "/reset-request", response_model=PasswordResetMessage, status_code=202,
    summary="Запросить письмо восстановления пароля",
    description=(
        "Вход не нужен. Ответ одинаков для существующего и неизвестного email и не гарантирует "
        "доставку письма. Адрес возврата берётся только из PASSWORD_RESET_REDIRECT_URL сервера. "
        "Отправка и одноразовая проверка ссылки выполняются Supabase."
    ),
    responses=ERRORS,
)
async def request_password_reset(payload: PasswordResetRequest):
    await password_recovery.request_reset(payload.email)
    return PasswordResetMessage(message=password_recovery.REQUEST_MESSAGE)


@router.post(
    "/reset-confirm", response_model=PasswordResetMessage,
    summary="Установить новый пароль после восстановления",
    description=(
        "Передайте Bearer access_token сессии, полученной после перехода по ссылке Supabase. "
        "JWT проверяется через JWKS, а Supabase дополнительно проверяет сессию и политику паролей. "
        "Email и user_id не принимаются: меняется только пароль владельца токена. "
        "Как и updateUser Supabase, метод также допускает действующую обычную сессию пользователя."
    ),
    responses={**ERRORS, 401: {"description": "Нет действующего токена или сессии"}},
)
async def confirm_password_reset(
    payload: PasswordResetConfirm,
    user: CurrentUser = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    await password_recovery.confirm_reset(
        user.id, credentials.credentials, payload.new_password.get_secret_value(),
    )
    return PasswordResetMessage(message="Пароль изменён. Войдите с новым паролем.")
