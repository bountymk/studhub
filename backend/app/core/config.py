from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env, независимо от того, из какой папки запущен сервер
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    PASSWORD_RESET_REDIRECT_URL: str = "http://localhost:5173/auth/reset-password"
    UPLOAD_DIR: Path = Path("uploads")
    MAX_UPLOAD_SIZE_MB: int = Field(default=20, gt=0)
    MATERIAL_LINK_SECRET: SecretStr = SecretStr("")
    ML_SERVICE_URL: str = "http://127.0.0.1:8001"
    ML_TIMEOUT_SECONDS: float = Field(default=180, gt=0, le=600)
    ML_SUMMARY_TIMEOUT_SECONDS: float = Field(default=330, gt=0, le=600)
    SUMMARY_MAX_MATERIALS: int = Field(default=32, ge=1, le=100)
    SUMMARY_MAX_TOTAL_SIZE_MB: int = Field(default=50, ge=1)
    PUBLIC_API_URL: str = "http://127.0.0.1:8000"
    TEST_MAX_TOTAL_SIZE_MB: int = Field(default=20, ge=1)
    JOB_TTL_SECONDS: int = Field(default=86400, ge=60, le=604800)
    JOB_LEASE_SECONDS: int = Field(default=60, ge=10, le=600)
    JOB_TIMEOUT_SECONDS: int = Field(default=600, ge=10, le=3600)
    JOB_MAX_PENDING_PER_USER: int = Field(default=5, ge=1, le=100)
    JOB_WORKER_CONCURRENCY: int = Field(default=2, ge=1, le=8)
    JOB_POLL_INTERVAL: float = Field(default=1, ge=0.1, le=10)
    # адреса фронта через запятую
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_dir_path(self) -> Path:
        if self.UPLOAD_DIR.is_absolute():
            return self.UPLOAD_DIR
        return ENV_FILE.parent / self.UPLOAD_DIR


settings = Settings()
