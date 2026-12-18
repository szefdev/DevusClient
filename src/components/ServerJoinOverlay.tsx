import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Globe,
  Layers,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import type { ClientSettings, Language, MultiplayerServer } from '../shared/types';
import { playDevusUiSound } from '../utils/uiSounds';
import { DEVUS_NICK_BADGE_SRC, DevusNickBadge } from './DevusNickBadge';

export type ServerJoinAnimationStyle = ClientSettings['serverJoinAnimation'];

interface ServerJoinOverlayProps {
  server: MultiplayerServer | null;
  styleMode: ServerJoinAnimationStyle;
  playerNick: string;
  showBadge?: boolean;
  lang: Language;
  uiSounds?: boolean;
  isDesktopApp?: boolean;
  onConnected: (server: MultiplayerServer) => void;
  onCancel: () => void;
  onLaunchWithQuickPlay?: (server: MultiplayerServer) => void;
}

const CONNECTION_STEPS = [
  {
    pct: 22,
    pl: 'Wyszukiwanie SRV & pomiar opóźnienia...',
    en: 'Resolving SRV & measuring latency...',
  },
  {
    pct: 52,
    pl: 'Szyfrowanie sesji Microsoft & Yggdrasil...',
    en: 'Encrypting Microsoft & Yggdrasil session...',
  },
  {
    pct: 80,
    pl: 'Synchronizacja Fabric i plakietki Devus...',
    en: 'Syncing Fabric Loader & Devus Nick Badge...',
  },
  {
    pct: 100,
    pl: 'Pobieranie chunków i wchodzenie na serwer...',
    en: 'Loading world chunks & entering server...',
  },
];

