import React from 'react';
import { DevusAdminView } from './components/DevusAdminView';
import { DevusClientView } from './components/DevusClientView';
import { DevusLauncherView } from './components/DevusLauncherView';
import { DevusNickBadge } from './components/DevusNickBadge';
import { OfflineIndicator } from './components/PWAInstallButton';
import { DevusEcosystemProvider, useDevusEcosystem } from './context/DevusEcosystemContext';
import type { EcosystemApp } from './shared/types';

function DevusShell() {
  const {
    loading,
    error,
    activeApp,
    setActiveApp,
    t,
    lang,
    activeAccount,
    standaloneLauncherMode,
  } = useDevusEcosystem();

  React.useEffect(() => {
    if (standaloneLauncherMode) {
      document.title = activeApp === 'client' ? 'Minecraft · Devus Client' : 'Devus Launcher';
    }
  }, [standaloneLauncherMode, activeApp]);

  const activeAppRef = React.useRef<EcosystemApp>(activeApp);
  React.useEffect(() => {
    activeAppRef.current = activeApp;
  }, [activeApp]);

  // Global shortcut: F2 + W opens/toggles Devus Admin without any navbar tab
  React.useEffect(() => {
    const heldKeys = new Set<string>();

    const normalizeKey = (e: KeyboardEvent): 'f2' | 'w' | null => {
      if (e.code === 'F2' || e.key === 'F2') return 'f2';
      if (e.code === 'KeyW' || e.key.toLowerCase() === 'w') return 'w';
      return null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = normalizeKey(e);
      if (!k) return;
      const wasBothHeld = heldKeys.has('f2') && heldKeys.has('w');
      heldKeys.add(k);
      if (heldKeys.has('f2') && heldKeys.has('w')) {
        e.preventDefault();
        if (!e.repeat && !wasBothHeld) {
          setActiveApp(activeAppRef.current === 'admin' ? 'launcher' : 'admin');
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = normalizeKey(e);
      if (k) {
        heldKeys.delete(k);
      }
    };

    const handleBlur = () => {
      heldKeys.clear();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [setActiveApp]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#07070b] text-zinc-100 flex flex-col items-center justify-center gap-4">
        <img
          src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
          alt="Devus Client"
          referrerPolicy="no-referrer"
          className="w-16 h-16 object-contain drop-shadow-[0_0_24px_rgba(168,85,247,0.55)]"
        />
        <p className="text-sm font-mono text-zinc-400">
          Initializing Devus Launcher & Client API...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#07070b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#0e0e16] p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-rose-300">Devus API Connection Error</h1>
          <p className="text-sm text-zinc-400">{error}</p>
        </div>
      </div>
    );
  }

  const navApps: Array<{ id: EcosystemApp; label: string }> = [
    { id: 'launcher', label: t('ecosystemLauncher') },
    { id: 'client', label: t('ecosystemClient') },
  ];

  return (
    <div className="h-screen flex flex-col bg-[#07070b] text-zinc-100 overflow-hidden">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="shrink-0 h-14 border-b border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#090910] px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#launcher"
          onClick={(e) => {
            e.preventDefault();
            setActiveApp('launcher');
          }}
          className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <img
            src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
            alt="Devus Logo"
            className="w-7 h-7 object-contain drop-shadow-[0_0_10px_rgba(168,85,247,0.5)]"
          />
          <span>DEVUS</span>
        </a>

        {/* Zone 2: Clean Single-Line Ecosystem Navigation Links */}
        <nav className="flex items-center gap-6 overflow-x-auto">
          {navApps.map((app) => {
            const active = activeApp === app.id;
            return (
              <button
                key={app.id}
                onClick={() => setActiveApp(app.id)}
                className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'text-violet-600 dark:text-violet-300 border-violet-500'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 border-transparent'
                }`}
              >
                {app.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Status Pill (Active Nick + Permanent Devus Badge) */}
        <div className="shrink-0">
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0">
            {activeAccount ? (
              <DevusNickBadge
                nick={activeAccount.minecraftNick}
                playingOnDevusClient={true}
                size="xs"
              />
            ) : (
              <span>Devus Client</span>
            )}
          </div>
        </div>
      </header>

      {/* Active Component Viewport */}
      {activeApp === 'launcher' && <DevusLauncherView />}
      {activeApp === 'client' && <DevusClientView />}
      {activeApp === 'admin' && <DevusAdminView />}
      <OfflineIndicator lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <DevusEcosystemProvider>
      <DevusShell />
    </DevusEcosystemProvider>
  );
}
