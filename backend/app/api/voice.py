from __future__ import annotations

import asyncio
import time
from typing import Any, Dict, Tuple

from fastapi import APIRouter, Depends, HTTPException, WebSocket
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal, get_db
from app.core.security import get_current_user_id, require_admin_user, verify_ws_token
from app.models.db import Mentor, MentoringSession
from app.models.schemas import (
    EmotionAnalysisRequest,
    EmotionAnalysisResponse,
    ProviderCredentialsUpdate,
    VoiceSessionInitRequest,
)
from app.providers.base import VOICE_CATALOG
from app.providers.credentials import (
    get_effective_credentials,
    get_masked_provider_status,
    upsert_provider_credentials,
)
from app.providers.gemini_live import execute_voice_tool, relay_gemini_live_session
from app.providers.openai_realtime import create_openai_ephemeral_session
from app.services.emotion_engine import emotion_engine
from app.services.memory_service import search_memories
from app.services.prompt_compiler import compile_mentor_system_prompt
from app.services.rag_service import search_knowledge

router = APIRouter(prefix="/api/voice", tags=["voice"])
_SESSION_PROMPT_CACHE: Dict[str, Tuple[float, str]] = {}


def _cache_prompt(session_id: str, instructions: str) -> None:
    now = time.monotonic()
    # Prune stale entries
    stale = [k for k, (ts, _) in _SESSION_PROMPT_CACHE.items() if now - ts > 180]
    for k in stale:
        _SESSION_PROMPT_CACHE.pop(k, None)
    _SESSION_PROMPT_CACHE[session_id] = (now, instructions)


def _pop_cached_prompt(session_id: str) -> str | None:
    entry = _SESSION_PROMPT_CACHE.pop(session_id, None)
    if not entry:
        return None
    ts, instructions = entry
    return instructions if (time.monotonic() - ts) <= 180 else None


class ToolExecuteRequest(BaseModel):
    tool_name: str
    arguments: Dict[str, Any]
    mentor_id: str | None = None
    session_id: str | None = None


@router.get("/catalog", dependencies=[Depends(get_current_user_id)])
async def get_voice_catalog(db: AsyncSession = Depends(get_db)):
    status = await get_masked_provider_status(db)
    return {
        "providers": status,
        "voices": VOICE_CATALOG,
        "modes": [
            {"id": "mentor", "label": "Holistic Mentor", "description": "Balanced listening, inquiry, and guidance"},
            {"id": "reflection", "label": "Deep Reflection", "description": "Unhurried Socratic space to clarify thoughts"},
            {"id": "challenge", "label": "Strategic Challenge", "description": "Stress-tests reasoning and blind spots"},
            {"id": "listen", "label": "Just Listen", "description": "Attentive presence without unsolicited advice"},
            {"id": "knowledge", "label": "Knowledge Grounded", "description": "Anchored in your uploaded books & docs"},
        ],
        "languages": [
            "Auto-detect (Any Language)",
            "English",
            "English (Indian)",
            "Hindi",
            "Hinglish",
            "Marathi",
            "Bhojpuri",
            "Maithili",
            "Kannada",
            "Tamil",
            "Telugu",
            "Bengali",
            "Gujarati",
            "Punjabi",
            "Malayalam",
            "Odia",
            "Assamese",
            "Urdu",
            "Konkani",
            "Nepali",
            "Spanish",
            "French",
        ],
    }


@router.post("/credentials", dependencies=[Depends(require_admin_user)])
async def update_credentials(payload: ProviderCredentialsUpdate, db: AsyncSession = Depends(get_db)):
    await upsert_provider_credentials(
        db=db,
        openai_api_key=payload.openai_api_key,
        gemini_api_key=payload.gemini_api_key,
        default_voice_provider=payload.default_voice_provider,
    )
    return await get_masked_provider_status(db)


@router.post("/emotion-analyze", response_model=EmotionAnalysisResponse, dependencies=[Depends(get_current_user_id)])
async def analyze_emotion(payload: EmotionAnalysisRequest):
    return emotion_engine.analyze(
        utterance=payload.utterance,
        history=payload.history,
        speech_rate_wpm=payload.speech_rate_wpm,
        pause_count=payload.pause_count,
        barge_in=payload.barge_in,
        voice_signals_consented=payload.voice_signals_consented,
    )


