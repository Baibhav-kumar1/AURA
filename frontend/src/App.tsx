import React, { useEffect, useState } from 'react';
import { BookOpen, Brain, KeyRound, LogOut, Mic, Sliders, Sparkles } from 'lucide-react';
import { api, getAuthToken, setAuthToken } from './api/client';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { AuthGate } from './components/AuthGate';
import { KnowledgeCenter } from './components/KnowledgeCenter';
import { MemoryDashboard } from './components/MemoryDashboard';
import { MentorStudio } from './components/MentorStudio';
import { ProviderSettingsModal } from './components/ProviderSettingsModal';
import { SessionInsights } from './components/SessionInsights';
import { VoiceStage } from './components/VoiceStage';
import type { AuthConfig, AuthUser, Mentor, OrbState, VoiceCatalog } from './types';

type TabId = 'voice' | 'studio' | 'memory' | 'knowledge' | 'insights';

export function App() {
  const [tab, setTab] = useState<TabId>('voice');
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [activeMentor, setActiveMentor] = useState<Mentor | null>(null);
  const [catalog, setCatalog] = useState<VoiceCatalog | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [orbState, setOrbState] = useState<OrbState>('idle');

  const loadAll = async () => {
    const [mentorList, voiceCat] = await Promise.all([
      api.listMentors(),
      api.getVoiceCatalog(),
    ]);
    setMentors(mentorList);
    setCatalog(voiceCat);
    setActiveMentor((prev) => {
      if (prev) {
        return mentorList.find((m) => m.id === prev.id) || mentorList[0] || null;
      }
      return mentorList.find((m) => m.is_default) || mentorList[0] || null;
    });
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const cfg = await api.getAuthConfig();
        setAuthConfig(cfg);
        if (!cfg.auth_required) {
          const me = await api.me();
          setCurrentUser(me);
          await loadAll();
        } else if (getAuthToken()) {
          try {
            const me = await api.me();
            setCurrentUser(me);
            await loadAll();
          } catch {
            setAuthToken(null);
          }
        }
      } catch (err) {
        setBootError(err instanceof Error ? err.message : 'Unable to reach AURA backend');
      }
    };
    void bootstrap();
  }, []);

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#060913] text-slate-100 flex items-center justify-center p-6">
        <div className="glass-panel rounded-3xl max-w-md w-full p-6 text-center space-y-3">
          <h2 className="text-lg font-semibold text-white">Backend Connection Unavailable</h2>
          <p className="text-xs text-slate-400 leading-relaxed">{bootError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-violet-600 hover:bg-violet-500 px-5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authConfig) {
    return (
      <div className="min-h-screen bg-[#060913] text-slate-400 flex items-center justify-center text-xs">
        Connecting to AURA…
      </div>
    );
  }

  if (authConfig.auth_required && !currentUser) {
    return (
      <AuthGate
        onAuthenticated={async (user) => {
          setCurrentUser(user);
          await loadAll();
        }}
      />
    );
  }

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'voice', label: 'Voice', icon: <Mic className="w-4 h-4" /> },
    { id: 'studio', label: 'Train Mentor', icon: <Sliders className="w-4 h-4" /> },
    { id: 'memory', label: 'Memory', icon: <Brain className="w-4 h-4" /> },
    { id: 'knowledge', label: 'Knowledge', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'insights', label: 'Insights', icon: <Sparkles className="w-4 h-4" /> },
  ];

  const canManageProviders = !authConfig.auth_required || Boolean(currentUser?.is_admin);

  return (
    <div className="relative min-h-screen text-slate-100 flex flex-col">
      <AmbientBackdrop orbState={orbState} />
      {/* Minimal Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#040712]/90 md:bg-[#040712]/65 md:backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setTab('voice')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-violet-600 to-sky-400 flex items-center justify-center shadow-md shadow-violet-600/30">
              <span className="w-2.5 h-2.5 rounded-full bg-white/90" />
            </div>
            <div className="text-left">
              <span className="font-display font-semibold tracking-tight text-white text-sm">
                Baibhav&apos;s AURA
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-[0.2em] text-slate-400">
                Voice AI Mentor
              </span>
            </div>
          </button>

          <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-medium transition cursor-pointer shrink-0 ${
                  tab === item.id
                    ? 'bg-violet-600/25 border border-violet-400/40 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {canManageProviders && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="glass-pill rounded-full px-3 py-1.5 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title="Configure OpenAI / Gemini Server Keys"
              >
                <KeyRound className="w-3.5 h-3.5 text-violet-400" />
                <span className="hidden md:inline">Providers</span>
              </button>
            )}

            {authConfig.auth_required && currentUser && (
              <button
                type="button"
                onClick={() => {
                  setAuthToken(null);
                  setCurrentUser(null);
                  setMentors([]);
                  setActiveMentor(null);
                }}
                className="glass-pill rounded-full px-3 py-1.5 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title={`Signed in as ${currentUser.email}`}
              >
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {tab === 'voice' && (
          <VoiceStage
            mentors={mentors}
            activeMentor={activeMentor}
            onSelectMentor={setActiveMentor}
            catalog={catalog}
            onOpenSettings={() => canManageProviders && setSettingsOpen(true)}
            onSessionSaved={() => {
              // refreshed when visiting Insights
            }}
            onOrbStateChange={setOrbState}
          />
        )}
        {tab === 'studio' && (
          <MentorStudio
            mentors={mentors}
            activeMentor={activeMentor}
            catalog={catalog}
            onSelectMentor={setActiveMentor}
            onMentorsChanged={loadAll}
          />
        )}
        {tab === 'memory' && (
          <MemoryDashboard mentors={mentors} activeMentor={activeMentor} />
        )}
        {tab === 'knowledge' && (
          <KnowledgeCenter mentors={mentors} activeMentor={activeMentor} />
        )}
        {tab === 'insights' && <SessionInsights />}
      </main>

      <ProviderSettingsModal
        open={settingsOpen}
        catalog={catalog}
        onClose={() => setSettingsOpen(false)}
        onSaved={loadAll}
      />
    </div>
  );
}

export default App;
