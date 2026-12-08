from __future__ import annotations

from typing import Dict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import mask_api_key
from app.models.db import ProviderSetting


async def get_effective_credentials(db: AsyncSession) -> Dict[str, str]:
    rows = (await db.execute(select(ProviderSetting))).scalars().all()
    stored = {r.key_name: r.key_value for r in rows}

    openai_key = (stored.get("OPENAI_API_KEY") or settings.OPENAI_API_KEY or "").strip()
    gemini_key = (stored.get("GEMINI_API_KEY") or settings.GEMINI_API_KEY or "").strip()
    default_provider = (
        stored.get("DEFAULT_VOICE_PROVIDER") or settings.DEFAULT_VOICE_PROVIDER or "openai"
    ).strip()

    return {
        "openai_api_key": openai_key,
        "gemini_api_key": gemini_key,
        "default_voice_provider": default_provider,
    }


async def get_masked_provider_status(db: AsyncSession) -> Dict[str, object]:
    creds = await get_effective_credentials(db)
    return {
        "openai": {
            "configured": bool(creds["openai_api_key"]),
            "masked_key": mask_api_key(creds["openai_api_key"]),
            "model": settings.OPENAI_REALTIME_MODEL,
            "transport": "webrtc",
        },
        "gemini": {
            "configured": bool(creds["gemini_api_key"]),
            "masked_key": mask_api_key(creds["gemini_api_key"]),
            "model": settings.GEMINI_LIVE_MODEL,
            "transport": "websocket",
        },
        "default_voice_provider": creds["default_voice_provider"],
    }


async def upsert_provider_credentials(
    db: AsyncSession,
    openai_api_key: str | None = None,
    gemini_api_key: str | None = None,
    default_voice_provider: str | None = None,
) -> None:
    updates = {}
    if openai_api_key is not None:
        updates["OPENAI_API_KEY"] = openai_api_key.strip()
    if gemini_api_key is not None:
        updates["GEMINI_API_KEY"] = gemini_api_key.strip()
    if default_voice_provider is not None:
        updates["DEFAULT_VOICE_PROVIDER"] = default_voice_provider.strip()

    for key_name, val in updates.items():
        existing = await db.get(ProviderSetting, key_name)
        if existing:
            existing.key_value = val
        else:
            db.add(ProviderSetting(key_name=key_name, key_value=val))
    await db.commit()
