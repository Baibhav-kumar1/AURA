import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Sparkles, Trash2, Volume2 } from 'lucide-react';
import { api } from '../api/client';
import type { MentoringSession } from '../types';

export const SessionInsights: React.FC = () => {
  const [sessions, setSessions] = useState<MentoringSession[]>([]);

  const loadSessions = async () => {
    const data = await api.listSessions();
    setSessions(data);
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-violet-400 font-medium">
          Reflection & Mentoring Continuity
        </p>
        <h1 className="text-2xl font-semibold text-white mt-1">Session Insights</h1>
        <p className="text-xs text-slate-400 mt-1">
          Structured mentoring cards—topics, user-approved summaries, and follow-up actions. No
          chat logs; audio playback appears only when you explicitly consented.
        </p>
      </div>

      {sessions.length === 0 ? (
        <div className="glass-panel rounded-3xl p-12 text-center text-slate-400 text-sm">
          <Sparkles className="w-8 h-8 mx-auto mb-2 text-violet-400/60" />
          Complete a voice mentoring session to see structured insights here.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {sessions.map((sess) => (
            <div key={sess.id} className="glass-panel rounded-3xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-violet-300 font-medium">
                    {sess.mentor_name} • {sess.mode}
                  </span>
                  <h2 className="text-lg font-semibold text-white mt-0.5">{sess.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteSession(sess.id);
                    await loadSessions();
                  }}
                  className="text-slate-400 hover:text-rose-400 cursor-pointer"
                  title="Delete session"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {new Date(sess.started_at).toLocaleDateString()}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDuration(sess.duration_seconds)}
                </span>
                <span className="uppercase">{sess.provider_used}</span>
              </div>

              {sess.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {sess.topics.map((t, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-slate-900/80 border border-slate-700/60 px-2.5 py-0.5 text-[11px] text-slate-300"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {sess.summary && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400">
                      Summary
                    </span>
                    {sess.summary_approved ? (
                      <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> User-Approved
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateSession(sess.id, { summary_approved: true });
                          await loadSessions();
                        }}
                        className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        Approve Summary
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{sess.summary}</p>
                </div>
              )}

              {sess.follow_up_actions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">
                    Follow-Up Actions
                  </p>
                  {sess.follow_up_actions.map((act) => (
                    <label
                      key={act.id}
                      className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={act.completed}
                        onChange={async (e) => {
                          const next = sess.follow_up_actions.map((item) =>
                            item.id === act.id
                              ? { ...item, completed: e.target.checked }
                              : item,
                          );
                          await api.updateSession(sess.id, { follow_up_actions: next });
                          await loadSessions();
                        }}
                        className="mt-0.5 accent-violet-500"
                      />
                      <span className={act.completed ? 'line-through text-slate-500' : ''}>
                        {act.text}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {sess.recording_filename && (
                <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-sky-300 flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" /> Consented Session Recording
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteSessionRecording(sess.id);
                        await loadSessions();
                      }}
                      className="text-rose-400 hover:text-rose-300 text-[11px] cursor-pointer"
                    >
                      Delete Audio
                    </button>
                  </div>
                  <audio controls src={api.getRecordingUrl(sess.id)} className="w-full h-8" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
