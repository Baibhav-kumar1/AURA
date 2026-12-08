from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


MEMORY_CATEGORIES = [
    "personal_preferences",
    "learning_preferences",
    "long_term_goals",
    "ongoing_projects",
    "previous_decisions",
    "communication_preferences",
    "conversation_context",
    "mentoring_observations",
]

EMOTIONAL_SIGNALS = [
    "frustration",
    "confusion",
    "excitement",
    "stress",
    "disappointment",
    "confidence",
    "uncertainty",
    "sadness",
    "motivation",
    "curiosity",
    "overwhelm",
]


class MentorBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    tagline: str = Field(default="", max_length=240)
    role_type: str = Field(default="Personal Mentor", max_length=80)
    accent_color: str = Field(default="#8B5CF6", max_length=32)
    personality_traits: List[str] = Field(default_factory=list)
    custom_personality: str = ""
    communication_behaviors: List[str] = Field(default_factory=list)
    mentoring_approaches: List[str] = Field(default_factory=list)
    custom_instructions: str = ""

    voice_provider: Literal["openai", "gemini"] = "openai"
    voice_name: str = "sage"
    speaking_speed: float = Field(default=1.0, ge=0.7, le=1.4)
    speaking_style: str = "warm and grounded"
    language: str = "English"
    accent: str = "Natural / Neutral"
    conversational_tone: str = "Reflective & Direct"
    response_length: Literal["concise", "balanced", "thorough"] = "balanced"
    speaking_pauses: Literal["minimal", "natural", "thoughtful"] = "natural"


class MentorCreate(MentorBase):
    slug: Optional[str] = None
    is_default: bool = False


class MentorUpdate(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    role_type: Optional[str] = None
    accent_color: Optional[str] = None
    personality_traits: Optional[List[str]] = None
    custom_personality: Optional[str] = None
    communication_behaviors: Optional[List[str]] = None
    mentoring_approaches: Optional[List[str]] = None
    custom_instructions: Optional[str] = None
    voice_provider: Optional[Literal["openai", "gemini"]] = None
    voice_name: Optional[str] = None
    speaking_speed: Optional[float] = Field(default=None, ge=0.7, le=1.4)
    speaking_style: Optional[str] = None
    language: Optional[str] = None
    accent: Optional[str] = None
    conversational_tone: Optional[str] = None
    response_length: Optional[Literal["concise", "balanced", "thorough"]] = None
    speaking_pauses: Optional[Literal["minimal", "natural", "thoughtful"]] = None
    version_note: Optional[str] = None


class MentorRead(MentorBase):
    id: str
    slug: str
    is_default: bool
    config_version: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MentorVersionRead(BaseModel):
    id: str
    mentor_id: str
    version: int
    note: str
    snapshot: Dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class MentorTestRequest(BaseModel):
    sample_utterance: str = Field(..., min_length=1, max_length=2000)
    mode: str = "mentor"


class MemoryCreate(BaseModel):
    mentor_id: Optional[str] = None
    category: str
    content: str = Field(..., min_length=1, max_length=3000)
    context_summary: str = ""
    source_session_id: Optional[str] = None
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    is_approved: bool = True


class MemoryUpdate(BaseModel):
    category: Optional[str] = None
    content: Optional[str] = None
    context_summary: Optional[str] = None
    is_approved: Optional[bool] = None


class MemoryRead(BaseModel):
    id: str
    mentor_id: Optional[str]
    category: str
    content: str
    context_summary: str
    source_session_id: Optional[str]
    confidence: float
    is_approved: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class KnowledgeNoteCreate(BaseModel):
    mentor_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=240)
    doc_type: str = "note"
    content: str = Field(..., min_length=1)


class KnowledgeDocumentRead(BaseModel):
    id: str
    mentor_id: Optional[str]
    title: str
    filename: str
    doc_type: str
    preview: str
    chunk_count: int
    char_count: int
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    mentor_id: Optional[str] = None
    top_k: int = Field(default=5, ge=1, le=20)


class EmotionAnalysisRequest(BaseModel):
    utterance: str
    history: List[Dict[str, str]] = Field(default_factory=list)
    speech_rate_wpm: Optional[float] = None
    pause_count: Optional[int] = None
    barge_in: bool = False
    voice_signals_consented: bool = False


class EmotionSignalEstimate(BaseModel):
    signal: str
    likelihood: float
    evidence: str


class EmotionAnalysisResponse(BaseModel):
    primary_hypothesis: Optional[str]
    confidence_level: Literal["low", "moderate"]
    signals: List[EmotionSignalEstimate]
    uncertainty_framing: str
    recommended_stance: str
    response_adaptation_rules: List[str]
    safety_flag: Optional[str] = None
    crisis_guidance: Optional[str] = None


class VoiceSessionInitRequest(BaseModel):
    mentor_id: str
    mode: str = "mentor"  # mentor | reflection | challenge | listen | knowledge
    provider: Optional[Literal["openai", "gemini"]] = None
    voice_name: Optional[str] = None
    language: Optional[str] = None
    recording_consented: bool = False
    voice_signals_consented: bool = False


class SessionUpdatePayload(BaseModel):
    title: Optional[str] = None
    duration_seconds: Optional[int] = None
    topics: Optional[List[str]] = None
    summary: Optional[str] = None
    summary_approved: Optional[bool] = None
    follow_up_actions: Optional[List[Dict[str, Any]]] = None
    emotional_overview: Optional[Dict[str, Any]] = None
    transcript_turns: Optional[List[Dict[str, str]]] = None
    end_session: bool = False


class SessionRead(BaseModel):
    id: str
    mentor_id: Optional[str]
    mentor_name: str
    title: str
    mode: str
    provider_used: str
    started_at: datetime
    ended_at: Optional[datetime]
    duration_seconds: int
    topics: List[str]
    summary: str
    summary_approved: bool
    follow_up_actions: List[Dict[str, Any]]
    emotional_overview: Dict[str, Any]
    recording_consented: bool
    recording_filename: Optional[str]

    model_config = {"from_attributes": True}


class ProviderCredentialsUpdate(BaseModel):
    openai_api_key: Optional[str] = None
    gemini_api_key: Optional[str] = None
    default_voice_provider: Optional[Literal["openai", "gemini"]] = None
