export type OrbState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'disconnected';

export type VoiceProvider = 'openai' | 'gemini';

export type ConversationMode = 'mentor' | 'reflection' | 'challenge' | 'listen' | 'knowledge';

export interface Mentor {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  role_type: string;
  accent_color: string;
  is_default: boolean;
  personality_traits: string[];
  custom_personality: string;
  communication_behaviors: string[];
  mentoring_approaches: string[];
  custom_instructions: string;
  voice_provider: VoiceProvider;
  voice_name: string;
  speaking_speed: number;
  speaking_style: string;
  language: string;
  accent: string;
  conversational_tone: string;
  response_length: 'concise' | 'balanced' | 'thorough';
  speaking_pauses: 'minimal' | 'natural' | 'thoughtful';
  config_version: number;
  created_at: string;
  updated_at: string;
}

export interface MentorConfigVersion {
  id: string;
  mentor_id: string;
  version: number;
  note: string;
  snapshot: Partial<Mentor>;
  created_at: string;
}

export type MemoryCategory =
  | 'personal_preferences'
  | 'learning_preferences'
  | 'long_term_goals'
  | 'ongoing_projects'
  | 'previous_decisions'
  | 'communication_preferences'
  | 'conversation_context'
  | 'mentoring_observations';

export interface MemoryItem {
  id: string;
  mentor_id: string | null;
  category: MemoryCategory;
  content: string;
  context_summary: string;
  source_session_id: string | null;
  confidence: number;
  is_approved: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeDocument {
  id: string;
  mentor_id: string | null;
  title: string;
  filename: string;
  doc_type: string;
  preview: string;
  chunk_count: number;
  char_count: number;
  status: string;
  created_at: string;
}

export interface KnowledgeSearchHit {
  chunk_id: string;
  document_id: string;
  title: string;
  doc_type: string;
  chunk_index: number;
  content: string;
  score: number;
}

export interface EmotionSignalEstimate {
  signal: string;
  likelihood: number;
  evidence: string;
}

export interface EmotionAnalysisResponse {
  primary_hypothesis: string | null;
  confidence_level: 'low' | 'moderate';
  signals: EmotionSignalEstimate[];
  uncertainty_framing: string;
  recommended_stance: string;
  response_adaptation_rules: string[];
  safety_flag: string | null;
  crisis_guidance: string | null;
}

export interface FollowUpAction {
  id: string;
  text: string;
  completed: boolean;
}

export interface MentoringSession {
  id: string;
  mentor_id: string | null;
  mentor_name: string;
  title: string;
  mode: string;
  provider_used: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  topics: string[];
  summary: string;
  summary_approved: boolean;
  follow_up_actions: FollowUpAction[];
  emotional_overview: Record<string, unknown>;
  recording_consented: boolean;
  recording_filename: string | null;
}

export interface VoiceOption {
  id: string;
  label: string;
  character: string;
}

export interface ModeOption {
  id: ConversationMode;
  label: string;
  description: string;
}

export interface VoiceCatalog {
  providers: {
    openai: { configured: boolean; masked_key: string; model: string; transport: string };
    gemini: { configured: boolean; masked_key: string; model: string; transport: string };
    default_voice_provider: VoiceProvider;
  };
  voices: Record<VoiceProvider, VoiceOption[]>;
  modes: ModeOption[];
  languages: string[];
}

export interface VoiceSessionStartResponse {
  session_id: string;
  mentor_id: string;
  mentor_name: string;
  mode: string;
  memories_loaded: number;
  provider: VoiceProvider;
  transport: 'webrtc' | 'websocket';
  voice: string;
  language?: string;
  model?: string;
  client_secret?: string;
  webrtc_url?: string;
  ws_path?: string;
}

export interface TranscriptTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  is_admin: boolean;
}

export interface AuthConfig {
  auth_required: boolean;
  clerk_enabled: boolean;
}
