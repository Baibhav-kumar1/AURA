from __future__ import annotations

from typing import Any, AsyncGenerator, Dict
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


connect_args: Dict[str, Any] = {}
if settings.normalized_database_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
elif settings.postgres_requires_ssl:
    connect_args = {"ssl": "require"}

engine = create_async_engine(
    settings.normalized_database_url,
    echo=False,
    future=True,
    pool_pre_ping=True,
    connect_args=connect_args,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def _ensure_owner_id_columns(conn) -> None:
    """Non-destructive migration for existing databases adding multi-user owner_id."""
    tables = [
        "mentors",
        "memory_items",
        "knowledge_documents",
        "knowledge_chunks",
        "mentoring_sessions",
    ]
    for tbl in tables:
        if settings.is_postgres:
            await conn.execute(
                text(
                    f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS owner_id VARCHAR(128) DEFAULT 'local-owner'"
                )
            )
        else:
            rows = (await conn.execute(text(f"PRAGMA table_info({tbl})"))).all()
            cols = {r[1] for r in rows}
            if cols and "owner_id" not in cols:
                await conn.execute(
                    text(f"ALTER TABLE {tbl} ADD COLUMN owner_id VARCHAR(128) DEFAULT 'local-owner'")
                )


async def init_db() -> None:
    """Create tables, apply safe schema upgrades, and enable pgvector when available."""
    from app.models import db as _models  # noqa: F401

    if settings.is_postgres:
        try:
            async with engine.begin() as ext_conn:
                await ext_conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        except Exception:
            # Managed Postgres instances without pgvector still work via JSON vector storage
            pass

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _ensure_owner_id_columns(conn)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
