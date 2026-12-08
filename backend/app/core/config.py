from __future__ import annotations

import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
RECORDINGS_DIR = DATA_DIR / "recordings"
RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR = DATA_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AURA — Voice-First AI Mentor"
    APP_ENV: str = "development"
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # Database: defaults to local SQLite for zero-config startup;
    # set to postgresql+asyncpg://user:pass@host:5432/aura_mentor for Postgres + pgvector.
    DATABASE_URL: str = f"sqlite+aiosqlite:///{DATA_DIR / 'aura_mentor.db'}"

    # Optional Redis URL for session state & pub/sub scaling
    REDIS_URL: str = ""

    # Voice AI Provider credentials (server-side only; never exposed to frontend)
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    DEFAULT_VOICE_PROVIDER: str = "openai"  # "openai" | "gemini"

    # Model identifiers
    OPENAI_REALTIME_MODEL: str = "gpt-realtime"
    OPENAI_TEXT_MODEL: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"

    GEMINI_LIVE_MODEL: str = "gemini-2.5-flash-native-audio-preview-12-2025"
    GEMINI_TEXT_MODEL: str = "gemini-2.5-flash"
    GEMINI_EMBEDDING_MODEL: str = "text-embedding-004"

    # Authentication (local JWT or Clerk JWKS)
    JWT_SECRET: str = "aura-local-dev-secret-change-in-production"
    JWT_EXPIRE_HOURS: int = 168
    ADMIN_EMAIL: str = ""
    CLERK_JWKS_URL: str = ""
    AUTH_REQUIRED: bool = False

    CORS_ORIGINS: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:4173"
    )

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            url = "postgresql+asyncpg://" + url[len("postgres://") :]
        elif url.startswith("postgresql://") and "+asyncpg" not in url:
            url = "postgresql+asyncpg://" + url[len("postgresql://") :]
        # asyncpg does not accept libpq's sslmode query param directly in URL
        if "sslmode=" in url:
            base, _, query = url.partition("?")
            parts = [p for p in query.split("&") if not p.startswith("sslmode=") and not p.startswith("channel_binding=")]
            url = f"{base}?{'&'.join(parts)}" if parts else base
        return url

    @property
    def postgres_requires_ssl(self) -> bool:
        return "sslmode=require" in self.DATABASE_URL or "neon.tech" in self.DATABASE_URL or "supabase" in self.DATABASE_URL

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.normalized_database_url.startswith("postgresql")


settings = Settings()