export const ServerJoinOverlay: React.FC<ServerJoinOverlayProps> = ({
  server,
  styleMode,
  playerNick,
  showBadge = true,
  lang,
  uiSounds = true,
  isDesktopApp = false,
  onConnected,
  onCancel,
  onLaunchWithQuickPlay,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!server) return;
    setStepIdx(0);
    setProgressPct(8);
    setConnected(false);
    playDevusUiSound('launch', uiSounds);

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        setStepIdx(1);
        setProgressPct(44);
      }, 520)
    );
    timers.push(
      setTimeout(() => {
        setStepIdx(2);
        setProgressPct(74);
      }, 1120)
    );
    timers.push(
      setTimeout(() => {
        setStepIdx(3);
        setProgressPct(94);
      }, 1720)
    );
    timers.push(
      setTimeout(() => {
        setProgressPct(100);
        setConnected(true);
        playDevusUiSound('toggle', uiSounds);
        onConnected(server);
      }, 2280)
    );

    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [server?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!server) return null;

  const activeStep = CONNECTION_STEPS[Math.min(stepIdx, CONNECTION_STEPS.length - 1)];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'pl' ? `Łączenie z ${server.name}` : `Connecting to ${server.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 transition-opacity duration-300"
    >
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-violet-500/40 bg-[#090910] shadow-[0_0_80px_rgba(139,92,246,0.28)]">
        {/* Top Ambient Sweep for Cyber Grid / Portal Glow */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            connected
              ? 'bg-[radial-gradient(circle_at_50%_30%,rgba(16,185,129,0.22),transparent_65%)]'
              : styleMode === 'quantum-portal'
              ? 'bg-[radial-gradient(circle_at_50%_32%,rgba(56,189,248,0.2),rgba(139,92,246,0.14),transparent_70%)]'
              : 'bg-[radial-gradient(circle_at_50%_32%,rgba(168,85,247,0.24),transparent_68%)]'
          }`}
        />

        {styleMode === 'cyber-grid' && !connected && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-transparent via-violet-500/15 to-transparent animate-devus-scan" />
        )}

        {/* Header Row */}
        <div className="relative z-10 flex items-center justify-between border-b border-zinc-800/90 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-mono text-violet-300">
            <Radio className={`w-3.5 h-3.5 ${connected ? 'text-emerald-400' : 'animate-pulse text-violet-400'}`} />
            <span>
              {connected
                ? lang === 'pl'
                  ? 'POŁĄCZONO Z SERWEREM'
                  : 'SERVER CONNECTED'
                : styleMode === 'quantum-portal'
                ? 'QUANTUM PORTAL HANDSHAKE'
                : styleMode === 'cyber-grid'
                ? 'CYBER CHUNK MATRIX SYNC'
                : 'OBSIDIAN WARP TUNNEL'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={lang === 'pl' ? 'Zamknij okno łączenia' : 'Close connection overlay'}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centerpiece Kinetic Portal / Chunk Animation */}
        <div className="relative z-10 px-6 pt-7 pb-6 flex flex-col items-center text-center space-y-6">
          <div className="relative flex h-44 w-44 items-center justify-center">
            {/* Outer expanding shockwaves */}
            <div
              className={`absolute inset-2 rounded-full border ${
                connected
                  ? 'border-emerald-400/50'
                  : styleMode === 'quantum-portal'
                  ? 'border-sky-400/45 animate-devus-warp'
                  : 'border-violet-500/45 animate-devus-warp'
              }`}
            />
            <div
              style={{ animationDelay: '0.75s' }}
              className={`absolute inset-2 rounded-full border ${
                connected
                  ? 'border-emerald-500/30'
                  : styleMode === 'quantum-portal'
                  ? 'border-violet-400/40 animate-devus-warp'
                  : 'border-fuchsia-500/35 animate-devus-warp'
              }`}
            />

            {styleMode === 'obsidian-warp' && (
              <>
                <div
                  className={`absolute inset-0 rounded-full border-2 border-dashed ${
                    connected ? 'border-emerald-400/60' : 'border-violet-500/65 animate-devus-spin'
                  }`}
                />
                <div
                  className={`absolute inset-4 rounded-full border-2 border-dotted ${
                    connected ? 'border-emerald-300/60' : 'border-fuchsia-400/70 animate-devus-spin-reverse'
                  }`}
                />
                <div
                  className={`absolute inset-8 rounded-full border ${
                    connected ? 'border-emerald-400/40 bg-emerald-500/10' : 'border-violet-400/50 bg-violet-600/10'
                  }`}
                />
              </>
            )}

            {styleMode === 'quantum-portal' && (
              <>
                <div
                  className={`absolute inset-1 rounded-3xl border-2 ${
                    connected
                      ? 'border-emerald-400/70 rotate-45'
                      : 'border-sky-400/65 animate-devus-spin'
                  }`}
                />
                <div
                  className={`absolute inset-4 rounded-2xl border-2 ${
                    connected
                      ? 'border-emerald-300/50'
                      : 'border-violet-400/75 animate-devus-spin-reverse'
                  }`}
                />
                <div
                  className={`absolute inset-8 rounded-full border ${
                    connected ? 'border-emerald-400/50 bg-emerald-500/15' : 'border-sky-300/50 bg-sky-500/10'
                  }`}
                />
              </>
            )}

            {styleMode === 'cyber-grid' && (
              <div className="absolute inset-4 grid grid-cols-4 gap-1.5 p-2 rounded-2xl border border-violet-500/35 bg-zinc-950/75">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <span
                    key={idx}
                    style={{ animationDelay: `${(idx % 4) * 140 + Math.floor(idx / 4) * 90}ms` }}
                    className={`rounded-sm transition-colors ${
                      connected
                        ? 'bg-emerald-500/40 border border-emerald-400/50'
                        : 'bg-violet-500/35 border border-violet-400/40 animate-devus-chunk'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Center Emblem */}
            <div
              className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-2xl border backdrop-blur-sm transition-all duration-500 ${
                connected
                  ? 'border-emerald-400/70 bg-emerald-950/70 scale-105 shadow-[0_0_32px_rgba(16,185,129,0.5)]'
                  : 'border-violet-400/60 bg-[#100d1d]/90 shadow-[0_0_32px_rgba(168,85,247,0.55)]'
              }`}
            >
              {connected ? (
                <CheckCircle2 className="h-10 w-10 text-emerald-400" />
              ) : (
                <img
                  src={DEVUS_NICK_BADGE_SRC}
                  alt="Devus Portal Emblem"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 object-contain drop-shadow-[0_0_16px_rgba(168,85,247,0.85)]"
                />
              )}
            </div>
          </div>

          {/* Server Title & Address */}
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white tracking-tight">{server.name}</h2>
            <p className="text-xs font-mono text-zinc-400">
              {server.address} · <span className="text-emerald-400">{server.pingMs} ms</span> ·{' '}
              <span>
                {server.playersOnline.toLocaleString()} / {server.playersMax.toLocaleString()}
              </span>
            </p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto pt-1">{server.motd}</p>
          </div>

          {/* Animated Packet Bridge: Player (with Devus Badge) -> Server */}
          <div className="w-full rounded-xl border border-zinc-800 bg-zinc-950/85 px-4 py-3 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-1 rounded-md border border-violet-500/40 bg-violet-950/40 text-violet-100 font-semibold">
                <DevusNickBadge
                  nick={playerNick}
                  playingOnDevusClient={showBadge}
                  size="xs"
                />
              </span>
            </div>

            <div className="relative flex-1 h-4 overflow-hidden flex items-center">
              <div className="w-full h-0.5 bg-zinc-800 rounded-full" />
              {!connected ? (
                <>
                  <span className="absolute left-0 h-2 w-5 rounded-full bg-gradient-to-r from-transparent via-violet-400 to-fuchsia-300 animate-devus-packet" />
                  <span
                    style={{ animationDelay: '0.55s' }}
                    className="absolute left-0 h-1.5 w-4 rounded-full bg-gradient-to-r from-transparent via-sky-400 to-violet-300 animate-devus-packet"
                  />
                </>
              ) : (
                <div className="absolute inset-x-0 h-0.5 bg-emerald-500/80 rounded-full" />
              )}
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-700 bg-zinc-900 font-mono text-zinc-200 shrink-0">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span>{server.address}</span>
            </div>
          </div>

          {/* Progress Bar + Stage Indicator */}
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className={connected ? 'text-emerald-400 font-semibold' : 'text-violet-200'}>
                {connected
                  ? lang === 'pl'
                    ? 'Gotowe! Dołączono z aktywną plakietką Devus Client.'
                    : 'Ready! Connected with active Devus Client badge.'
                  : lang === 'pl'
                  ? activeStep.pl
                  : activeStep.en}
              </span>
              <span className="text-zinc-400 tabular-nums">{progressPct}%</span>
            </div>

            <div className="h-2 w-full rounded-full bg-zinc-800/90 overflow-hidden">
              <div
                style={{ width: `${progressPct}%` }}
                className={`h-full transition-all duration-500 ease-out ${
                  connected
                    ? 'bg-emerald-500'
                    : styleMode === 'quantum-portal'
                    ? 'bg-gradient-to-r from-sky-500 via-violet-500 to-fuchsia-500'
                    : 'bg-gradient-to-r from-violet-600 via-fuchsia-500 to-violet-400'
                }`}
              />
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1 text-[10px] font-mono text-zinc-500">
              {[
                { icon: Wifi, label: 'Ping SRV' },
                { icon: ShieldCheck, label: 'Session' },
                { icon: Sparkles, label: 'Devus Mod' },
                { icon: Layers, label: 'Chunks' },
              ].map((s, idx) => {
                const Icon = s.icon;
                const active = connected || stepIdx >= idx;
                return (
                  <div
                    key={s.label}
                    className={`flex items-center justify-center gap-1 rounded-md border py-1 transition-colors ${
                      connected
                        ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                        : active
                        ? 'border-violet-500/40 bg-violet-950/30 text-violet-200'
                        : 'border-zinc-800/70 bg-zinc-900/40 text-zinc-500'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{s.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="w-full flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-zinc-800/80">
            {!connected ? (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-semibold text-zinc-300"
              >
                {lang === 'pl' ? 'Anuluj połączenie' : 'Cancel Connection'}
              </button>
            ) : (
              <>
                {isDesktopApp && onLaunchWithQuickPlay && (
                  <button
                    type="button"
                    onClick={() => onLaunchWithQuickPlay(server)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {lang === 'pl'
                        ? `Uruchom Minecraft prosto na ${server.address}`
                        : `Launch Minecraft directly to ${server.address}`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{lang === 'pl' ? 'Gotowe (Połączono)' : 'Done (Connected)'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
