import React, { useEffect, useState } from 'react';
import {
  Check,
  History,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  EmotionAnalysisResponse,
  Mentor,
  MentorConfigVersion,
  VoiceCatalog,
  VoiceProvider,
} from '../types';

interface MentorStudioProps {
  mentors: Mentor[];
  activeMentor: Mentor | null;
  catalog: VoiceCatalog | null;
  onSelectMentor: (mentor: Mentor) => void;
  onMentorsChanged: () => Promise<void>;
}

const PERSONALITY_OPTIONS = [
  'Friendly',
  'Strict',
  'Analytical',
  'Supportive',
  'Professional',
  'Strategic',
  'Critical thinker',
  'Emotionally supportive',
  'Highly practical',
];

const COMMUNICATION_OPTIONS = [
  'Calm and thoughtful',
  'Direct and honest',
  'Conversational',
  'Detailed',
  'Short and concise',
  'Curious and questioning',
  'Challenging',
  'Encouraging',
];

const APPROACH_OPTIONS = [
  'Listen first',
  'Ask questions before giving advice',
  'Challenge weak reasoning',
  'Give practical solutions',
  'Explain things step by step',
  'Focus on long-term growth',
  'Prioritize emotional support when appropriate',
];

const STARTER_INSTRUCTIONS = [
  'Never agree with me automatically.',
  'Understand the situation before suggesting a solution.',
  'If I am making a poor decision, explain why.',
  'Speak naturally, like an experienced mentor.',
  'Do not give generic motivational advice.',
  'Help me think independently instead of making every decision for me.',
  'Be supportive when necessary but remain honest.',
];

