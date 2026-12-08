from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.db import MemoryItem
from app.models.schemas import MEMORY_CATEGORIES
from app.services.embeddings import cosine_similarity, generate_embedding


SENSITIVE_PATTERNS = [
    r"\b\d{3}-\d{2}-\d{4}\b",  # SSN
    r"\b(?:\d[ -]*?){13,16}\b",  # card-like sequences
    r"\b(password|passcode|secret key|api[_ ]key|pin)\s*[:=]\s*\S+",
]

TRANSIENT_EMOTION_MARKERS = [
    r"\bi feel (sad|frustrated|angry|stressed|overwhelmed|tired|down) right now\b",
    r"\btoday i am (frustrated|stressed|anxious|sad)\b",
]


def sanitize_memory_text(text: str) -> Optional[str]:
    """Rejects unnecessary sensitive secrets or transient emotional states masquerading as traits."""
    cleaned = text.strip()
    if not cleaned:
        return None
    for pat in SENSITIVE_PATTERNS:
        if re.search(pat, cleaned, flags=re.IGNORECASE):
            return None
    for pat in TRANSIENT_EMOTION_MARKERS:
        if re.search(pat, cleaned, flags=re.IGNORECASE):
            return None
    return cleaned


async def create_memory_item(
    db: AsyncSession,
    category: str,
    content: str,
    owner_id: str = "local-owner",
    mentor_id: Optional[str] = None,
    context_summary: str = "",
    source_session_id: Optional[str] = None,
    confidence: float = 0.85,
    is_approved: bool = True,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> Optional[MemoryItem]:
    if category not in MEMORY_CATEGORIES:
        category = "conversation_context"

    safe_content = sanitize_memory_text(content)
    if not safe_content:
        return None

    embedding = await generate_embedding(
        f"[{category}] {safe_content} {context_summary}",
        openai_api_key=openai_api_key,
        gemini_api_key=gemini_api_key,
    )
    item = MemoryItem(
        owner_id=owner_id,
        mentor_id=mentor_id,
        category=category,
        content=safe_content,
        context_summary=context_summary,
        source_session_id=source_session_id,
        confidence=confidence,
        is_approved=is_approved,
        embedding=embedding,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


async def search_memories(
    db: AsyncSession,
    query: str = "",
    owner_id: str = "local-owner",
    mentor_id: Optional[str] = None,
    category: Optional[str] = None,
    approved_only: bool = True,
    limit: int = 12,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> List[MemoryItem]:
    stmt = select(MemoryItem).where(MemoryItem.owner_id == owner_id)
    if mentor_id:
        stmt = stmt.where((MemoryItem.mentor_id == mentor_id) | (MemoryItem.mentor_id.is_(None)))
    if category:
        stmt = stmt.where(MemoryItem.category == category)
    if approved_only:
        stmt = stmt.where(MemoryItem.is_approved.is_(True))

    stmt = stmt.order_by(MemoryItem.updated_at.desc())
    items = list((await db.execute(stmt)).scalars().all())
    if not query.strip():
        return items[:limit]

    q_emb = await generate_embedding(
        query,
        openai_api_key=openai_api_key,
        gemini_api_key=gemini_api_key,
    )
    q_terms = set(query.lower().split())
    scored: List[tuple[float, MemoryItem]] = []
    for item in items:
        sim = cosine_similarity(q_emb, item.embedding or [])
        text_lower = f"{item.content} {item.context_summary}".lower()
        hits = sum(1 for t in q_terms if len(t) > 2 and t in text_lower)
        score = sim + min(0.25, hits * 0.08)
        scored.append((score, item))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:limit]]


async def extract_session_insights(
    transcript_turns: List[Dict[str, str]],
    mentor_name: str,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> Dict[str, Any]:
    """
    Produces a structured session title, concise summary, topics, follow-up actions,
    and candidate long-term memories from a completed voice conversation.
    """
    user_turns = [t.get("text", "").strip() for t in transcript_turns if t.get("role") == "user" and t.get("text")]
    full_dialogue = "\n".join(
        f"{t.get('role', 'user').upper()}: {t.get('text', '').strip()}"
        for t in transcript_turns
        if t.get("text", "").strip()
    )

    if not full_dialogue:
        return {
            "title": f"Session with {mentor_name}",
            "topics": ["Voice check-in"],
            "summary": "Brief voice session completed without spoken transcript capture.",
            "follow_up_actions": [],
            "candidate_memories": [],
        }

    extraction_prompt = (
        "Analyze this voice mentoring conversation and return STRICT JSON with keys:\n"
        "- title: short 4-8 word session title\n"
        "- topics: array of 2-5 short topic strings\n"
        "- summary: 2-3 sentence mentor-style synthesis (NOT a chat log)\n"
        "- follow_up_actions: array of 1-4 concise concrete action strings\n"
        "- candidate_memories: array of objects {category, content, context_summary} using ONLY categories: "
        "personal_preferences, learning_preferences, long_term_goals, ongoing_projects, previous_decisions, "
        "communication_preferences, conversation_context, mentoring_observations. "
        "NEVER store sensitive secrets or turn temporary emotions into permanent traits.\n\n"
        f"Conversation:\n{full_dialogue[:12000]}"
    )

    if openai_api_key:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_api_key}"},
                    json={
                        "model": settings.OPENAI_TEXT_MODEL,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": "You output valid JSON only."},
                            {"role": "user", "content": extraction_prompt},
                        ],
                    },
                )
                if resp.status_code == 200:
                    raw = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(raw)
                    return _normalize_insights(parsed, mentor_name)
        except Exception:
            pass

    if gemini_api_key:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_TEXT_MODEL}:generateContent",
                    params={"key": gemini_api_key},
                    json={
                        "contents": [{"parts": [{"text": extraction_prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json"},
                    },
                )
                if resp.status_code == 200:
                    raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(raw)
                    return _normalize_insights(parsed, mentor_name)
        except Exception:
            pass

    # Deterministic fallback when no text model key is available
    first_user = user_turns[0] if user_turns else "Mentoring reflection"
    words = [w.strip(".,?!").capitalize() for w in first_user.split()[:6]]
    title = " ".join(words) or f"Session with {mentor_name}"
    summary = (
        f"Voice mentoring conversation with {mentor_name} covering {len(user_turns)} spoken turns. "
        f"Primary focus centered on: {first_user[:180]}"
    )
    return {
        "title": title[:80],
        "topics": ["Voice Mentoring", "Reflection"],
        "summary": summary,
        "follow_up_actions": [
            {"id": "act-1", "text": "Review key takeaway from this session before next check-in", "completed": False}
        ],
        "candidate_memories": [],
    }


def _normalize_insights(parsed: Dict[str, Any], mentor_name: str) -> Dict[str, Any]:
    actions_raw = parsed.get("follow_up_actions") or []
    actions = []
    for idx, item in enumerate(actions_raw[:5]):
        if isinstance(item, dict) and item.get("text"):
            actions.append({"id": f"act-{idx+1}", "text": str(item["text"]), "completed": bool(item.get("completed", False))})
        elif isinstance(item, str) and item.strip():
            actions.append({"id": f"act-{idx+1}", "text": item.strip(), "completed": False})

    memories = []
    for mem in (parsed.get("candidate_memories") or [])[:5]:
        if isinstance(mem, dict) and mem.get("content"):
            cat = str(mem.get("category", "conversation_context"))
            if cat not in MEMORY_CATEGORIES:
                cat = "conversation_context"
            memories.append(
                {
                    "category": cat,
                    "content": str(mem["content"]),
                    "context_summary": str(mem.get("context_summary", "")),
                }
            )

    return {
        "title": str(parsed.get("title") or f"Session with {mentor_name}")[:120],
        "topics": [str(t) for t in (parsed.get("topics") or ["Mentoring"])[:6]],
        "summary": str(parsed.get("summary") or ""),
        "follow_up_actions": actions,
        "candidate_memories": memories,
    }
