"""Замер p95 каталога на 20 000 материалах в отдельной временной PostgreSQL-базе.

Запуск из backend: python scripts/benchmark_catalog.py.
Для DATABASE_URL нужна роль с правом CREATEDB. Временная база удаляется в finally.
"""
import json
import math
import platform
import sys
import uuid
from pathlib import Path
from statistics import median
from time import perf_counter

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings


def main() -> int:
    database_name = "studyhub_catalog_benchmark_" + uuid.uuid4().hex
    original_url = make_url(settings.DATABASE_URL)
    admin = create_engine(original_url, isolation_level="AUTOCOMMIT")
    benchmark_engine = None
    created = False
    try:
        with admin.connect() as connection:
            version = int(connection.scalar(text("SHOW server_version_num")))
            connection.exec_driver_sql(f'CREATE DATABASE "{database_name}" TEMPLATE template0')
            created = True
        benchmark_url = original_url.set(database=database_name)
        benchmark_engine = create_engine(benchmark_url)
        with benchmark_engine.begin() as connection:
            for filename in ["01_schema.sql", "02_seed_subjects.sql"]:
                sql = (Path(__file__).resolve().parents[2] / "db" / "init" / filename).read_text(encoding="utf-8")
                if version < 170000:
                    sql = sql.replace("SET transaction_timeout = 0;", "")
                connection.exec_driver_sql(sql)
            connection.execute(text("""
                WITH subjects AS (
                    SELECT id, row_number() OVER (ORDER BY id) AS position,
                        count(*) OVER () AS total FROM public.subject
                )
                INSERT INTO public.space (user_id, subject_id, title, is_public)
                SELECT gen_random_uuid(), subjects.id, 'Benchmark space ' || n, n % 2 = 0
                FROM generate_series(1, 200) AS n
                JOIN subjects ON subjects.position = (n - 1) % subjects.total + 1
            """))
            connection.execute(text("""
                INSERT INTO public.material (space_id, subject_id, user_id, is_public, title, created_at)
                SELECT space.id, space.subject_id, space.user_id, space.is_public,
                    CASE WHEN n % 3 = 0 THEN 'Алгебра ' ELSE 'Лекция ' END || lpad(n::text, 5, '0'),
                    TIMESTAMPTZ '2026-01-01 00:00:00+00' + n * INTERVAL '1 second'
                FROM public.space CROSS JOIN generate_series(1, 100) AS n
            """))
            connection.execute(text("ANALYZE public.material"))
            connection.execute(text("ANALYZE public.space"))
            subject_id = str(connection.scalar(text("SELECT subject_id FROM public.space WHERE is_public LIMIT 1")))

        settings.DATABASE_URL = benchmark_url.render_as_string(hide_password=False)
        from fastapi.testclient import TestClient
        from app.core import security
        from app.main import app
        from tests.conftest import PROJECT_KEY, TEST_SUPABASE_URL, auth_header, make_token

        settings.SUPABASE_URL = TEST_SUPABASE_URL
        security.get_signing_key = lambda token: PROJECT_KEY.public_key()
        headers = auth_header(make_token())
        cases = {
            "date_desc_20": {},
            "title_asc_100": {"sort": "title_asc", "limit": 100},
            "subject_search": {"subject_id": subject_id, "search": "алгебра", "sort": "title_asc"},
            "offset_9000": {"offset": 9000},
        }
        print(json.dumps({
            "os": platform.platform(), "python": platform.python_version(), "postgres_version_num": version,
            "materials": 20000, "public_materials": 10000, "spaces": 200,
            "concurrency": 1, "warmup_per_case": 10, "samples_per_case": 100,
            "transport": "TestClient", "auth": "ES256 with local signing key",
        }, ensure_ascii=False), flush=True)
        passed = True
        with TestClient(app) as client:
            for name, params in cases.items():
                samples = []
                for iteration in range(110):
                    started = perf_counter()
                    response = client.get("/api/v1/materials", params=params, headers=headers)
                    elapsed_ms = (perf_counter() - started) * 1000
                    response.raise_for_status()
                    if iteration >= 10:
                        samples.append(elapsed_ms)
                p95 = sorted(samples)[math.ceil(len(samples) * 0.95) - 1]
                passed = passed and p95 < 200
                print(json.dumps({
                    "case": name, "median_ms": round(median(samples), 2),
                    "p95_ms": round(p95, 2), "max_ms": round(max(samples), 2),
                    "total": response.json()["total"],
                }), flush=True)
        return 0 if passed else 1
    finally:
        from app.core import database
        if database.engine is not None:
            database.engine.dispose()
        if benchmark_engine is not None:
            benchmark_engine.dispose()
        if created:
            with admin.connect() as connection:
                connection.exec_driver_sql(f'DROP DATABASE "{database_name}"')
            print("Removed temporary benchmark database", flush=True)
        admin.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
