"""Проверка настроек контейнера и безопасное формирование URL Docker-базы."""

import os
import sys
from urllib.parse import urlsplit

from sqlalchemy.engine import URL


def configure_environment() -> None:
    required = (
        "POSTGRES_PASSWORD",
        "SUPABASE_URL",
        "SUPABASE_PUBLISHABLE_KEY",
        "MATERIAL_LINK_SECRET",
    )
    missing = [name for name in required if not os.environ.get(name, "").strip()]
    if missing:
        raise ValueError("Задайте в корневом .env: " + ", ".join(missing))

    if len(os.environ["MATERIAL_LINK_SECRET"]) < 32:
        raise ValueError("MATERIAL_LINK_SECRET должен содержать минимум 32 символа")

    try:
        supabase_url = urlsplit(os.environ["SUPABASE_URL"])
        valid_url = supabase_url.scheme in ("http", "https") and bool(supabase_url.hostname)
    except ValueError:
        valid_url = False
    if not valid_url:
        raise ValueError("SUPABASE_URL должен быть полным адресом http:// или https://")

    configure_database()


def configure_database() -> None:
    if not os.environ.get("POSTGRES_PASSWORD", "").strip():
        raise ValueError("Задайте в корневом .env: POSTGRES_PASSWORD")
    # URL.create кодирует @, :, /, %, $ и другие символы пароля.
    os.environ["DATABASE_URL"] = URL.create(
        "postgresql+psycopg2",
        username="postgres",
        password=os.environ["POSTGRES_PASSWORD"],
        host="db",
        port=5432,
        database="studyhub",
    ).render_as_string(hide_password=False)


def main() -> None:
    arguments = sys.argv[1:]
    database_only = arguments[:1] == ["--database-only"]
    if database_only:
        arguments = arguments[1:]
    try:
        if database_only:
            configure_database()
        else:
            configure_environment()
    except ValueError as error:
        # Только имена настроек и наши сообщения; никаких значений окружения.
        print(f"Ошибка настройки Docker: {error}", file=sys.stderr)
        raise SystemExit(1) from None
    if not arguments:
        print("Не указана команда запуска контейнера", file=sys.stderr)
        raise SystemExit(1)
    # Команда задаётся CMD контейнера, аргументы передаются напрямую без shell.
    os.execvp(arguments[0], arguments)  # nosec B606


if __name__ == "__main__":
    main()
