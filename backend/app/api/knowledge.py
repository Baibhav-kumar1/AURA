from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_id
from app.models.db import KnowledgeDocument
from app.models.schemas import KnowledgeDocumentRead, KnowledgeNoteCreate, KnowledgeSearchRequest
from app.providers.credentials import get_effective_credentials
from app.services.rag_service import extract_text_from_bytes, ingest_document, search_knowledge

router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])


@router.get("", response_model=List[KnowledgeDocumentRead])
async def list_documents(
    mentor_id: Optional[str] = Query(default=None),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(KnowledgeDocument)
        .where(KnowledgeDocument.owner_id == user_id)
        .order_by(KnowledgeDocument.created_at.desc())
    )
    if mentor_id:
        stmt = stmt.where((KnowledgeDocument.mentor_id == mentor_id) | (KnowledgeDocument.mentor_id.is_(None)))
    return list((await db.execute(stmt)).scalars().all())


@router.post("/upload", response_model=KnowledgeDocumentRead)
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    doc_type: str = Form(default="document"),
    mentor_id: Optional[str] = Form(default=None),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    filename = file.filename or "document.txt"
    text = extract_text_from_bytes(filename, raw_bytes)
    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from file")

    creds = await get_effective_credentials(db)
    resolved_mentor_id = mentor_id.strip() if mentor_id and mentor_id.strip() else None
    return await ingest_document(
        db=db,
        title=(title or filename).strip(),
        content=text,
        owner_id=user_id,
        doc_type=doc_type,
        filename=filename,
        mentor_id=resolved_mentor_id,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )


@router.post("/note", response_model=KnowledgeDocumentRead)
async def create_knowledge_note(
    payload: KnowledgeNoteCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    creds = await get_effective_credentials(db)
    return await ingest_document(
        db=db,
        title=payload.title,
        content=payload.content,
        owner_id=user_id,
        doc_type=payload.doc_type,
        filename=f"{payload.title}.md",
        mentor_id=payload.mentor_id,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )


@router.post("/search")
async def search_knowledge_endpoint(
    payload: KnowledgeSearchRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    creds = await get_effective_credentials(db)
    hits = await search_knowledge(
        db=db,
        query=payload.query,
        owner_id=user_id,
        mentor_id=payload.mentor_id,
        top_k=payload.top_k,
        openai_api_key=creds["openai_api_key"],
        gemini_api_key=creds["gemini_api_key"],
    )
    return {"query": payload.query, "results": hits}


@router.delete("/{doc_id}")
async def delete_document(
    doc_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    doc = await db.get(KnowledgeDocument, doc_id)
    if not doc or doc.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found")
    await db.delete(doc)
    await db.commit()
    return {"deleted": True, "id": doc_id}
