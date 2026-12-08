import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Hand,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '../api/client';
import { RealtimeVoiceClient } from '../audio/realtimeVoiceClient';
import type {
  ConversationMode,
  EmotionAnalysisResponse,
  Mentor,
  OrbState,
  TranscriptTurn,
  VoiceCatalog,
  VoiceProvider,
} from '../types';
import { AIOrb } from './AIOrb';
import { AudioWaveform } from './AudioWaveform';

interface VoiceStageProps {
  mentors: Mentor[];
  activeMentor: Mentor | null;
  onSelectMentor: (mentor: Mentor) => void;
  catalog: VoiceCatalog | null;
  onOpenSettings: () => void;
  onSessionSaved: () => void;
  onOrbStateChange?: (state: OrbState) => void;
}

const STATE_LABEL: Record<OrbState, string> = {
  idle: 'Ready when you are',
  connecting: 'Opening encrypted voice channel…',
  listening: 'Listening naturally — speak anytime',
  processing: 'Reflecting on what you shared…',
  speaking: 'Speaking — interrupt anytime',
  interrupted: 'Listening to you…',
  disconnected: 'Voice connection paused',
};

export const VoiceStage: React.FC<VoiceStageProps> = ({
  mentors,
  activeMentor,
  onSelectMentor,
  catalog,
  onOpenSettings,
  onSessionSaved,
  onOrbStateChange,
}) => {
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [inputBins, setInputBins] = useState<Uint8Array | null>(null);
  const [outputBins, setOutputBins] = useState<Uint8Array | null>(null);

  const [mode, setMode] = useState<ConversationMode>('mentor');
  const [provider, setProvider] = useState<VoiceProvider>('openai');
  const [voiceName, setVoiceName] = useState<string>('sage');
  const [language, setLanguage] = useState<string>('English');
  const [muted, setMuted] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [liveCaption, setLiveCaption] = useState<{ role: 'user' | 'assistant'; text: string } | null>(
    null,
  );
  const [showCaptions, setShowCaptions] = useState(true);
  const [toolActivity, setToolActivity] = useState<string | null>(null);
  const [emotion, setEmotion] = useState<EmotionAnalysisResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Privacy & Consent state (audio storage strictly OFF by default)
  const [consentOpen, setConsentOpen] = useState(false);
  const [micConsentGiven, setMicConsentGiven] = useState(false);
  const micConsentRef = useRef(false);
  const [recordingConsented, setRecordingConsented] = useState(false);
  const [voiceSignalsConsented, setVoiceSignalsConsented] = useState(true);

  // Post-session summary opt-in card
  const [endingSummary, setEndingSummary] = useState<{
    sessionId: string;
    summary: string;
    title: string;
  } | null>(null);

  const clientRef = useRef<RealtimeVoiceClient | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const timerRef = useRef<number | null>(null);
  const lastMentorIdRef = useRef<string | null>(null);

  useEffect(() => {
    onOrbStateChange?.(orbState);
  }, [orbState, onOrbStateChange]);

  useEffect(() => {
    if (activeMentor) {
      let chosenProvider: VoiceProvider = activeMentor.voice_provider || 'openai';
      if (catalog) {
        const isPreferredConfigured =
          chosenProvider === 'openai'
            ? catalog.providers.openai.configured
            : catalog.providers.gemini.configured;
        if (!isPreferredConfigured) {
          if (catalog.providers.gemini.configured) chosenProvider = 'gemini';
          else if (catalog.providers.openai.configured) chosenProvider = 'openai';
        }
      }
      setProvider(chosenProvider);
      const voices = catalog?.voices[chosenProvider] || [];
      const matchingVoice = voices.some((v) => v.id === activeMentor.voice_name)
        ? activeMentor.voice_name
        : voices[0]?.id || (chosenProvider === 'gemini' ? 'Aoede' : 'sage');
      setVoiceName(matchingVoice);

      // Only sync language when switching to a different mentor, never clobber user's manual selection
      if (lastMentorIdRef.current !== activeMentor.id) {
        lastMentorIdRef.current = activeMentor.id;
        setLanguage(activeMentor.language || 'English');
      }
    }
  }, [activeMentor?.id, catalog]);

  useEffect(() => {
    const isLive = orbState !== 'idle' && orbState !== 'disconnected';
    if (isLive && !timerRef.current) {
      timerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);
    } else if (!isLive && timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [orbState]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const isSessionActive =
    orbState === 'connecting' ||
    orbState === 'listening' ||
    orbState === 'processing' ||
    orbState === 'speaking' ||
    orbState === 'interrupted';

  const providerConfigured =
    provider === 'openai'
      ? catalog?.providers.openai.configured
      : catalog?.providers.gemini.configured;

  const beginConversation = async (consentConfirmed = false) => {
    if (!activeMentor) return;
    setErrorMsg(null);
    setEndingSummary(null);

    if (!consentConfirmed && !micConsentRef.current) {
      setConsentOpen(true);
      return;
    }

    if (!providerConfigured) {
      onOpenSettings();
      setErrorMsg(
        `Add your ${provider === 'openai' ? 'OpenAI' : 'Gemini'} API key in Provider Settings to start live voice.`,
      );
      return;
    }

    try {
      setDurationSec(0);
      setLiveCaption(null);
      setEmotion(null);
      turnsRef.current = [];

      const sessionInfo = await api.startVoiceSession({
        mentor_id: activeMentor.id,
        mode,
        provider,
        voice_name: voiceName,
        language,
        recording_consented: recordingConsented,
        voice_signals_consented: voiceSignalsConsented,
      });
      sessionIdRef.current = sessionInfo.session_id;

      const client = new RealtimeVoiceClient({
        onStateChange: (next) => setOrbState(next),
        onInputLevel: (lvl, bins) => {
          setInputLevel(lvl);
          setInputBins(new Uint8Array(bins));
        },
        onOutputLevel: (lvl, bins) => {
          setOutputLevel(lvl);
          setOutputBins(new Uint8Array(bins));
        },
        onLiveCaption: (role, text) => setLiveCaption({ role, text }),
        onTurnComplete: (turns) => {
          turnsRef.current = turns;
        },
        onEmotionUpdate: (analysis) => setEmotion(analysis),
        onToolActivity: (label) => setToolActivity(label),
        onError: (msg) => setErrorMsg(msg),
      });

      clientRef.current = client;
      await client.connect(sessionInfo, {
        recordingConsented,
        voiceSignalsConsented,
      });
    } catch (err) {
      setOrbState('disconnected');
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start voice session');
    }
  };

  const endConversation = async () => {
    const client = clientRef.current;
    const sid = sessionIdRef.current;
    const elapsed = durationSec;
    clientRef.current = null;
    sessionIdRef.current = null;

    let recordedBlob: Blob | null = null;
    if (client) {
      recordedBlob = await client.disconnect();
    }
    setOrbState('idle');
    setMuted(false);

    if (sid) {
      try {
        if (recordedBlob && recordingConsented) {
          await api.uploadSessionRecording(sid, recordedBlob);
        }
        const saved = await api.updateSession(sid, {
          duration_seconds: elapsed,
          transcript_turns: turnsRef.current,
          emotional_overview: emotion
            ? {
                primary_hypothesis: emotion.primary_hypothesis,
                recommended_stance: emotion.recommended_stance,
              }
            : {},
          end_session: true,
        });
        setEndingSummary({
          sessionId: saved.id,
          title: saved.title,
          summary: saved.summary,
        });
        onSessionSaved();
      } catch {
        // non-fatal
      }
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  };

  const availableVoices = catalog?.voices[provider] || [];

  return (
    <div className="relative flex flex-col items-center justify-between min-h-[calc(100vh-5.5rem)] px-4 py-5 select-none">
      {/* Top Status & Mentor Selector Bar */}
      <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <select
              aria-label="Select Mentor Personality"
              value={activeMentor?.id || ''}
              disabled={isSessionActive}
              onChange={(e) => {
                const found = mentors.find((m) => m.id === e.target.value);
                if (found) onSelectMentor(found);
              }}
              className="appearance-none glass-pill rounded-full pl-4 pr-9 py-2 text-sm font-medium text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500/50 disabled:opacity-60 cursor-pointer"
            >
              {mentors.map((m) => (
                <option key={m.id} value={m.id} className="bg-slate-900 text-slate-100">
                  {m.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-400 glass-pill rounded-full px-3 py-1.5">
            {isSessionActive ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Live</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Standby</span>
              </>
            )}
            <span className="text-slate-600">•</span>
            <span className="uppercase tracking-wider text-[11px]">{provider}</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {isSessionActive && (
            <div className="glass-pill rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs font-mono text-slate-200">
              <span
                className={`w-2 h-2 rounded-full ${
                  muted ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'
                }`}
              />
              <span>{muted ? 'MIC MUTED' : 'MIC ACTIVE'}</span>
              <span className="text-slate-500">|</span>
              <span>{formatDuration(durationSec)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setConsentOpen(true)}
            className="glass-pill rounded-full px-3 py-1.5 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer"
            title="Microphone & Audio Privacy Controls"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">
              {recordingConsented ? 'Consent Recording On' : 'Private (No Audio Stored)'}
            </span>
          </button>
        </div>
      </div>

      {/* Central Voice Stage */}
      <div className="flex flex-col items-center justify-center flex-1 w-full max-w-2xl my-4 relative">
        {/* Ambient backdrop glow */}
        <div
          className="absolute inset-0 -z-10 pointer-events-none blur-3xl opacity-35 transition-all duration-700"
          style={{
            background:
              orbState === 'speaking'
                ? 'radial-gradient(circle, rgba(139,92,246,0.45) 0%, transparent 65%)'
                : orbState === 'listening'
                  ? 'radial-gradient(circle, rgba(56,189,248,0.38) 0%, transparent 65%)'
                  : 'radial-gradient(circle, rgba(99,102,241,0.25) 0%, transparent 65%)',
          }}
        />

        {activeMentor && (
          <div className="text-center mb-2 px-4">
            <p className="text-xs uppercase tracking-[0.22em] text-violet-300/80 font-medium">
              {activeMentor.role_type}
            </p>
            <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
              {activeMentor.tagline}
            </p>
          </div>
        )}

        {/* Central Animated AI Orb */}
        <AIOrb
          state={orbState}
          inputLevel={inputLevel}
          outputLevel={outputLevel}
          accentColor={activeMentor?.accent_color}
          onClick={isSessionActive ? undefined : () => void beginConversation()}
        />

        {/* Speaking / Listening State Indicator */}
        <div className="flex items-center gap-2 mt-1">
          {orbState === 'speaking' ? (
            <Volume2 className="w-4 h-4 text-violet-400 animate-pulse" />
          ) : orbState === 'listening' ? (
            <Radio className="w-4 h-4 text-sky-400 animate-pulse" />
          ) : (
            <Sparkles className="w-4 h-4 text-violet-400/70" />
          )}
          <span className="text-sm font-medium text-slate-200 tracking-wide">
            {isSessionActive ? STATE_LABEL[orbState] : 'TALK TO YOUR AI MENTOR'}
          </span>
        </div>

        {/* Audio Waveform Visualization */}
        <div className="mt-3">
          <AudioWaveform state={orbState} inputBins={inputBins} outputBins={outputBins} />
        </div>

        {/* Live Tool or Emotional Context Pulse */}
        <AnimatePresence>
          {toolActivity && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-2 glass-pill rounded-full px-3.5 py-1 text-xs text-sky-300 flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              <span>{toolActivity}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {emotion && (
          <div
            className="mt-2 glass-pill rounded-full px-3.5 py-1 text-xs text-slate-300 flex items-center gap-2"
            title="Uncertain contextual signal — never a clinical diagnosis"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
            <span>
              Adaptive stance: <strong className="text-slate-100 font-medium">{emotion.recommended_stance}</strong>
              {emotion.primary_hypothesis
                ? ` • possible ${emotion.primary_hypothesis} (${emotion.confidence_level})`
                : ''}
            </span>
          </div>
        )}

        {/* Crisis / Safety Support Banner */}
        {emotion?.crisis_guidance && (
          <div className="mt-3 max-w-lg rounded-2xl border border-amber-500/40 bg-amber-950/50 p-3.5 text-xs text-amber-100 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{emotion.crisis_guidance}</p>
          </div>
        )}

        {/* Minimal Single-Line Accessibility Caption (NOT a chat log) */}
        {showCaptions && liveCaption && isSessionActive && (
          <motion.div
            key={liveCaption.text.slice(-24)}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 max-w-xl text-center px-4"
          >
            <p className="text-xs sm:text-sm text-slate-300/90 line-clamp-2 italic">
              <span className="not-italic font-medium text-slate-400 mr-1.5">
                {liveCaption.role === 'user' ? 'You:' : `${activeMentor?.role_type || 'Mentor'}:`}
              </span>
              “{liveCaption.text}”
            </p>
          </motion.div>
        )}

        {errorMsg && (
          <div className="mt-3 max-w-md rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200 text-center">
            {errorMsg}
          </div>
        )}

        {/* Optional End-of-Session Written Summary Opt-In */}
        {endingSummary && !isSessionActive && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 w-full max-w-md glass-panel rounded-2xl p-4 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-violet-300 font-medium">
                Session Recap Ready
              </span>
              <button
                type="button"
                onClick={() => setEndingSummary(null)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <p className="text-sm font-semibold text-white mt-1">{endingSummary.title}</p>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{endingSummary.summary}</p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await api.updateSession(endingSummary.sessionId, { summary_approved: true });
                  setEndingSummary(null);
                  onSessionSaved();
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/80 hover:bg-violet-500 px-3 py-1 text-xs font-medium text-white cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Summary
              </button>
            </div>
          </motion.div>
        )}
      </div>

      {/* Bottom Voice Controls Dock */}
      <div className="w-full max-w-3xl flex flex-col items-center gap-3 z-10">
        {/* Primary Call / Mic Controls */}
        <div className="flex items-center gap-3">
          {!isSessionActive ? (
            <button
              type="button"
              onClick={() => void beginConversation()}
              className="group relative inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-violet-600 via-indigo-500 to-sky-500 hover:from-violet-500 hover:via-indigo-400 hover:to-sky-400 px-8 py-3.5 text-sm font-semibold text-white shadow-[0_0_35px_rgba(139,92,246,0.42)] hover:shadow-[0_0_45px_rgba(56,189,248,0.5)] border border-white/20 transition-all duration-300 cursor-pointer"
            >
              <Mic className="w-5 h-5 group-hover:scale-110 transition-transform" />
              <span>Talk to Your AI Mentor</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className={`rounded-full p-3.5 border transition cursor-pointer ${
                  muted
                    ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                    : 'glass-pill text-slate-200 hover:text-white'
                }`}
                title={muted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {orbState === 'speaking' && (
                <button
                  type="button"
                  onClick={() => clientRef.current?.interruptAI()}
                  className="inline-flex items-center gap-2 rounded-full glass-pill px-4 py-3 text-xs font-medium text-sky-300 hover:text-white border-sky-400/30 cursor-pointer"
                >
                  <Hand className="w-4 h-4" />
                  <span>Interrupt</span>
                </button>
              )}

              <button
                type="button"
                onClick={endConversation}
                className="inline-flex items-center gap-2 rounded-full bg-rose-600/90 hover:bg-rose-500 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-900/30 transition cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End Session</span>
              </button>
            </>
          )}
        </div>

        {/* Mode, Provider & Voice Configuration Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <select
            aria-label="Conversation Mode"
            value={mode}
            disabled={isSessionActive}
            onChange={(e) => setMode(e.target.value as ConversationMode)}
            className="glass-pill rounded-full px-3.5 py-1.5 text-slate-200 focus:outline-none cursor-pointer disabled:opacity-60"
          >
            {(catalog?.modes || []).map((m) => (
              <option key={m.id} value={m.id} className="bg-slate-900">
                Mode: {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Voice Provider"
            value={provider}
            disabled={isSessionActive}
            onChange={(e) => {
              const p = e.target.value as VoiceProvider;
              setProvider(p);
              const first = catalog?.voices[p]?.[0]?.id;
              if (first) setVoiceName(first);
            }}
            className="glass-pill rounded-full px-3.5 py-1.5 text-slate-200 focus:outline-none cursor-pointer disabled:opacity-60"
          >
            <option value="openai" className="bg-slate-900">
              Engine: OpenAI Realtime (WebRTC)
            </option>
            <option value="gemini" className="bg-slate-900">
              Engine: Gemini Live (WebSocket)
            </option>
          </select>

          <select
            aria-label="Voice Selection"
            value={voiceName}
            disabled={isSessionActive}
            onChange={(e) => setVoiceName(e.target.value)}
            className="glass-pill rounded-full px-3.5 py-1.5 text-slate-200 focus:outline-none cursor-pointer disabled:opacity-60"
          >
            {availableVoices.map((v) => (
              <option key={v.id} value={v.id} className="bg-slate-900">
                Voice: {v.label} ({v.character})
              </option>
            ))}
          </select>

          <select
            aria-label="Language Selection"
            value={language}
            disabled={isSessionActive}
            onChange={(e) => setLanguage(e.target.value)}
            className="glass-pill rounded-full px-3.5 py-1.5 text-slate-200 focus:outline-none cursor-pointer disabled:opacity-60"
          >
            {(
              catalog?.languages || [
                'English',
                'Hindi',
                'Hinglish',
                'Marathi',
                'Bhojpuri',
                'Maithili',
                'Kannada',
                'Auto-detect (Any Language)',
              ]
            ).map((lang) => (
              <option key={lang} value={lang} className="bg-slate-900">
                {lang.startsWith('Auto') ? `Language: ${lang}` : `Language: ${lang} (Locked)`}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCaptions((c) => !c)}
            className={`glass-pill rounded-full px-3 py-1.5 transition cursor-pointer ${
              showCaptions ? 'text-violet-300 border-violet-500/30' : 'text-slate-400'
            }`}
          >
            Captions: {showCaptions ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Microphone & Privacy Consent Modal */}
      {consentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-sky-300">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="text-lg font-semibold text-white">Voice Privacy & Mic Access</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              AURA streams microphone audio strictly while a session is active, using hardware echo
              cancellation. Audio is <strong>not recorded or saved</strong> by default. You can
              mute or stop immediately at any moment.
            </p>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={voiceSignalsConsented}
                onChange={(e) => setVoiceSignalsConsented(e.target.checked)}
                className="mt-0.5 accent-violet-500"
              />
              <span>
                Allow tentative speech-pattern context (pacing & pauses). Treated strictly as
                uncertain conversational cues, never clinical diagnoses.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={recordingConsented}
                onChange={(e) => setRecordingConsented(e.target.checked)}
                className="mt-0.5 accent-violet-500"
              />
              <span>
                Optional: Save audio playback for this session in Session Insights (you can delete it
                anytime).
              </span>
            </label>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConsentOpen(false)}
                className="rounded-full px-4 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  micConsentRef.current = true;
                  setMicConsentGiven(true);
                  setConsentOpen(false);
                  if (!isSessionActive) {
                    void beginConversation(true);
                  }
                }}
                className="rounded-full bg-violet-600 hover:bg-violet-500 px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Allow Mic & Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
