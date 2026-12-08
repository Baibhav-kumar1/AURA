from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_id
from app.models.db import MemoryItem
from app.models.schemas import MEMORY_CATEGORIES, MemoryCreate, MemoryRead, MemoryUpdate
from app.providers.credentials import get_effective_credentials
from app.services.memory_service import create_memory_item, search_memories

router = APIRouter(prefix="/api/memories", tags=["memories"])


@router.get("/categories")
async def list_categories():
    return {"categories": MEMORY_CATEGORIES}


@router.get("", response_model=List[MemoryRead])
async def list_memories(
    mentor_id: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    query: str = Query(default=""),
    approved_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    creds = await get_effective_credentials(db)
    return await search_memories(
        db=db,
        query=query,
        owner_id=user_id,
        mentor_id=mentor_id,
        category=category,
        approved_only=approved_only,
        limit=limit,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )


@router.post("", response_model=MemoryRead)
async def create_memory(
    payload: MemoryCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    creds = await get_effective_credentials(db)
    item = await create_memory_item(
        db=db,
        category=payload.category,
        content=payload.content,
        owner_id=user_id,
        mentor_id=payload.mentor_id,
        context_summary=payload.context_summary,
        source_session_id=payload.source_session_id,
        confidence=payload.confidence,
        is_approved=payload.is_approved,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )
    if item is None:
        raise HTTPException(
            status_code=400,
            detail="Memory rejected by privacy filter (sensitive secrets or transient mood phrasing).",
        )
    return item


@router.patch("/{memory_id}", response_model=MemoryRead)
async def update_memory(
    memory_id: str,
    payload: MemoryUpdate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    item = await db.get(MemoryItem, memory_id)
    if not item or item.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Memory item not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, value)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{memory_id}")
async def delete_memory(
    memory_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    item = await db.get(MemoryItem, memory_id)
    if not item or item.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Memory item not found")
    await db.delete(item)
    await db.commit()
    return {"deleted": True, "id": memory_id}
