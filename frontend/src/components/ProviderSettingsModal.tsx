import React, { useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { api } from '../api/client';
import type { VoiceCatalog, VoiceProvider } from '../types';

interface ProviderSettingsModalProps {
  open: boolean;
  catalog: VoiceCatalog | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const ProviderSettingsModal: React.FC<ProviderSettingsModalProps> = ({
  open,
  catalog,
  onClose,
  onSaved,
}) => {
  const [openaiKey, setOpenaiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [defaultProvider, setDefaultProvider] = useState<VoiceProvider>(
    catalog?.providers.default_voice_provider || 'openai',
  );
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateCredentials({
        ...(openaiKey.trim() ? { openai_api_key: openaiKey.trim() } : {}),
        ...(geminiKey.trim() ? { gemini_api_key: geminiKey.trim() } : {}),
        default_voice_provider: defaultProvider,
      });
      setOpenaiKey('');
      setGeminiKey('');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <form onSubmit={handleSave} className="glass-panel rounded-3xl max-w-lg w-full p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-violet-300">
            <KeyRound className="w-5 h-5" />
            <h3 className="text-lg font-semibold text-white">Voice AI Provider Settings</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>
            API keys are stored and used strictly server-side in FastAPI. Frontend clients only
            receive short-lived ephemeral WebRTC tokens or connect through our backend WebSocket
            bridge.
          </span>
        </p>

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            OpenAI API Key{' '}
            <span className="text-slate-500">
              ({catalog?.providers.openai.configured ? `Configured: ${catalog.providers.openai.masked_key}` : 'Not set'})
            </span>
          </label>
          <input
            type="password"
            value={openaiKey}
            onChange={(e) => setOpenaiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3.5 py-2 text-xs text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            Google Gemini API Key{' '}
            <span className="text-slate-500">
              ({catalog?.providers.gemini.configured ? `Configured: ${catalog.providers.gemini.masked_key}` : 'Not set'})
            </span>
          </label>
          <input
            type="password"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            placeholder="AIza..."
            className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3.5 py-2 text-xs text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Default Realtime Provider</label>
          <select
            value={defaultProvider}
            onChange={(e) => setDefaultProvider(e.target.value as VoiceProvider)}
            className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2 text-xs text-white"
          >
            <option value="openai">OpenAI Realtime API (WebRTC)</option>
            <option value="gemini">Google Gemini Live API (WebSocket)</option>
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-violet-600 hover:bg-violet-500 px-5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Securely'}
          </button>
        </div>
      </form>
    </div>
  );
};
