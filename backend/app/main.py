from fastapi import FastAPI, HTTPException
from sqlalchemy import text

from app.api import spaces, subjects
from app.core import database

app = FastAPI(title="StudyHub API")
app.include_router(subjects.router)
app.include_router(spaces.router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    if database.engine is None:
        raise HTTPException(status_code=503, detail="DATABASE_URL не задан")
    try:
        with database.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        # детали ошибки не отдаём наружу: в них может быть хост или имя пользователя БД
        raise HTTPException(status_code=503, detail="База данных недоступна")
    return {"status": "ok", "db": "ok"}
