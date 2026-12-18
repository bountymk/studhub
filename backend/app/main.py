from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import auth, catalog, materials, spaces, subjects, subscriptions, summaries, tests
from app.api import dashboard, jobs, my_materials, password_recovery
from app.api import material_preview, public_spaces
from app.core import database
from app.core.config import settings
from app.core.ml_errors import GenerationUnavailable
from app.observability import RequestLoggingMiddleware, lifespan

app = FastAPI(title="StudyHub API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "Accept-Ranges", "Content-Range", "ETag", "Last-Modified"],
)
app.include_router(auth.router)
app.include_router(password_recovery.router)
app.include_router(dashboard.router)
app.include_router(subjects.router)
# subscriptions подключён раньше spaces: иначе /spaces/subscribed совпадёт с /spaces/{space_id}
app.include_router(subscriptions.router)
app.include_router(spaces.router)
app.include_router(public_spaces.router)
app.include_router(materials.router)
app.include_router(my_materials.router)
app.include_router(catalog.router)
app.include_router(material_preview.router)
app.include_router(jobs.router)
app.include_router(summaries.router)
app.include_router(tests.router)
app.add_middleware(RequestLoggingMiddleware)


@app.exception_handler(GenerationUnavailable)
async def generation_unavailable(request: Request, exc: GenerationUnavailable):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code, "retryable": exc.retryable},
    )


@app.get("/health")
def health():
    """Liveness: the HTTP process is accepting requests."""
    return {"status": "ok"}


@app.get("/health/db", responses={503: {"description": "База данных недоступна"}})
def health_db():
    """Readiness: PostgreSQL can execute a request."""
    if database.engine is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL не задан")
    try:
        with database.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        # детали ошибки не отдаём наружу: в них может быть хост или имя пользователя БД
        raise HTTPException(status_code=503, detail="База данных недоступна")
    return {"status": "ok", "db": "ok"}
