from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class UserAccount(Base):
    __tablename__ = "user_accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(240), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    password_hash: Mapped[str] = mapped_column(String(256))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Mentor(Base):
    __tablename__ = "mentors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(128), default="local-owner", index=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    tagline: Mapped[str] = mapped_column(String(240), default="")
    role_type: Mapped[str] = mapped_column(String(80), default="Personal Mentor")
    accent_color: Mapped[str] = mapped_column(String(32), default="#8B5CF6")
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)

    # Personality & Behavior
    personality_traits: Mapped[List[str]] = mapped_column(JSON, default=list)
    custom_personality: Mapped[str] = mapped_column(Text, default="")
    communication_behaviors: Mapped[List[str]] = mapped_column(JSON, default=list)
    mentoring_approaches: Mapped[List[str]] = mapped_column(JSON, default=list)
    custom_instructions: Mapped[str] = mapped_column(Text, default="")

    # Voice & Delivery
    voice_provider: Mapped[str] = mapped_column(String(32), default="openai")
    voice_name: Mapped[str] = mapped_column(String(64), default="sage")
    speaking_speed: Mapped[float] = mapped_column(Float, default=1.0)
    speaking_style: Mapped[str] = mapped_column(String(64), default="warm and grounded")
    language: Mapped[str] = mapped_column(String(64), default="English")
    accent: Mapped[str] = mapped_column(String(64), default="Natural / Neutral")
    conversational_tone: Mapped[str] = mapped_column(String(64), default="Reflective & Direct")
    response_length: Mapped[str] = mapped_column(String(32), default="balanced")
    speaking_pauses: Mapped[str] = mapped_column(String(32), default="natural")

    config_version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    versions: Mapped[List["MentorConfigVersion"]] = relationship(
        back_populates="mentor", cascade="all, delete-orphan"
    )


class MentorConfigVersion(Base):
    __tablename__ = "mentor_config_versions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    mentor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("mentors.id", ondelete="CASCADE"), index=True
    )
    version: Mapped[int] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(String(240), default="")
    snapshot: Mapped[Dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    mentor: Mapped["Mentor"] = relationship(back_populates="versions")


class MemoryItem(Base):
    __tablename__ = "memory_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(128), default="local-owner", index=True)
    mentor_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("mentors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Categories:
    # personal_preferences, learning_preferences, long_term_goals, ongoing_projects,
    # previous_decisions, communication_preferences, conversation_context, mentoring_observations
    category: Mapped[str] = mapped_column(String(64), index=True)
    content: Mapped[str] = mapped_column(Text)
    context_summary: Mapped[str] = mapped_column(Text, default="")
    source_session_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.85)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=True)
    embedding: Mapped[Optional[List[float]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(128), default="local-owner", index=True)
    mentor_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("mentors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(240))
    filename: Mapped[str] = mapped_column(String(240), default="")
    doc_type: Mapped[str] = mapped_column(String(48), default="document")
    preview: Mapped[str] = mapped_column(Text, default="")
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    char_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(32), default="indexed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    chunks: Mapped[List["KnowledgeChunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(128), default="local-owner", index=True)
    document_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("knowledge_documents.id", ondelete="CASCADE"), index=True
    )
    mentor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    chunk_index: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict)
    embedding: Mapped[Optional[List[float]]] = mapped_column(JSON, nullable=True)

    document: Mapped["KnowledgeDocument"] = relationship(back_populates="chunks")


class MentoringSession(Base):
    __tablename__ = "mentoring_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(128), default="local-owner", index=True)
    mentor_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("mentors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    mentor_name: Mapped[str] = mapped_column(String(120), default="Personal Mentor")
    title: Mapped[str] = mapped_column(String(240), default="Voice Mentoring Session")
    mode: Mapped[str] = mapped_column(String(64), default="mentor")
    provider_used: Mapped[str] = mapped_column(String(32), default="openai")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)

    topics: Mapped[List[str]] = mapped_column(JSON, default=list)
    summary: Mapped[str] = mapped_column(Text, default="")
    summary_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    follow_up_actions: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    emotional_overview: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict)

    recording_consented: Mapped[bool] = mapped_column(Boolean, default=False)
    recording_filename: Mapped[Optional[str]] = mapped_column(String(240), nullable=True)


class ProviderSetting(Base):
    __tablename__ = "provider_settings"

    key_name: Mapped[str] = mapped_column(String(64), primary_key=True)
    key_value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
