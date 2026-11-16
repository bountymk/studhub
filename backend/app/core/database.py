from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings

# pool_pre_ping проверяет соединение перед использованием, чтобы не ловить "оборванные" коннекты
engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True) if settings.DATABASE_URL else None

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class Base(DeclarativeBase):
    pass


def get_db():
    if engine is None:
        raise RuntimeError("DATABASE_URL не задан в backend/.env")
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
