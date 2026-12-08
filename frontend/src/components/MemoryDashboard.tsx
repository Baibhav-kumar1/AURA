import React, { useEffect, useState } from 'react';
import { Brain, CheckCircle2, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import type { MemoryCategory, MemoryItem, Mentor } from '../types';

interface MemoryDashboardProps {
  mentors: Mentor[];
  activeMentor: Mentor | null;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  personal_preferences: 'Personal Preferences',
  learning_preferences: 'Learning Preferences',
  long_term_goals: 'Long-Term Goals',
  ongoing_projects: 'Ongoing Projects',
  previous_decisions: 'Previous Decisions',
  communication_preferences: 'Communication Preferences',
  conversation_context: 'Conversation Context',
  mentoring_observations: 'Mentoring Observations',
};

export const MemoryDashboard: React.FC<MemoryDashboardProps> = ({ mentors, activeMentor }) => {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [mentorFilter, setMentorFilter] = useState<string>(activeMentor?.id || '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');

  const [newCategory, setNewCategory] = useState<MemoryCategory>('ongoing_projects');
  const [newContent, setNewContent] = useState('');
  const [newContext, setNewContext] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMemories = async () => {
    const items = await api.listMemories({
      mentor_id: mentorFilter || undefined,
      category: categoryFilter || undefined,
      query: query || undefined,
    });
    setMemories(items);
  };

  useEffect(() => {
    void loadMemories();
  }, [mentorFilter, categoryFilter, query]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setErrorMsg(null);
    try {
      await api.createMemory({
        mentor_id: mentorFilter || null,
        category: newCategory,
        content: newContent.trim(),
        context_summary: newContext.trim(),
        is_approved: true,
      });
      setNewContent('');
      setNewContext('');
      await loadMemories();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save memory');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-violet-400 font-medium">
          Persistent Context & User-Controlled Memory
        </p>
        <h1 className="text-2xl font-semibold text-white mt-1">Memory Dashboard</h1>
        <p className="text-xs text-slate-400 mt-1">
          AURA remembers durable context across voice conversations while never storing transient
          moods as permanent personality traits.
        </p>
      </div>

      {/* Add Memory Form */}
      <form onSubmit={handleAdd} className="glass-panel rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Plus className="w-4 h-4 text-sky-400" /> Add Persistent Context
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs text-white"
          >
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <input
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="What should your mentor remember? (e.g., Launching B2B SaaS MVP in Q2)"
            className="md:col-span-2 rounded-xl bg-slate-900/80 border border-slate-700/60 px-3.5 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Save Memory
          </button>
        </div>
        <input
          value={newContext}
          onChange={(e) => setNewContext(e.target.value)}
          placeholder="Optional context note (e.g., Discussed customer acquisition channels)"
          className="w-full rounded-xl bg-slate-900/60 border border-slate-800 px-3.5 py-1.5 text-xs text-slate-300"
        />
        {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
      </form>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Semantic search across memories…"
            className="w-full rounded-full glass-pill pl-10 pr-4 py-2 text-xs text-white focus:outline-none"
          />
        </div>

        <select
          value={mentorFilter}
          onChange={(e) => setMentorFilter(e.target.value)}
          className="glass-pill rounded-full px-3.5 py-2 text-xs text-slate-200"
        >
          <option value="" className="bg-slate-900">
            All Mentors
          </option>
          {mentors.map((m) => (
            <option key={m.id} value={m.id} className="bg-slate-900">
              {m.name}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="glass-pill rounded-full px-3.5 py-2 text-xs text-slate-200"
        >
          <option value="" className="bg-slate-900">
            All Categories
          </option>
          {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k} className="bg-slate-900">
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Memory Cards */}
      {memories.length === 0 ? (
        <div className="glass-panel rounded-3xl p-10 text-center text-slate-400 text-sm">
          <Brain className="w-8 h-8 mx-auto mb-2 text-violet-400/60" />
          No memories match this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {memories.map((item) => (
            <div key={item.id} className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-violet-500/20 border border-violet-400/30 px-2.5 py-0.5 text-[11px] text-violet-200">
                  {CATEGORY_LABELS[item.category] || item.category}
                </span>
                <div className="flex items-center gap-2">
                  {!item.is_approved && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateMemory(item.id, { is_approved: true });
                        await loadMemories();
                      }}
                      className="text-[11px] text-emerald-300 hover:text-emerald-200 flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setEditContent(item.content);
                    }}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    title="Edit memory"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteMemory(item.id);
                      await loadMemories();
                    }}
                    className="text-slate-400 hover:text-rose-400 cursor-pointer"
                    title="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingId === item.id ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 p-2 text-xs text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs text-slate-400 flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" /> Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateMemory(item.id, { content: editContent });
                        setEditingId(null);
                        await loadMemories();
                      }}
                      className="rounded-full bg-violet-600 px-3 py-1 text-xs text-white cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-100 leading-relaxed">{item.content}</p>
              )}

              {item.context_summary && (
                <p className="text-xs text-slate-400">{item.context_summary}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
