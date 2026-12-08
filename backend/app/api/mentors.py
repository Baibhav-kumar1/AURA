from __future__ import annotations

import re
import uuid
from typing import List

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user_id
from app.models.db import Mentor, MentorConfigVersion
from app.models.schemas import (
    MentorCreate,
    MentorRead,
    MentorTestRequest,
    MentorUpdate,
    MentorVersionRead,
)
from app.providers.credentials import get_effective_credentials
from app.services.emotion_engine import emotion_engine
from app.services.memory_service import search_memories
from app.services.prompt_compiler import compile_mentor_system_prompt

router = APIRouter(prefix="/api/mentors", tags=["mentors"])


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "mentor"
    return f"{base}-{uuid.uuid4().hex[:6]}"


def _snapshot(mentor: Mentor) -> dict:
    return {
        "name": mentor.name,
        "tagline": mentor.tagline,
        "role_type": mentor.role_type,
        "accent_color": mentor.accent_color,
        "personality_traits": mentor.personality_traits,
        "custom_personality": mentor.custom_personality,
        "communication_behaviors": mentor.communication_behaviors,
        "mentoring_approaches": mentor.mentoring_approaches,
        "custom_instructions": mentor.custom_instructions,
        "voice_provider": mentor.voice_provider,
        "voice_name": mentor.voice_name,
        "speaking_speed": mentor.speaking_speed,
        "speaking_style": mentor.speaking_style,
        "language": mentor.language,
        "accent": mentor.accent,
        "conversational_tone": mentor.conversational_tone,
        "response_length": mentor.response_length,
        "speaking_pauses": mentor.speaking_pauses,
    }


@router.get("", response_model=List[MentorRead])
async def list_mentors(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Mentor)
            .where(Mentor.owner_id == user_id)
            .order_by(Mentor.is_default.desc(), Mentor.created_at.asc())
        )
    ).scalars().all()
    return list(rows)


@router.post("", response_model=MentorRead)
async def create_mentor(
    payload: MentorCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    data = payload.model_dump()
    slug = data.pop("slug") or _slugify(payload.name)
    mentor = Mentor(**data, owner_id=user_id, slug=slug, config_version=1)
    db.add(mentor)
    await db.flush()

    db.add(
        MentorConfigVersion(
            mentor_id=mentor.id,
            version=1,
            note="Created custom mentor",
            snapshot=_snapshot(mentor),
        )
    )
    await db.commit()
    await db.refresh(mentor)
    return mentor


@router.get("/{mentor_id}", response_model=MentorRead)
async def get_mentor(
    mentor_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")
    return mentor


@router.patch("/{mentor_id}", response_model=MentorRead)
async def update_mentor(
    mentor_id: str,
    payload: MentorUpdate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")

    updates = payload.model_dump(exclude_unset=True)
    note = updates.pop("version_note", None) or "Updated configuration in Studio"

    for field, value in updates.items():
        setattr(mentor, field, value)

    mentor.config_version += 1
    db.add(
        MentorConfigVersion(
            mentor_id=mentor.id,
            version=mentor.config_version,
            note=note,
            snapshot=_snapshot(mentor),
        )
    )
    await db.commit()
    await db.refresh(mentor)
    return mentor


@router.delete("/{mentor_id}")
async def delete_mentor(
    mentor_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")
    await db.delete(mentor)
    await db.commit()
    return {"deleted": True, "id": mentor_id}


@router.get("/{mentor_id}/versions", response_model=List[MentorVersionRead])
async def list_versions(
    mentor_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")
    stmt = (
        select(MentorConfigVersion)
        .where(MentorConfigVersion.mentor_id == mentor_id)
        .order_by(MentorConfigVersion.version.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


@router.post("/{mentor_id}/restore/{version_id}", response_model=MentorRead)
async def restore_version(
    mentor_id: str,
    version_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    ver = await db.get(MentorConfigVersion, version_id)
    if not mentor or mentor.owner_id != user_id or not ver or ver.mentor_id != mentor.id:
        raise HTTPException(status_code=404, detail="Mentor version not found")

    for field, value in ver.snapshot.items():
        if hasattr(mentor, field):
            setattr(mentor, field, value)

    mentor.config_version += 1
    db.add(
        MentorConfigVersion(
            mentor_id=mentor.id,
            version=mentor.config_version,
            note=f"Restored from v{ver.version}",
            snapshot=_snapshot(mentor),
        )
    )
    await db.commit()
    await db.refresh(mentor)
    return mentor


@router.post("/{mentor_id}/test-prompt")
async def test_mentor_prompt(
    mentor_id: str,
    payload: MentorTestRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")

    creds = await get_effective_credentials(db)
    memories = await search_memories(
        db,
        query=payload.sample_utterance,
        owner_id=user_id,
        mentor_id=mentor.id,
        limit=5,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )
    compiled_prompt = compile_mentor_system_prompt(
        mentor=mentor,
        mode=payload.mode,
        memories=memories,
    )
    emotion = emotion_engine.analyze(payload.sample_utterance)

    augmented_prompt = (
        f"{compiled_prompt}\n\n"
        f"[LIVE EMOTIONAL CONTEXT HYPOTHESIS]: Primary={emotion.primary_hypothesis} "
        f"(confidence={emotion.confidence_level}). Stance={emotion.recommended_stance}. "
        f"Rules: {' '.join(emotion.response_adaptation_rules)}"
    )

    sample_reply = None
    provider_used = None

    if creds["openai_api_key"]:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {creds['openai_api_key']}"},
                    json={
                        "model": settings.OPENAI_TEXT_MODEL,
                        "messages": [
                            {"role": "system", "content": augmented_prompt},
                            {"role": "user", "content": payload.sample_utterance},
                        ],
                    },
                )
                if resp.status_code == 200:
                    sample_reply = resp.json()["choices"][0]["message"]["content"]
                    provider_used = "openai"
        except Exception:
            pass

    if sample_reply is None and creds["gemini_api_key"]:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_TEXT_MODEL}:generateContent",
                    params={"key": creds["gemini_api_key"]},
                    json={
                        "systemInstruction": {"parts": [{"text": augmented_prompt}]},
                        "contents": [{"parts": [{"text": payload.sample_utterance}]}],
                    },
                )
                if resp.status_code == 200:
                    sample_reply = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    provider_used = "gemini"
        except Exception:
            pass

    return {
        "compiled_prompt": compiled_prompt,
        "emotion_analysis": emotion.model_dump(),
        "sample_reply": sample_reply,
        "provider_used": provider_used,
        "requires_api_key": sample_reply is None,
    }
