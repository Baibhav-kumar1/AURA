import type {
  AuthConfig,
  AuthUser,
  EmotionAnalysisResponse,
  KnowledgeDocument,
  KnowledgeSearchHit,
  MemoryItem,
  Mentor,
  MentorConfigVersion,
  MentoringSession,
  TranscriptTurn,
  VoiceCatalog,
  VoiceProvider,
  VoiceSessionStartResponse,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const TOKEN_KEY = 'aura_auth_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      setAuthToken(null);
    }
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      message = err.detail || err.message || message;
    } catch {
      message = await res.text().catch(() => message);
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  getAuthConfig: () => request<AuthConfig>('/api/auth/config'),
  login: (email: string, password: string) =>
    request<{ access_token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, name: string, password: string) =>
    request<{ access_token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    }),
  me: () => request<AuthUser>('/api/auth/me'),
  // Voice & Providers
  getVoiceCatalog: () => request<VoiceCatalog>('/api/voice/catalog'),
  updateCredentials: (payload: {
    openai_api_key?: string;
    gemini_api_key?: string;
    default_voice_provider?: VoiceProvider;
  }) =>
    request<VoiceCatalog['providers']>('/api/voice/credentials', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startVoiceSession: (payload: {
    mentor_id: string;
    mode: string;
    provider?: VoiceProvider;
    voice_name?: string;
    language?: string;
    recording_consented: boolean;
    voice_signals_consented: boolean;
  }) =>
    request<VoiceSessionStartResponse>('/api/voice/session/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeVoiceTool: (payload: {
    tool_name: string;
    arguments: Record<string, unknown>;
    mentor_id?: string | null;
    session_id?: string | null;
  }) =>
    request<Record<string, unknown>>('/api/voice/tool-execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeEmotion: (payload: {
    utterance: string;
    history?: Array<{ role: string; text: string }>;
    speech_rate_wpm?: number;
    pause_count?: number;
    barge_in?: boolean;
    voice_signals_consented?: boolean;
  }) =>
    request<EmotionAnalysisResponse>('/api/voice/emotion-analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Mentors
  listMentors: () => request<Mentor[]>('/api/mentors'),
  createMentor: (payload: Partial<Mentor>) =>
    request<Mentor>('/api/mentors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMentor: (id: string, payload: Partial<Mentor> & { version_note?: string }) =>
    request<Mentor>(`/api/mentors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteMentor: (id: string) =>
    request<{ deleted: boolean }>(`/api/mentors/${id}`, { method: 'DELETE' }),
  listMentorVersions: (id: string) =>
    request<MentorConfigVersion[]>(`/api/mentors/${id}/versions`),
  restoreMentorVersion: (mentorId: string, versionId: string) =>
    request<Mentor>(`/api/mentors/${mentorId}/restore/${versionId}`, { method: 'POST' }),
  testMentorPrompt: (mentorId: string, sample_utterance: string, mode = 'mentor') =>
    request<{
      compiled_prompt: string;
      emotion_analysis: EmotionAnalysisResponse;
      sample_reply: string | null;
      provider_used: string | null;
      requires_api_key: boolean;
    }>(`/api/mentors/${mentorId}/test-prompt`, {
      method: 'POST',
      body: JSON.stringify({ sample_utterance, mode }),
    }),

  // Memories
  listMemories: (params?: { mentor_id?: string; category?: string; query?: string }) => {
    const q = new URLSearchParams();
    if (params?.mentor_id) q.set('mentor_id', params.mentor_id);
    if (params?.category) q.set('category', params.category);
    if (params?.query) q.set('query', params.query);
    return request<MemoryItem[]>(`/api/memories?${q.toString()}`);
  },
  createMemory: (payload: {
    mentor_id?: string | null;
    category: string;
    content: string;
    context_summary?: string;
    is_approved?: boolean;
  }) =>
    request<MemoryItem>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMemory: (id: string, payload: Partial<MemoryItem>) =>
    request<MemoryItem>(`/api/memories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id: string) =>
    request<{ deleted: boolean }>(`/api/memories/${id}`, { method: 'DELETE' }),

  // Knowledge Center
  listKnowledge: (mentorId?: string) => {
    const q = mentorId ? `?mentor_id=${encodeURIComponent(mentorId)}` : '';
    return request<KnowledgeDocument[]>(`/api/knowledge${q}`);
  },
  uploadKnowledgeFile: (formData: FormData) =>
    request<KnowledgeDocument>('/api/knowledge/upload', {
      method: 'POST',
      body: formData,
    }),
  createKnowledgeNote: (payload: {
    mentor_id?: string | null;
    title: string;
    doc_type: string;
    content: string;
  }) =>
    request<KnowledgeDocument>('/api/knowledge/note', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  searchKnowledge: (query: string, mentorId?: string | null, topK = 5) =>
    request<{ query: string; results: KnowledgeSearchHit[] }>('/api/knowledge/search', {
      method: 'POST',
      body: JSON.stringify({ query, mentor_id: mentorId || null, top_k: topK }),
    }),
  deleteKnowledge: (id: string) =>
    request<{ deleted: boolean }>(`/api/knowledge/${id}`, { method: 'DELETE' }),

  // Sessions & Insights
  listSessions: (mentorId?: string) => {
    const q = mentorId ? `?mentor_id=${encodeURIComponent(mentorId)}` : '';
    return request<MentoringSession[]>(`/api/sessions${q}`);
  },
  updateSession: (
    id: string,
    payload: Partial<MentoringSession> & {
      transcript_turns?: TranscriptTurn[];
      end_session?: boolean;
    },
  ) =>
    request<MentoringSession>(`/api/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  uploadSessionRecording: (id: string, blob: Blob) => {
    const fd = new FormData();
    fd.append('file', blob, `session-${id}.webm`);
    return request<{ saved: boolean; recording_filename: string }>(`/api/sessions/${id}/recording`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteSessionRecording: (id: string) =>
    request<{ deleted: boolean }>(`/api/sessions/${id}/recording`, { method: 'DELETE' }),
  deleteSession: (id: string) =>
    request<{ deleted: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),
  getRecordingUrl: (id: string) => {
    const token = getAuthToken();
    return token
      ? `${API_BASE}/api/sessions/${id}/recording?token=${encodeURIComponent(token)}`
      : `${API_BASE}/api/sessions/${id}/recording`;
  },
};
