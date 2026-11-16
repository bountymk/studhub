from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "StudyHub ML"
    redis_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/1"
    deepseek_api_key: SecretStr = SecretStr("")
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_model: str = "deepseek-flash"
    deepseek_timeout_seconds: float = Field(default=60, gt=0, le=300)
    deepseek_max_retries: int = Field(default=1, ge=0, le=3)
    max_upload_bytes: int = Field(default=20 * 1024 * 1024, ge=1)
    max_document_chars: int = Field(default=300_000, ge=1)
    max_pdf_pages: int = Field(default=200, ge=1)
    max_pdf_stream_bytes: int = Field(default=10 * 1024 * 1024, ge=1)
    max_docx_uncompressed_bytes: int = Field(default=50 * 1024 * 1024, ge=1)
    summary_chunk_chars: int = Field(default=12_000, ge=2000, le=32_000)
    summary_max_chunks: int = Field(default=32, ge=1, le=100)


@lru_cache
def get_settings() -> Settings:
    return Settings()
