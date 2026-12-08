from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import RECORDINGS_DIR
from app.core.database import get_db
from app.core.security import get_current_user_id, verify_ws_token
from app.models.db import MentoringSession
from app.models.schemas import SessionRead, SessionUpdatePayload
from app.providers.credentials import get_effective_credentials
from app.services.memory_service import create_memory_item, extract_session_insights

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.get("", response_model=List[SessionRead])
async def list_sessions(
    mentor_id: Optional[str] = Query(default=None),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(MentoringSession)
        .where(MentoringSession.owner_id == user_id)
        .order_by(MentoringSession.started_at.desc())
    )
    if mentor_id:
        stmt = stmt.where(MentoringSession.mentor_id == mentor_id)
    return list((await db.execute(stmt)).scalars().all())


@router.get("/{session_id}", response_model=SessionRead)
async def get_session(
    session_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.patch("/{session_id}", response_model=SessionRead)
async def update_session(
    session_id: str,
    payload: SessionUpdatePayload,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Session not found")

    if payload.title is not None:
        session.title = payload.title
    if payload.duration_seconds is not None:
        session.duration_seconds = payload.duration_seconds
    if payload.topics is not None:
        session.topics = payload.topics
    if payload.summary is not None:
        session.summary = payload.summary
    if payload.summary_approved is not None:
        session.summary_approved = payload.summary_approved
    if payload.follow_up_actions is not None:
        session.follow_up_actions = payload.follow_up_actions
    if payload.emotional_overview is not None:
        session.emotional_overview = payload.emotional_overview

    if payload.end_session:
        session.ended_at = datetime.now(timezone.utc)
        if payload.transcript_turns:
            creds = await get_effective_credentials(db)
            insights = await extract_session_insights(
                transcript_turns=payload.transcript_turns,
                mentor_name=session.mentor_name,
                openai_api_key=creds["openai_api_key"],
                gemini_api_key=creds["gemini_api_key"],
            )
            if not payload.title:
                session.title = insights["title"]
            if not payload.topics:
                session.topics = insights["topics"]
            if not payload.summary:
                session.summary = insights["summary"]
            if not payload.follow_up_actions:
                session.follow_up_actions = insights["follow_up_actions"]

            # Store extracted candidate memories (mentoring observations require explicit user approval)
            for mem in insights.get("candidate_memories", []):
                await create_memory_item(
                    db=db,
                    category=mem["category"],
                    content=mem["content"],
                    owner_id=user_id,
                    mentor_id=session.mentor_id,
                    context_summary=mem.get("context_summary", ""),
                    source_session_id=session.id,
                    is_approved=(mem["category"] != "mentoring_observations"),
                    openai_api_key=creds["openai_api_key"],
                    gemini_api_key=creds["gemini_api_key"],
                )

    await db.commit()
    await db.refresh(session)
    return session


@router.post("/{session_id}/recording")
async def upload_session_recording(
    session_id: str,
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Session not found")
    if not session.recording_consented:
        raise HTTPException(
            status_code=403,
            detail="Audio recording was not consented for this session. AURA never records without explicit consent.",
        )

    ext = Path(file.filename or "audio.webm").suffix or ".webm"
    safe_name = f"{session.id}{ext}"
    dest = RECORDINGS_DIR / safe_name
    dest.write_bytes(await file.read())
    session.recording_filename = safe_name
    await db.commit()
    return {"saved": True, "recording_filename": safe_name}


@router.get("/{session_id}/recording")
async def get_session_recording(
    session_id: str,
    token: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    resolved_user = verify_ws_token(token or "")
    if not resolved_user:
        raise HTTPException(status_code=401, detail="Authentication required")
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != resolved_user or not session.recording_filename:
        raise HTTPException(status_code=404, detail="Recording not found")
    path = RECORDINGS_DIR / session.recording_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Recording file missing")
    return FileResponse(path)


@router.delete("/{session_id}/recording")
async def delete_session_recording(
    session_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.recording_filename:
        path = RECORDINGS_DIR / session.recording_filename
        if path.exists():
            path.unlink()
        session.recording_filename = None
        await db.commit()
    return {"deleted": True}


@router.delete("/{session_id}")
async def delete_session(
    session_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    session = await db.get(MentoringSession, session_id)
    if not session or session.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.recording_filename:
        path = RECORDINGS_DIR / session.recording_filename
        if path.exists():
            path.unlink()
    await db.delete(session)
    await db.commit()
    return {"deleted": True, "id": session_id}
