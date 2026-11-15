"""Вход тестовым пользователем в Supabase Auth и печать access_token.

Запуск из папки backend:
    .\\.venv\\Scripts\\python.exe scripts\\get_token.py
Берёт SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_EMAIL, TEST_PASSWORD из backend/.env.
"""
import sys
from pathlib import Path

import httpx
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class ScriptSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    SUPABASE_URL: str
    SUPABASE_PUBLISHABLE_KEY: str
    TEST_EMAIL: str
    TEST_PASSWORD: str


def get_access_token() -> str:
    s = ScriptSettings()
    resp = httpx.post(
        f"{s.SUPABASE_URL}/auth/v1/token",
        params={"grant_type": "password"},
        headers={"apikey": s.SUPABASE_PUBLISHABLE_KEY},
        json={"email": s.TEST_EMAIL, "password": s.TEST_PASSWORD},
        timeout=30,
    )
    if resp.status_code != 200:
        # в ответе Supabase только код и текст ошибки, без пароля
        raise RuntimeError(f"Supabase Auth вернул {resp.status_code}: {resp.text}")
    return resp.json()["access_token"]


if __name__ == "__main__":
    try:
        print(get_access_token())
    except Exception as e:
        print(f"Не удалось получить токен: {e}", file=sys.stderr)
        sys.exit(1)
