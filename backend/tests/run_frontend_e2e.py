"""Браузерные тесты с настоящим API и отдельной временной PostgreSQL-базой."""
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import settings


def available_port(excluded: int | None = None) -> int:
    # Высокие порты подходят для HTTP в браузере и обходят системные сервисы.
    for _ in range(100):
        port = 20000 + secrets.randbelow(40000)
        if port == excluded:
            continue
        try:
            with socket.socket() as listener:
                listener.bind(("127.0.0.1", port))
                return port
        except OSError:
            continue
    raise RuntimeError("Не удалось найти свободный HTTP-порт для тестов")


def main() -> int:
    backend = Path(__file__).resolve().parents[1]
    repo = backend.parent
    database_name = "studyhub_frontend_e2e_" + uuid.uuid4().hex
    original_url = make_url(settings.DATABASE_URL)
    assert original_url.host in {"localhost", "127.0.0.1", "::1"}
    admin = create_engine(original_url, isolation_level="AUTOCOMMIT")
    setup = None
    server = None
    thread = None
    created = False
    try:
        with admin.connect() as connection:
            version = int(connection.scalar(text("SHOW server_version_num")))
            connection.exec_driver_sql(f'CREATE DATABASE "{database_name}" TEMPLATE template0')
            created = True
        test_url = original_url.set(database=database_name)
        settings.DATABASE_URL = test_url.render_as_string(hide_password=False)
        setup = create_engine(test_url)
        with setup.begin() as connection:
            for name in ["01_schema.sql", "02_seed_subjects.sql"]:
                sql = (repo / "db" / "init" / name).read_text(encoding="utf-8")
                if version < 170000:
                    sql = sql.replace("SET transaction_timeout = 0;", "")
                connection.exec_driver_sql(sql)

        import uvicorn
        from fastapi import HTTPException, Request
        from reportlab.pdfgen import canvas
        from app.core import database, security
        from app.main import app
        from app.models import Material, Space
        from tests.conftest import PROJECT_KEY, TEST_SUPABASE_URL, make_token
        from tests.test_summaries import _result as summary_result
        from tests.test_tests_api import document as test_document
        from tests.test_tests_api import review as test_review

        owner = uuid.uuid4()
        other = uuid.uuid4()
        backend_port = available_port()
        frontend_port = available_port(backend_port)
        origin = f"http://127.0.0.1:{frontend_port}"
        settings.ML_SERVICE_URL = f"http://127.0.0.1:{backend_port}/__ml_stub__"
        # CORS middleware уже создан при импорте приложения.
        for middleware in app.user_middleware:
            if "allow_origins" in middleware.kwargs:
                middleware.kwargs["allow_origins"] = [origin]
        settings.SUPABASE_URL = TEST_SUPABASE_URL
        settings.MAX_UPLOAD_SIZE_MB = 1
        settings.MATERIAL_LINK_SECRET = type(settings.MATERIAL_LINK_SECRET)(secrets.token_urlsafe(32))
        security.get_signing_key = lambda token: PROJECT_KEY.public_key()
        with tempfile.TemporaryDirectory(prefix="studyhub-e2e-uploads-") as directory:
            pdf_fixture = Path(directory) / "e2e-source.pdf"
            pdf = canvas.Canvas(str(pdf_fixture))
            for page in (1, 2):
                pdf.drawString(50, 750, f"StudyHub source page {page}")
                pdf.showPage()
            pdf.save()
            settings.UPLOAD_DIR = Path(directory)
            with database.SessionLocal.begin() as session:
                subject = session.scalar(text("SELECT id FROM public.subject WHERE name = 'Математика'"))
                own_space = Space(user_id=owner, subject_id=subject, title="Личные материалы", is_public=False)
                public_space = Space(user_id=other, subject_id=subject, title="Публичные лекции", is_public=True)
                private_space = Space(user_id=other, subject_id=subject, title="Закрытое пространство", is_public=False)
                session.add_all([own_space, public_space, private_space])
                session.flush()
                for index in range(12):
                    material_id = uuid.uuid4()
                    content = f"public-content-{index}".encode()
                    material = Material(
                        id=material_id, space_id=public_space.id, subject_id=subject, user_id=other,
                        title=f"Публичный материал {index:02}", authors="Иванов И.",
                        description=f"Описание лекции {index}", file_type="txt", file_size_bytes=len(content),
                        file_url=f"/materials/{material_id}/file", created_at=datetime(2026, 1, index + 1, tzinfo=timezone.utc),
                    )
                    session.add(material)
                    (settings.UPLOAD_DIR / f"{material_id}.txt").write_bytes(content)
                material_id = uuid.uuid4()
                session.add(Material(
                    id=material_id, space_id=private_space.id, subject_id=subject, user_id=other,
                    title="Секретный материал", authors="Скрытый автор", file_type="txt",
                    file_url=f"/materials/{material_id}/file",
                ))
                (settings.UPLOAD_DIR / f"{material_id}.txt").write_bytes(b"private-content")

            @app.get("/__test__/session", include_in_schema=False)
            def test_session(other_user: bool = False):
                user_id = other if other_user else owner
                email = "other@example.test" if other_user else "owner@example.test"
                return {
                    "access_token": make_token(user_id, email=email), "refresh_token": "e2e-refresh-token",
                    "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600,
                    "user": {"id": str(user_id), "aud": "authenticated", "role": "authenticated",
                             "email": email, "created_at": "2026-01-01T00:00:00Z"},
                }

            # Only the provider boundary is replaced; browser requests use real API/DB/auth.
            @app.post("/__ml_stub__/v1/documents/structure", include_in_schema=False)
            async def structure_stub(request: Request):
                assert "authorization" not in request.headers
                async with request.form() as form:
                    file = form["file"]
                    if not file.filename.endswith(".pdf"):
                        raise HTTPException(status_code=415)
                return {
                    "format": "pdf",
                    "page_count": 2,
                    "sections": [{"title": "Вторая глава", "level": 1, "page": 2, "line": None}],
                    "pages": None,
                }

            @app.post("/__ml_stub__/v1/spaces/{space_id}/summary", include_in_schema=False)
            async def summary_stub(space_id: uuid.UUID, request: Request):
                import hashlib

                assert "authorization" not in request.headers
                form = await request.form()
                files = form.getlist("files")
                identifiers = form.getlist("material_ids")
                sources = []
                for file, identifier in zip(files, identifiers, strict=True):
                    content = await file.read()
                    sources.append({"material_id": str(identifier), "source": {
                        "filename": file.filename, "format": file.filename.rsplit(".", 1)[1],
                        "sha256": hashlib.sha256(content).hexdigest(), "size_bytes": len(content),
                        "text_characters": len(content), "page_count": None, "warnings": [],
                    }})
                options = {name: str(form[name]) for name in ("length", "max_words", "language") if name in form}
                return summary_result(space_id, sources, options)

            @app.post("/__ml_stub__/v1/tests/generate/batch", include_in_schema=False)
            async def test_stub(request: Request):
                assert "authorization" not in request.headers
                form = await request.form()
                fields = {name: [str(item) for item in form.getlist(name)] for name in ("material_ids", "source_urls", "types")}
                fields.update(count=str(form["count"]), difficulty=str(form["difficulty"]))
                document = test_document(uuid.UUID(str(form["test_id"])), fields)
                for problem in document["questions"]:
                    problem["source"]["section"]["page"] = 2
                    problem["source"]["section"]["page_number"] = 2
                return document

            @app.post("/__ml_stub__/v1/tests/review", include_in_schema=False)
            async def test_review_stub(request: Request):
                assert "authorization" not in request.headers
                submission = await request.json()
                return test_review(submission["test"], submission["answers"])

            server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=backend_port, log_level="warning"))
            thread = threading.Thread(target=server.run, daemon=True)
            thread.start()
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.1)
            if not server.started:
                raise RuntimeError("Не удалось запустить тестовый API")
            environment = {
                **os.environ, "E2E_BACKEND_URL": f"http://127.0.0.1:{backend_port}",
                "E2E_FRONTEND_URL": origin,
                "E2E_PDF_FIXTURE": str(pdf_fixture),
            }
            try:
                return subprocess.run(
                    ["node", str(repo / "frontend/node_modules/@playwright/test/cli.js"), "test"],
                    cwd=repo / "frontend", env=environment, check=False,
                ).returncode
            finally:
                server.should_exit = True
                thread.join(timeout=10)
    finally:
        if server is not None:
            server.should_exit = True
        if thread is not None and thread.is_alive():
            thread.join(timeout=10)
        from app.core import database
        if database.engine is not None:
            database.engine.dispose()
        if setup is not None:
            setup.dispose()
        if created:
            with admin.connect() as connection:
                connection.exec_driver_sql(f'DROP DATABASE "{database_name}"')
            print("Removed temporary frontend test database", flush=True)
        admin.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
