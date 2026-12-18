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
        import jwt
        from fastapi import Request
        from fastapi.responses import JSONResponse, Response
        from pypdf import PdfReader, PdfWriter
        from reportlab.pdfgen import canvas
        from app.core import database, security
        from app.main import app
        from app.models import Material, Space
        from tests import conftest
        from tests.conftest import PROJECT_KEY, make_token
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
        # Реальные API восстановления/шлюза обращаются только к локальному провайдеру.
        provider_url = f"http://127.0.0.1:{backend_port}/__auth_stub__"
        settings.SUPABASE_URL = provider_url
        conftest.TEST_SUPABASE_URL = provider_url
        settings.SUPABASE_PUBLISHABLE_KEY = "frontend-e2e-public-key"
        settings.PASSWORD_RESET_REDIRECT_URL = f"{origin}/auth/reset-password"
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
            range_pdf_fixture = Path(directory) / "e2e-range-source.pdf"
            writer = PdfWriter()
            writer.clone_document_from_reader(PdfReader(pdf_fixture))
            writer.add_attachment("unused-padding.txt", b"range-test-padding\n" * 24000)
            writer.write(range_pdf_fixture)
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
                        is_public=True,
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

            provider_state = {"requests": 0, "updates": 0, "password": "E2eOriginal!166"}

            @app.get("/__test__/session", include_in_schema=False)
            def test_session(other_user: bool = False):
                user_id = other if other_user else owner
                email = "other@example.test" if other_user else "owner@example.test"
                return {
                    "access_token": make_token(user_id, email=email, session_id=str(user_id)), "refresh_token": "e2e-refresh-token",
                    "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600,
                    "user": {"id": str(user_id), "aud": "authenticated", "role": "authenticated",
                             "email": email, "created_at": "2026-01-01T00:00:00Z"},
                }

            @app.get("/__test__/recovery-state", include_in_schema=False)
            def recovery_state():
                return {name: provider_state[name] for name in ("requests", "updates")}

            @app.api_route("/__auth_stub__/auth/v1/{action}", methods=["GET", "POST", "PUT"], include_in_schema=False)
            async def auth_provider(action: str, request: Request):
                # Только синтетический аккаунт и пароль в памяти этого тестового процесса.
                if request.headers.get("apikey") != settings.SUPABASE_PUBLISHABLE_KEY:
                    return JSONResponse({"error_code": "invalid_api_key"}, status_code=401)
                if action == "recover" and request.method == "POST":
                    assert request.query_params["redirect_to"] == settings.PASSWORD_RESET_REDIRECT_URL
                    assert "email" in await request.json()
                    provider_state["requests"] += 1
                    return {}
                if action == "token" and request.method == "POST":
                    body = await request.json()
                    if body.get("email") != "owner@example.test" or body.get("password") != provider_state["password"]:
                        return JSONResponse({"error_code": "invalid_credentials", "msg": "Invalid login credentials"}, status_code=400)
                    return test_session()
                try:
                    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
                    claims = jwt.decode(token, PROJECT_KEY.public_key(), algorithms=["ES256"],
                                        audience="authenticated", issuer=f"{provider_url}/auth/v1")
                    if claims["sub"] != str(owner):
                        raise jwt.InvalidTokenError()
                except jwt.InvalidTokenError:
                    return JSONResponse({"error_code": "bad_jwt"}, status_code=401)
                if action == "user" and request.method == "GET":
                    return test_session()["user"]
                if action == "user" and request.method == "PUT":
                    provider_state["password"] = (await request.json())["password"]
                    provider_state["updates"] += 1
                    return test_session()["user"]
                if action == "logout" and request.method == "POST":
                    return Response(status_code=204)
                return JSONResponse({"error_code": "not_found"}, status_code=404)

            # Only the provider boundary is replaced; browser requests use real API/DB/auth.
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
                "E2E_RANGE_PDF_FIXTURE": str(range_pdf_fixture),
            }
            worker = subprocess.Popen(
                [sys.executable, "-m", "app.job_worker"],
                cwd=backend,
                env={
                    **os.environ,
                    "DATABASE_URL": settings.DATABASE_URL,
                    "UPLOAD_DIR": str(settings.UPLOAD_DIR),
                    "ML_SERVICE_URL": settings.ML_SERVICE_URL,
                },
            )
            try:
                return subprocess.run(
                    ["node", str(repo / "frontend/node_modules/@playwright/test/cli.js"), "test"],
                    cwd=repo / "frontend", env=environment, check=False,
                ).returncode
            finally:
                worker.terminate()
                worker.wait(timeout=10)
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
