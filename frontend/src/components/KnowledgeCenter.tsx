import React, { useEffect, useState } from 'react';
import { BookOpen, FileUp, Search, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { KnowledgeDocument, KnowledgeSearchHit, Mentor } from '../types';

interface KnowledgeCenterProps {
  mentors: Mentor[];
  activeMentor: Mentor | null;
}

export const KnowledgeCenter: React.FC<KnowledgeCenterProps> = ({ mentors, activeMentor }) => {
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [mentorScope, setMentorScope] = useState<string>(activeMentor?.id || '');
  const [docType, setDocType] = useState('document');
  const [uploading, setUploading] = useState(false);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDocs = async () => {
    const list = await api.listKnowledge(mentorScope || undefined);
    setDocs(list);
  };

  useEffect(() => {
    void loadDocs();
  }, [mentorScope]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name.replace(/\.[^.]+$/, ''));
      fd.append('doc_type', docType);
      if (mentorScope) fd.append('mentor_id', mentorScope);
      await api.uploadKnowledgeFile(fd);
      await loadDocs();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    setErrorMsg(null);
    await api.createKnowledgeNote({
      mentor_id: mentorScope || null,
      title: noteTitle.trim(),
      doc_type: 'note',
      content: noteContent.trim(),
    });
    setNoteTitle('');
    setNoteContent('');
    await loadDocs();
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await api.searchKnowledge(searchQuery.trim(), mentorScope || null, 5);
      setSearchHits(res.results);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-violet-400 font-medium">
            Retrieval-Augmented Voice Grounding
          </p>
          <h1 className="text-2xl font-semibold text-white mt-1">Knowledge Center</h1>
          <p className="text-xs text-slate-400 mt-1">
            Upload PDFs, books, research papers, strategy docs, or notes. Your mentor retrieves and
            cites them live while speaking with you.
          </p>
        </div>

        <select
          value={mentorScope}
          onChange={(e) => setMentorScope(e.target.value)}
          className="glass-pill rounded-full px-4 py-2 text-xs text-slate-200"
        >
          <option value="" className="bg-slate-900">
            Shared Across All Mentors
          </option>
          {mentors.map((m) => (
            <option key={m.id} value={m.id} className="bg-slate-900">
              Scoped to: {m.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Document */}
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <FileUp className="w-4 h-4 text-sky-400" /> Upload Documents & Books
          </h2>
          <div className="flex items-center gap-3">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs text-white"
            >
              <option value="document">Strategy / Reference Doc</option>
              <option value="book">Book / Guide</option>
              <option value="paper">Research Paper</option>
              <option value="instruction">Reference Instructions</option>
            </select>

            <label className="flex-1 cursor-pointer rounded-xl border border-dashed border-violet-400/40 bg-violet-950/20 hover:bg-violet-950/35 px-4 py-3 text-center text-xs text-violet-200 transition">
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
              {uploading ? 'Extracting & indexing chunks…' : 'Choose PDF, TXT, MD, CSV, or JSON'}
            </label>
          </div>
          {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
        </div>

        {/* Manual Note / Reference Material */}
        <form onSubmit={handleCreateNote} className="glass-panel rounded-3xl p-6 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-violet-400" /> Add Written Reference Material
          </h2>
          <input
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Title (e.g., Q3 Distribution Playbook)"
            className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3.5 py-2 text-xs text-white"
          />
          <textarea
            rows={3}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Paste notes, key frameworks, or principles you want your mentor to reference aloud…"
            className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 p-3 text-xs text-white"
          />
          <button
            type="submit"
            className="rounded-full bg-violet-600 hover:bg-violet-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Index Reference Note
          </button>
        </form>
      </div>

      {/* Semantic Retrieval Test */}
      <div className="glass-panel rounded-3xl p-6 space-y-4">
        <form onSubmit={handleSearch} className="flex gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Test RAG retrieval (e.g., What should our next move be according to the strategy doc?)"
              className="w-full rounded-full bg-slate-900/80 border border-slate-700/60 pl-10 pr-4 py-2 text-xs text-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-full bg-sky-500/20 border border-sky-400/40 px-5 py-2 text-xs font-medium text-sky-200 hover:text-white cursor-pointer"
          >
            {searching ? 'Searching…' : 'Test Retrieval'}
          </button>
        </form>

        {searchHits.length > 0 && (
          <div className="space-y-2.5">
            {searchHits.map((hit) => (
              <div
                key={hit.chunk_id}
                className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between text-violet-300 font-medium">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {hit.title} ({hit.doc_type})
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    score {hit.score.toFixed(3)}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">{hit.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Indexed Library */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {docs.map((doc) => (
          <div key={doc.id} className="glass-panel rounded-2xl p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2.5 py-0.5 text-[11px] text-sky-300 uppercase">
                  {doc.doc_type}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteKnowledge(doc.id);
                    await loadDocs();
                  }}
                  className="text-slate-400 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <h3 className="text-sm font-semibold text-white mt-2">{doc.title}</h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-3">{doc.preview}</p>
            </div>
            <div className="text-[11px] font-mono text-slate-500 flex justify-between pt-2 border-t border-slate-800/80">
              <span>{doc.chunk_count} vector chunks</span>
              <span>{Math.round(doc.char_count / 1000)}k chars</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