@router.post("/tool-execute")
async def run_voice_tool(
    payload: ToolExecuteRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    creds = await get_effective_credentials(db)
    return await execute_voice_tool(
        db=db,
        tool_name=payload.tool_name,
        args=payload.arguments,
        owner_id=user_id,
        mentor_id=payload.mentor_id,
        session_id=payload.session_id,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )


@router.post("/session/start")
async def start_voice_session(
    payload: VoiceSessionInitRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    mentor = await db.get(Mentor, payload.mentor_id)
    if not mentor or mentor.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Mentor not found")

    creds = await get_effective_credentials(db)
    provider = payload.provider or mentor.voice_provider or creds["default_voice_provider"] or "openai"
    voice_name = payload.voice_name or mentor.voice_name

    # Pre-fetch persistent memories & knowledge highlights concurrently
    memories, knowledge_highlights = await asyncio.gather(
        search_memories(
            db=db,
            query="",
            owner_id=user_id,
            mentor_id=mentor.id,
            approved_only=True,
            limit=10,
            openai_api_key=creds["openai_api_key"],
            gemini_api_key=creds["gemini_api_key"],
        ),
        search_knowledge(
            db=db,
            query=f"{mentor.role_type} strategy goals context",
            owner_id=user_id,
            mentor_id=mentor.id,
            top_k=3,
            openai_api_key=creds["openai_api_key"],
            gemini_api_key=creds["gemini_api_key"],
        ),
    )

    instructions = compile_mentor_system_prompt(
        mentor=mentor,
        mode=payload.mode,
        memories=memories,
        knowledge_highlights=knowledge_highlights,
        voice_signals_consented=payload.voice_signals_consented,
        language_override=payload.language,
    )

    session = MentoringSession(
        owner_id=user_id,
        mentor_id=mentor.id,
        mentor_name=mentor.name,
        title=f"{mentor.role_type} Session",
        mode=payload.mode,
        provider_used=provider,
        recording_consented=payload.recording_consented,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    _cache_prompt(session.id, instructions)

    if provider == "openai":
        if not creds["openai_api_key"]:
            raise HTTPException(
                status_code=400,
                detail="OPENAI_API_KEY is not configured on the server. Add your OpenAI API key in Provider Settings or switch to Gemini Live.",
            )
        try:
            rt = await create_openai_ephemeral_session(
                api_key=creds["openai_api_key"],
                instructions=instructions,
                voice_name=voice_name,
                speed=mentor.speaking_speed,
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        return {
            "session_id": session.id,
            "mentor_id": mentor.id,
            "mentor_name": mentor.name,
            "mode": payload.mode,
            "language": payload.language or mentor.language,
            "memories_loaded": len(memories),
            **rt,
        }

    if provider == "gemini":
        if not creds["gemini_api_key"]:
            raise HTTPException(
                status_code=400,
                detail="GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Provider Settings or switch to OpenAI Realtime.",
            )
        return {
            "session_id": session.id,
            "mentor_id": mentor.id,
            "mentor_name": mentor.name,
            "mode": payload.mode,
            "memories_loaded": len(memories),
            "provider": "gemini",
            "transport": "websocket",
            "voice": voice_name,
            "language": payload.language or mentor.language,
            "ws_path": f"/api/voice/ws/gemini/{session.id}",
        }

    raise HTTPException(status_code=400, detail=f"Unsupported voice provider: {provider}")


@router.websocket("/ws/gemini/{session_id}")
async def gemini_live_websocket(
    websocket: WebSocket,
    session_id: str,
    mode: str = "mentor",
    voice: str = "",
    language: str = "",
    token: str = "",
    voice_signals_consented: bool = False,
):
    await websocket.accept()
    user_id = verify_ws_token(token)
    if not user_id:
        await websocket.send_json({"type": "error", "message": "Unauthorized WebSocket session"})
        await websocket.close()
        return

    async with AsyncSessionLocal() as db:
        session = await db.get(MentoringSession, session_id)
        if not session or session.owner_id != user_id:
            await websocket.send_json({"type": "error", "message": "Session not found"})
            await websocket.close()
            return

        mentor = await db.get(Mentor, session.mentor_id) if session.mentor_id else None
        creds = await get_effective_credentials(db)
        if not creds["gemini_api_key"]:
            await websocket.send_json({"type": "error", "message": "GEMINI_API_KEY is not configured"})
            await websocket.close()
            return

        instructions = _pop_cached_prompt(session.id)
        if not instructions:
            memories = await search_memories(
                db=db,
                query="",
                owner_id=user_id,
                mentor_id=mentor.id if mentor else None,
                approved_only=True,
                limit=10,
                openai_api_key=creds["openai_api_key"],
                gemini_api_key=creds["gemini_api_key"],
            )
            instructions = (
                compile_mentor_system_prompt(
                    mentor=mentor,
                    mode=mode,
                    memories=memories,
                    voice_signals_consented=voice_signals_consented,
                    language_override=language or None,
                )
                if mentor
                else "You are an emotionally intelligent AI mentor."
            )
        chosen_voice = voice or (mentor.voice_name if mentor else "Aoede")
        await relay_gemini_live_session(
            client_ws=websocket,
            db=db,
            api_key=creds["gemini_api_key"],
            instructions=instructions,
            voice_name=chosen_voice,
            owner_id=user_id,
            mentor_id=mentor.id if mentor else None,
            session_id=session.id,
            openai_api_key=creds["openai_api_key"],
            language=language or (mentor.language if mentor else ""),
        )
