from __future__ import annotations

import io
from typing import Any, Dict, List, Optional

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.db import KnowledgeChunk, KnowledgeDocument
from app.services.embeddings import cosine_similarity, generate_embedding


def extract_text_from_bytes(filename: str, raw_bytes: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(raw_bytes))
        pages: List[str] = []
        for idx, page in enumerate(reader.pages):
            txt = (page.extract_text() or "").strip()
            if txt:
                pages.append(f"[Page {idx + 1}]\n{txt}")
        return "\n\n".join(pages)
    return raw_bytes.decode("utf-8", errors="replace")


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 160) -> List[str]:
    normalized = "\n".join(line.rstrip() for line in text.splitlines()).strip()
    if not normalized:
        return []
    if len(normalized) <= chunk_size:
        return [normalized]

    chunks: List[str] = []
    start = 0
    length = len(normalized)
    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            # Prefer breaking at paragraph or sentence boundary
            para_break = normalized.rfind("\n\n", start + chunk_size // 2, end)
            sent_break = normalized.rfind(". ", start + chunk_size // 2, end)
            split_at = para_break if para_break != -1 else sent_break
            if split_at != -1:
                end = split_at + 1
        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(end - overlap, start + 1)
    return chunks


async def ingest_document(
    db: AsyncSession,
    title: str,
    content: str,
    owner_id: str = "local-owner",
    doc_type: str = "document",
    filename: str = "",
    mentor_id: Optional[str] = None,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> KnowledgeDocument:
    chunks = chunk_text(content)
    doc = KnowledgeDocument(
        owner_id=owner_id,
        mentor_id=mentor_id,
        title=title,
        filename=filename or f"{title}.txt",
        doc_type=doc_type,
        preview=content[:320].strip(),
        chunk_count=len(chunks),
        char_count=len(content),
        status="indexed" if chunks else "empty",
    )
    db.add(doc)
    await db.flush()

    for idx, chunk_str in enumerate(chunks):
        emb = await generate_embedding(
            chunk_str,
            openai_api_key=openai_api_key,
            gemini_api_key=gemini_api_key,
        )
        db.add(
            KnowledgeChunk(
                owner_id=owner_id,
                document_id=doc.id,
                mentor_id=mentor_id,
                chunk_index=idx,
                content=chunk_str,
                metadata_json={"title": title, "doc_type": doc_type, "chunk_index": idx},
                embedding=emb,
            )
        )

    await db.commit()
    await db.refresh(doc)
    return doc


async def search_knowledge(
    db: AsyncSession,
    query: str,
    owner_id: str = "local-owner",
    mentor_id: Optional[str] = None,
    top_k: int = 5,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> List[Dict[str, Any]]:
    query_emb = await generate_embedding(
        query,
        openai_api_key=openai_api_key,
        gemini_api_key=gemini_api_key,
    )

    stmt = (
        select(KnowledgeChunk, KnowledgeDocument.title, KnowledgeDocument.doc_type)
        .join(KnowledgeDocument, KnowledgeChunk.document_id == KnowledgeDocument.id)
        .where(KnowledgeChunk.owner_id == owner_id)
    )
    if mentor_id:
        # Include mentor-specific docs AND global shared docs (mentor_id IS NULL)
        stmt = stmt.where((KnowledgeChunk.mentor_id == mentor_id) | (KnowledgeChunk.mentor_id.is_(None)))

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    query_terms = set(query.lower().split())
    scored: List[Dict[str, Any]] = []
    for chunk, doc_title, doc_type in rows:
        vec_score = cosine_similarity(query_emb, chunk.embedding or [])
        # Hybrid lexical boost for exact keyword hits
        chunk_lower = chunk.content.lower()
        lexical_hits = sum(1 for t in query_terms if len(t) > 2 and t in chunk_lower)
        lexical_boost = min(0.25, lexical_hits * 0.06)
        score = vec_score + lexical_boost
        scored.append(
            {
                "chunk_id": chunk.id,
                "document_id": chunk.document_id,
                "title": doc_title,
                "doc_type": doc_type,
                "chunk_index": chunk.chunk_index,
                "content": chunk.content,
                "score": round(score, 4),
            }
        )

    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[:top_k]
