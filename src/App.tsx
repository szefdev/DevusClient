import React, { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { DevusAdminView } from './components/DevusAdminView';
import { DevusClientView } from './components/DevusClientView';
import { DevusCosmeticsStudioView } from './components/DevusCosmeticsStudioView';
import { DevusLauncherView } from './components/DevusLauncherView';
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
    notifications,
    markNotificationsRead,
    activeAccount,
    standaloneLauncherMode,
  } = useDevusEcosystem();

  React.useEffect(() => {
    if (standaloneLauncherMode) {
      document.title = activeApp === 'client' ? 'Minecraft · Devus Client' : 'Devus Launcher';
    }
  }, [standaloneLauncherMode, activeApp]);

  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const canAccessStudio = Boolean(
    activeAccount && ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(activeAccount.role)
  );
  const canAccessAdmin = Boolean(
    activeAccount && ['Owner', 'Administrator', 'Developer'].includes(activeAccount.role)
  );

  React.useEffect(() => {
    if (activeApp === 'studio' && !canAccessStudio) {
      setActiveApp('launcher');
    } else if (activeApp === 'admin' && !canAccessAdmin) {
      setActiveApp('launcher');
    }
  }, [activeApp, canAccessStudio, canAccessAdmin, setActiveApp]);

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
          Initializing Devus API & Microsoft Cosmetics Sync...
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
    ...(canAccessStudio ? [{ id: 'studio' as EcosystemApp, label: t('ecosystemStudio') }] : []),
    ...(canAccessAdmin ? [{ id: 'admin' as EcosystemApp, label: t('ecosystemAdmin') }] : []),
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

        {/* Zone 2: Clean Single-Line Ecosystem Navigation Links (Admin & Studio restricted to admins) */}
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

        {/* Zone 3: 1 Primary Action (Notifications Drawer Trigger) */}
        <div className="relative shrink-0">
          <button
            onClick={() => setNotifOpen((o) => !o)}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-violet-500/50 text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5 text-violet-400" />
            <span>
              {activeApp === 'launcher' ? t('notifications') : activeAccount ? activeAccount.minecraftNick : t('notifications')}
              {unreadCount > 0 ? ` (${unreadCount})` : ''}
            </span>
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-zinc-800 bg-[#0e0e16] shadow-2xl z-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{t('notifications')}</h3>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => markNotificationsRead()}
                    className="text-xs text-violet-400 hover:text-violet-300"
                  >
                    {t('clearAll')}
                  </button>
                  <button onClick={() => setNotifOpen(false)} className="text-zinc-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-2">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-lg border p-3 text-xs ${
                      n.read ? 'border-zinc-800/70 bg-zinc-900/40' : 'border-violet-500/40 bg-violet-950/20'
                    }`}
                  >
                    <p className="font-semibold text-zinc-100">{lang === 'pl' ? n.titlePl : n.titleEn}</p>
                    <p className="mt-1 text-zinc-400">{lang === 'pl' ? n.messagePl : n.messageEn}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Active Component Viewport */}
      {activeApp === 'launcher' && <DevusLauncherView />}
      {activeApp === 'client' && <DevusClientView />}
      {activeApp === 'studio' && canAccessStudio && <DevusCosmeticsStudioView />}
      {activeApp === 'admin' && canAccessAdmin && <DevusAdminView />}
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