export const MentorStudio: React.FC<MentorStudioProps> = ({
  mentors,
  activeMentor,
  catalog,
  onSelectMentor,
  onMentorsChanged,
}) => {
  const [draft, setDraft] = useState<Mentor | null>(activeMentor);
  const [versions, setVersions] = useState<MentorConfigVersion[]>([]);
  const [versionNote, setVersionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [testUtterance, setTestUtterance] = useState(
    "Honestly, I'm feeling pulled in five directions on my startup launch and not sure which customer segment to pitch first.",
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    compiled_prompt: string;
    emotion_analysis: EmotionAnalysisResponse;
    sample_reply: string | null;
    requires_api_key: boolean;
  } | null>(null);

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Personal Mentor');

  useEffect(() => {
    setDraft(activeMentor);
    setTestResult(null);
    if (activeMentor) {
      api.listMentorVersions(activeMentor.id).then(setVersions).catch(() => setVersions([]));
    }
  }, [activeMentor?.id, activeMentor?.config_version]);

  if (!draft) return null;

  const toggleItem = (
    field: 'personality_traits' | 'communication_behaviors' | 'mentoring_approaches',
    value: string,
  ) => {
    const list = draft[field] || [];
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
    setDraft({ ...draft, [field]: next });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateMentor(draft.id, {
        name: draft.name,
        tagline: draft.tagline,
        role_type: draft.role_type,
        accent_color: draft.accent_color,
        personality_traits: draft.personality_traits,
        custom_personality: draft.custom_personality,
        communication_behaviors: draft.communication_behaviors,
        mentoring_approaches: draft.mentoring_approaches,
        custom_instructions: draft.custom_instructions,
        voice_provider: draft.voice_provider,
        voice_name: draft.voice_name,
        speaking_speed: draft.speaking_speed,
        speaking_style: draft.speaking_style,
        language: draft.language,
        accent: draft.accent,
        conversational_tone: draft.conversational_tone,
        response_length: draft.response_length,
        speaking_pauses: draft.speaking_pauses,
        version_note: versionNote || 'Updated in Mentor Training Studio',
      });
      setVersionNote('');
      await onMentorsChanged();
      onSelectMentor(updated);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await api.createMentor({
      name: newName.trim(),
      role_type: newRole.trim() || 'Custom Mentor',
      tagline: 'Custom-trained voice AI mentor.',
      personality_traits: ['Analytical', 'Supportive'],
      communication_behaviors: ['Calm and thoughtful', 'Direct and honest'],
      mentoring_approaches: ['Listen first', 'Ask questions before giving advice'],
      custom_instructions: 'Speak naturally and challenge weak reasoning respectfully.',
    });
    setNewName('');
    setCreating(false);
    await onMentorsChanged();
    onSelectMentor(created);
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api.testMentorPrompt(draft.id, testUtterance);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const availableVoices = catalog?.voices[draft.voice_provider] || [];

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-violet-400 font-medium">
            Custom Mentor Training Studio
          </p>
          <h1 className="text-2xl font-semibold text-white mt-1">Train Your AI Mentor</h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="glass-pill rounded-full px-4 py-2 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-sky-400" /> New Mentor
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-full bg-gradient-to-r from-violet-600 to-sky-500 hover:from-violet-500 hover:to-sky-400 px-5 py-2 text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg shadow-violet-600/20 cursor-pointer disabled:opacity-60"
          >
            {savedBanner ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : savedBanner ? 'Saved!' : `Save v${draft.config_version + 1}`}</span>
          </button>
        </div>
      </div>

      {/* Mentor Selector Strip */}
      <div className="flex flex-wrap gap-2">
        {mentors.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelectMentor(m)}
            className={`rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer flex items-center gap-2 ${
              m.id === draft.id
                ? 'bg-violet-600/30 border border-violet-400/50 text-white'
                : 'glass-pill text-slate-300 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.accent_color }} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Personality, Communication, Approach, Instructions */}
        <div className="lg:col-span-2 space-y-6">
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-violet-400" /> Identity & Role
              </h2>
              {!draft.is_default && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteMentor(draft.id);
                    await onMentorsChanged();
                  }}
                  className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Mentor Name</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700/60 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Role Type</label>
                <input
                  value={draft.role_type}
                  onChange={(e) => setDraft({ ...draft, role_type: e.target.value })}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700/60 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Tagline</label>
              <input
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700/60 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div className="glass-panel rounded-3xl p-6 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-white mb-2.5">Personality</h3>
              <div className="flex flex-wrap gap-2">
                {PERSONALITY_OPTIONS.map((trait) => {
                  const active = draft.personality_traits.includes(trait);
                  return (
                    <button
                      key={trait}
                      type="button"
                      onClick={() => toggleItem('personality_traits', trait)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                        active
                          ? 'bg-violet-500/30 border border-violet-400/60 text-violet-100'
                          : 'bg-slate-900/60 border border-slate-700/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {trait}
                    </button>
                  );
                })}
              </div>
              <input
                value={draft.custom_personality}
                onChange={(e) => setDraft({ ...draft, custom_personality: e.target.value })}
                placeholder="Custom personality nuance (e.g., calm former founder who asks piercing second-order questions)…"
                className="mt-3 w-full rounded-xl bg-slate-900/70 border border-slate-700/60 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white mb-2.5">Communication Behaviour</h3>
              <div className="flex flex-wrap gap-2">
                {COMMUNICATION_OPTIONS.map((item) => {
                  const active = draft.communication_behaviors.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleItem('communication_behaviors', item)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                        active
                          ? 'bg-sky-500/25 border border-sky-400/60 text-sky-100'
                          : 'bg-slate-900/60 border border-slate-700/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white mb-2.5">Mentoring Approach</h3>
              <div className="flex flex-wrap gap-2">
                {APPROACH_OPTIONS.map((item) => {
                  const active = draft.mentoring_approaches.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleItem('mentoring_approaches', item)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                        active
                          ? 'bg-indigo-500/30 border border-indigo-400/60 text-indigo-100'
                          : 'bg-slate-900/60 border border-slate-700/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom Instructions Editor */}
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Custom Behavioral Instructions</h3>
              <span className="text-[11px] text-slate-400">Directly shapes live voice system behavior</span>
            </div>
            <textarea
              rows={7}
              value={draft.custom_instructions}
              onChange={(e) => setDraft({ ...draft, custom_instructions: e.target.value })}
              placeholder="Write direct behavioral instructions for your mentor…"
              className="w-full rounded-2xl bg-slate-950/70 border border-slate-700/60 p-4 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-violet-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {STARTER_INSTRUCTIONS.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => {
                    if (!draft.custom_instructions.includes(tpl)) {
                      setDraft({
                        ...draft,
                        custom_instructions: draft.custom_instructions
                          ? `${draft.custom_instructions.trim()}\n${tpl}`
                          : tpl,
                      });
                    }
                  }}
                  className="rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 px-3 py-1 text-[11px] text-slate-300 cursor-pointer"
                >
                  + {tpl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Voice Customization, Testing, Version History */}
        <div className="space-y-6">
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white">Voice & Delivery</h3>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Realtime Engine</label>
              <select
                value={draft.voice_provider}
                onChange={(e) => {
                  const vp = e.target.value as VoiceProvider;
                  const firstVoice = catalog?.voices[vp]?.[0]?.id || 'sage';
                  setDraft({ ...draft, voice_provider: vp, voice_name: firstVoice });
                }}
                className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs text-white"
              >
                <option value="openai">OpenAI Realtime API</option>
                <option value="gemini">Google Gemini Live API</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Voice Persona</label>
              <select
                value={draft.voice_name}
                onChange={(e) => setDraft({ ...draft, voice_name: e.target.value })}
                className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs text-white"
              >
                {availableVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.character}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Speaking Speed ({draft.speaking_speed.toFixed(2)}x)
              </label>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={draft.speaking_speed}
                onChange={(e) => setDraft({ ...draft, speaking_speed: parseFloat(e.target.value) })}
                className="w-full accent-violet-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Language (or type any dialect)</label>
                <input
                  list="aura-language-options"
                  value={draft.language}
                  onChange={(e) => setDraft({ ...draft, language: e.target.value })}
                  placeholder="e.g., Hindi, Bhojpuri, Maithili, Kannada…"
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-2.5 py-2 text-xs text-white"
                />
                <datalist id="aura-language-options">
                  {(
                    catalog?.languages || [
                      'Auto-detect (Any Language)',
                      'English',
                      'English (Indian)',
                      'Hindi',
                      'Hinglish',
                      'Marathi',
                      'Bhojpuri',
                      'Maithili',
                      'Kannada',
                      'Tamil',
                      'Telugu',
                      'Bengali',
                    ]
                  ).map((lang) => (
                    <option key={lang} value={lang} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Response Length</label>
                <select
                  value={draft.response_length}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      response_length: e.target.value as Mentor['response_length'],
                    })
                  }
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-2.5 py-2 text-xs text-white"
                >
                  <option value="concise">Concise</option>
                  <option value="balanced">Balanced</option>
                  <option value="thorough">Thorough</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Speaking Pauses</label>
                <select
                  value={draft.speaking_pauses}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      speaking_pauses: e.target.value as Mentor['speaking_pauses'],
                    })
                  }
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-2.5 py-2 text-xs text-white"
                >
                  <option value="minimal">Minimal</option>
                  <option value="natural">Natural</option>
                  <option value="thoughtful">Thoughtful</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Accent</label>
                <input
                  value={draft.accent}
                  onChange={(e) => setDraft({ ...draft, accent: e.target.value })}
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Snapshot Note (optional)</label>
              <input
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="e.g., More direct feedback style"
                className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          {/* Live Test Studio */}
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" /> Test Configuration
            </h3>
            <textarea
              rows={3}
              value={testUtterance}
              onChange={(e) => setTestUtterance(e.target.value)}
              className="w-full rounded-xl bg-slate-950/70 border border-slate-700/60 p-3 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 py-2 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" />
              <span>{testing ? 'Evaluating…' : 'Simulate Mentor & Emotion Check'}</span>
            </button>

            {testResult && (
              <div className="space-y-2 pt-2 text-xs">
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
                  <p className="text-[11px] text-violet-300 font-medium">
                    Emotional Intelligence Read: {testResult.emotion_analysis.recommended_stance}
                  </p>
                  <p className="text-slate-400 mt-1">
                    {testResult.emotion_analysis.uncertainty_framing}
                  </p>
                </div>
                {testResult.sample_reply ? (
                  <div className="rounded-xl bg-violet-950/30 border border-violet-500/30 p-3 text-slate-200 leading-relaxed">
                    {testResult.sample_reply}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-300/90">
                    Compiled prompt & emotional adaptation verified. Configure an OpenAI or Gemini
                    key in Provider Settings to generate a live model reply preview.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Version History & Restore */}
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-violet-400" /> Configuration History
            </h3>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/60 border border-slate-800 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono text-violet-300">v{ver.version}</span>
                    <span className="text-slate-300 ml-2">{ver.note}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const restored = await api.restoreMentorVersion(draft.id, ver.id);
                      await onMentorsChanged();
                      onSelectMentor(restored);
                    }}
                    className="text-sky-400 hover:text-sky-300 flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Create New Mentor Modal */}
      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleCreateMentor} className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Create New AI Mentor</h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Mentor Name</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Strategos — Product Advisor"
                className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Role / Specialty</label>
              <input
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="e.g., Startup Mentor"
                className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-violet-600 hover:bg-violet-500 px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Create Mentor
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
