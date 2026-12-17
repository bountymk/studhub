from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.documents import router as documents_router
from app.api.health import router as health_router
from app.api.tests import router as tests_router
from app.core.config import get_settings
from app.core.errors import RETRYABLE_CODES, MLServiceError
from app.observability import RequestLoggingMiddleware, lifespan


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
        description="ML-сервис StudyHub: обработка документов, генерация тестов и разбор ответов.",
    )
    application.include_router(health_router)
    application.include_router(documents_router)
    application.include_router(tests_router)
    application.add_middleware(RequestLoggingMiddleware)

    @application.exception_handler(MLServiceError)
    async def service_error(request: Request, exc: MLServiceError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {"code": exc.code, "message": exc.message},
                "retryable": exc.code in RETRYABLE_CODES,
            },
        )

    @application.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"error": {"code": "invalid_request", "message": "Проверьте поля запроса."}},
        )

    return application


app = create_app()
