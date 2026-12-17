import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  ExternalLink,
  Gamepad2,
  Globe,
  LayoutGrid,
  LogOut,
  Monitor,
  Move,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi } from '../services/devusApi';
import type { DevusModule, ModuleCategory } from '../shared/types';
import { playDevusUiSound } from '../utils/uiSounds';
import { MinecraftCharacter3D } from './MinecraftCharacter3D';
import { MinecraftHeadAvatar } from './MinecraftHeadAvatar';

type ClientScreen =
  | 'main-menu'
  | 'singleplayer'
  | 'multiplayer'
  | 'modules'
  | 'hud-editor'
  | 'accounts'
  | 'settings'
  | 'ingame';

const CATEGORIES: ModuleCategory[] = [
  'CAMERA',
  'HUD',
  'VISUAL',
  'MOVEMENT',
  'PVP',
  'WORLD',
  'SOCIAL',
  'PERFORMANCE',
];

export const DevusClientView: React.FC = () => {
  const {
    lang,
    t,
    deviceId,
    accountsPublic,
    activeAccount,
    cosmeticSync,
    activeProfile,
    cosmetics,
    modules,
    updateModules,
    clientSettings,
    updateClientSettings,
    worlds,
    createWorld,
    deleteWorld,
    servers,
    addServer,
    deleteServer,
    setActiveApp,
    activeServerName,
    setActiveServerName,
    msOAuthConfigured,
    msOAuthRedirectUri,
    hydrateMicrosoftOAuthSession,
    loginWithMicrosoft,
    logoutMicrosoft,
    simulateNewDeviceSync,
  } = useDevusEcosystem();

  const [screen, setScreen] = useState<ClientScreen>('main-menu');
  const [selectedCat, setSelectedCat] = useState<'ALL' | ModuleCategory>('ALL');
  const [modQuery, setModQuery] = useState('');
  const [expandedModId, setExpandedModId] = useState<string | null>(null);
  const [capturingKeyFor, setCapturingKeyFor] = useState<string | null>(null);

  // In-Game Account Switcher (IAS) state
  const [iasOfflineNick, setIasOfflineNick] = useState('');
  const [iasStage, setIasStage] = useState<string | null>(null);
  const [iasMessage, setIasMessage] = useState<string | null>(null);
  const [iasError, setIasError] = useState<string | null>(null);
  const [iasSetupNotice, setIasSetupNotice] = useState<string | null>(null);
  const [iasBusy, setIasBusy] = useState(false);
  const oauthPopupRef = useRef<Window | null>(null);
  const oauthPollRef = useRef<number | null>(null);

  const stopOAuthPolling = () => {
    if (oauthPollRef.current !== null) {
      window.clearInterval(oauthPollRef.current);
      oauthPollRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!oauthPopupRef.current || event.source !== oauthPopupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setIasStage(
          lang === 'pl'
            ? 'IAS: Pobieranie profilu Minecraft Java i synchronizacja kosmetyków UUID...'
            : 'IAS: Fetching Minecraft Java profile & syncing UUID cosmetics...'
        );
        const ok = await hydrateMicrosoftOAuthSession();
        setIasStage(null);
        if (ok) {
          setIasError(null);
          setIasMessage(
            lang === 'pl'
              ? 'Przełączono konto przez Microsoft OAuth w In-Game Account Switcher.'
              : 'Switched account via Microsoft OAuth in In-Game Account Switcher.'
          );
        } else {
          setIasError(
            lang === 'pl'
              ? 'Nie udało się odczytać sesji Microsoft OAuth.'
              : 'Could not hydrate Microsoft OAuth session cookie.'
          );
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setIasStage(null);
        setIasError(event.data?.error || 'Microsoft authentication failed');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopOAuthPolling();
    };
  }, [hydrateMicrosoftOAuthSession, lang]);

  const handleIasMicrosoftOAuth = async () => {
    setIasError(null);
    setIasMessage(null);
    setIasSetupNotice(null);
    setIasStage(
      lang === 'pl'
        ? 'IAS: Przygotowywanie logowania Microsoft OAuth 2.0...'
        : 'IAS: Preparing Microsoft OAuth 2.0 authorization...'
    );
    try {
      const data = await devusApi.getMicrosoftOAuthUrl(deviceId);
      if (!data.configured || !data.url) {
        setIasStage(null);
        setIasSetupNotice(
          lang === 'pl'
            ? `Aby używać oficjalnego logowania Microsoft w modzie IAS, ustaw MICROSOFT_CLIENT_ID i MICROSOFT_CLIENT_SECRET w Secrets oraz dodaj Redirect URI: ${data.redirectUri}`
            : `To enable live Microsoft OAuth inside IAS, set MICROSOFT_CLIENT_ID & MICROSOFT_CLIENT_SECRET in Secrets with Redirect URI: ${data.redirectUri}`
        );
        return;
      }

      const popup = window.open(data.url, 'devus_ias_microsoft_oauth', 'width=560,height=720');
      if (!popup) {
        setIasStage(null);
        setIasError(
          lang === 'pl'
            ? 'Przeglądarka zablokowała okno logowania Microsoft. Zezwól na popups.'
            : 'Browser blocked Microsoft login popup. Please allow popups.'
        );
        return;
      }

      oauthPopupRef.current = popup;
      setIasStage(
        lang === 'pl'
          ? 'IAS: Oczekiwanie na logowanie Microsoft -> Xbox Live -> XSTS -> Minecraft...'
          : 'IAS: Waiting for Microsoft -> Xbox Live -> XSTS -> Minecraft login...'
      );

      stopOAuthPolling();
      oauthPollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setIasStage(null);
        await hydrateMicrosoftOAuthSession();
      }, 500);
    } catch (err) {
      setIasStage(null);
      setIasError(err instanceof Error ? err.message : 'OAuth error');
    }
  };

  const handleIasSwitchAccount = async (opts: { accountId?: string; minecraftNick?: string }) => {
    setIasError(null);
    setIasMessage(null);
    setIasSetupNotice(null);
    setIasBusy(true);
    try {
      setIasStage(
        lang === 'pl'
          ? 'IAS: Przełączanie sesji w grze i pobieranie kosmetyków UUID...'
          : 'IAS: Switching in-game session & syncing UUID cosmetics...'
      );
      await loginWithMicrosoft(opts);
      setIasStage(null);
      setIasMessage(
        lang === 'pl'
          ? 'Konto w grze zostało przełączone przez In-Game Account Switcher.'
          : 'In-game account switched via In-Game Account Switcher.'
      );
    } catch (err) {
      setIasStage(null);
      setIasError(err instanceof Error ? err.message : 'Account switch failed');
    } finally {
      setIasBusy(false);
    }
  };

  // World & Server forms
  const [newWorldName, setNewWorldName] = useState('');
  const [newWorldMode, setNewWorldMode] = useState<'Survival' | 'Creative' | 'Hardcore'>('Survival');
  const [newServerName, setNewServerName] = useState('');
  const [newServerAddr, setNewServerAddr] = useState('');

  // Simulated Live In-Game Telemetry for HUD preview
  const [simCps, setSimCps] = useState(9);
  const [simCombo, setSimCombo] = useState(3);
  const [simKeys, setSimKeys] = useState<Record<string, boolean>>({});
  const [draggingHudId, setDraggingHudId] = useState<string | null>(null);
  const hudCanvasRef = useRef<HTMLDivElement | null>(null);

  const equippedObjects = useMemo(() => {
    const eq = activeAccount?.equippedCosmetics || {};
    const find = (id?: string) => cosmetics.find((c) => c.id === id) || null;
    return {
      capes: clientSettings?.showCapes === false ? null : find(eq.capes),
      hats: clientSettings?.showHats === false ? null : find(eq.hats),
      wings: clientSettings?.showCosmetics === false ? null : find(eq.wings),
      auras: clientSettings?.showAuras === false ? null : find(eq.auras),
      particles: clientSettings?.showParticles === false ? null : find(eq.particles),
    };
  }, [activeAccount?.equippedCosmetics, cosmetics, clientSettings]);

  // Keybind capture listener + live WASD simulation in-game
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (capturingKeyFor) {
        e.preventDefault();
        const keyLabel = e.key === 'Escape' ? 'NONE' : e.key.toUpperCase();
        const next = modules.map((m) => (m.id === capturingKeyFor ? { ...m, keybind: keyLabel } : m));
        updateModules(next);
        setCapturingKeyFor(null);
        return;
      }
      if (screen === 'ingame') {
        const k = e.key.toUpperCase();
        setSimKeys((prev) => ({ ...prev, [k]: true }));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (screen === 'ingame') {
        const k = e.key.toUpperCase();
        setSimKeys((prev) => ({ ...prev, [k]: false }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [capturingKeyFor, modules, screen, updateModules]);

  const filteredModules = useMemo(() => {
    return modules.filter((m) => {
      const catOk = selectedCat === 'ALL' || m.category === selectedCat;
      const q = modQuery.trim().toLowerCase();
      const qOk =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.descriptionPl.toLowerCase().includes(q) ||
        m.descriptionEn.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [modules, selectedCat, modQuery]);

  const hudModules = useMemo(() => modules.filter((m) => m.hasHud && m.enabled), [modules]);

  const toggleModule = (mod: DevusModule) => {
    playDevusUiSound('toggle', clientSettings?.interfaceSounds ?? true);
    const next = modules.map((m) => (m.id === mod.id ? { ...m, enabled: !m.enabled } : m));
    updateModules(next);
  };

  const handleHudPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHudId || !hudCanvasRef.current) return;
    const rect = hudCanvasRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(rect.width - 140, Math.round(e.clientX - rect.left - 45)));
    const y = Math.max(8, Math.min(rect.height - 40, Math.round(e.clientY - rect.top - 16)));
    const next = modules.map((m) => (m.id === draggingHudId ? { ...m, hudX: x, hudY: y } : m));
    // Update local state fast; persist on pointer up
    updateModules(next);
  };

  const renderHudPreviewValue = (mod: DevusModule) => {
    switch (mod.id) {
      case 'hud-fps':
      case 'perf-hud':
        return 'FPS 412';
      case 'hud-cps':
      case 'pvp-cps':
        return `CPS ${simCps} | 3`;
      case 'hud-ping':
        return '18 ms';
      case 'hud-coords':
      case 'hud-xyz':
        return 'XYZ 142 / 68 / -319';
      case 'hud-combo':
      case 'pvp-combo':
        return `Combo ${simCombo}x`;
      case 'pvp-reach':
        return 'Reach 2.84 b';
      case 'hud-watermark':
        return `DEVUS 1.0.0 (${activeProfile?.minecraftVersion || '1.21.4'})`;
      case 'hud-target':
        return 'Target: AmethystPvP · 18.5 HP';
      case 'hud-keystrokes':
        return `W[${simKeys['W'] ? '●' : ' '}] A[${simKeys['A'] ? '●' : ' '}] S[${simKeys['S'] ? '●' : ' '}] D[${simKeys['D'] ? '●' : ' '}]`;
      default:
        return mod.name;
    }
  };

  const discordStatusLine = useMemo(() => {
    if (!clientSettings?.discordRpcEnabled) return 'Discord Rich Presence: Disabled';
    const nick = clientSettings.discordHideNick ? 'Hidden Player' : activeAccount?.minecraftNick || 'Guest';
    const srv = clientSettings.discordHideServer
      ? 'Hidden Server'
      : activeServerName || (screen === 'main-menu' ? 'In Main Menu' : 'Singleplayer');
    return `DEVUS CLIENT · MC ${activeProfile?.minecraftVersion || '1.21.4'} · ${srv} · ${nick}`;
  }, [clientSettings, activeAccount, activeProfile, activeServerName, screen]);

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#07070b] text-zinc-100">
      {/* Client Sub-Navigation Bar */}
      <div className="border-b border-zinc-800 bg-[#0b0b12] px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <img
            src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
            alt="Devus Client"
            className="w-6 h-6 object-contain mr-1.5 drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]"
          />
          {(
            [
              ['main-menu', t('clientMainMenu'), <Monitor className="w-3.5 h-3.5" />],
              ['singleplayer', t('clientSingleplayer'), <Globe className="w-3.5 h-3.5" />],
              ['multiplayer', t('clientMultiplayer'), <Server className="w-3.5 h-3.5" />],
              ['accounts', 'In-Game Account Switcher', <UserCheck className="w-3.5 h-3.5" />],
              ['modules', `${t('clientModules')} (${modules.filter((m) => m.enabled).length}/${modules.length})`, <Sliders className="w-3.5 h-3.5" />],
              ['hud-editor', t('clientHudEditor'), <Move className="w-3.5 h-3.5" />],
              ['ingame', lang === 'pl' ? 'Podgląd w grze' : 'In-Game Viewport', <Gamepad2 className="w-3.5 h-3.5" />],
              ['settings', t('clientSettings'), <Settings className="w-3.5 h-3.5" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              onClick={() => {
                playDevusUiSound('click', clientSettings?.interfaceSounds ?? true);
                setScreen(id);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                screen === id
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono text-zinc-400">
          <span className="truncate max-w-md">{discordStatusLine}</span>
          <button
            onClick={() => updateClientSettings({ interfaceSounds: !clientSettings?.interfaceSounds })}
            aria-label="Toggle client UI sounds"
            className="p-1.5 rounded-md border border-zinc-800 hover:border-zinc-600 text-zinc-300"
          >
            {clientSettings?.interfaceSounds ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Client Viewport */}
      <div className="flex-1 overflow-y-auto p-6">
        {/* ================= 1. CUSTOM MAIN MENU ================= */}
        {screen === 'main-menu' && (
          <div className="max-w-6xl mx-auto relative overflow-hidden rounded-2xl border border-zinc-800 bg-[#0c0a14] min-h-[580px] grid grid-cols-1 lg:grid-cols-12">
            <img
              src="/src/assets/images/devus_news_update_1797436965989.jpg"
              alt="Devus Client Main Menu Backdrop"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#07070b]/95 via-[#07070b]/80 to-[#07070b]/55" />

            {/* Left Column: Custom Devus Menu */}
            <div className="relative z-10 lg:col-span-6 p-8 lg:p-10 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <img
                    src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
                    alt="Devus Emblem"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 object-contain drop-shadow-[0_0_20px_rgba(168,85,247,0.65)]"
                  />
                  <div>
                    <h1 className="text-3xl font-extrabold tracking-tight text-white">MINECRAFT · DEVUS MOD</h1>
                    <p className="text-xs font-mono text-violet-300">
                      MC {activeProfile?.minecraftVersion || '1.21.4'} · FABRIC {activeProfile?.fabricLoaderVersion || '0.16.10'} · DEVUS-CLIENT.JAR + IAS · PLAY DIFFERENT.
                    </p>
                  </div>
                </div>

                <div className="mt-8 space-y-2.5 max-w-sm">
                  <button
                    onClick={() => setScreen('singleplayer')}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-sm transition-colors"
                  >
                    <span>Play Singleplayer</span>
                    <Globe className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setScreen('multiplayer')}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 font-semibold text-sm transition-colors"
                  >
                    <span>Multiplayer</span>
                    <Server className="w-4 h-4 text-violet-400" />
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => setActiveApp('studio')}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium"
                    >
                      <Sparkles className="w-4 h-4 text-violet-400" />
                      <span>Cosmetics</span>
                    </button>
                    <button
                      onClick={() => setScreen('modules')}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium"
                    >
                      <Sliders className="w-4 h-4 text-violet-400" />
                      <span>Modules</span>
                    </button>
                    <button
                      onClick={() => setScreen('settings')}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium"
                    >
                      <Settings className="w-4 h-4 text-zinc-400" />
                      <span>Settings</span>
                    </button>
                    <button
                      onClick={() => setScreen('accounts')}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium"
                    >
                      <UserCheck className="w-4 h-4 text-violet-400" />
                      <span>Accounts (IAS)</span>
                    </button>
                  </div>
                  <button
                    onClick={() => setActiveApp('launcher')}
                    className="w-full py-2.5 rounded-xl border border-zinc-800 hover:border-rose-500/60 text-xs font-medium text-zinc-400 hover:text-rose-300"
                  >
                    Quit to Devus Launcher
                  </button>
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs font-mono text-zinc-400">
                <span>Client v1.0.0 · Up to date</span>
                <span>{discordStatusLine}</span>
              </div>
            </div>

            {/* Right Column: Live 3D Player Skin + Equipped Microsoft Cosmetics */}
            <div className="relative z-10 lg:col-span-6 p-6 flex flex-col justify-center">
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2.5">
                  {activeAccount && (
                    <MinecraftHeadAvatar
                      nick={activeAccount.minecraftNick}
                      preset={activeAccount.skinPreset}
                      accentHex={activeAccount.skinAccentHex}
                      size={32}
                    />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-white">{activeAccount?.minecraftNick || 'Guest'}</p>
                    <p className="text-xs font-mono text-violet-300">
                      {lang === 'pl' ? 'Zsynchronizowane kosmetyki MS' : 'Synced MS Cosmetics'}
                    </p>
                  </div>
                </div>
              </div>
              <MinecraftCharacter3D
                skinPreset={activeAccount?.skinPreset || 'obsidian'}
                skinAccentHex={activeAccount?.skinAccentHex}
                equipped={equippedObjects}
                pose="idle"
                height={430}
              />
            </div>
          </div>
        )}

        {/* ================= 2. SINGLEPLAYER ================= */}
        {screen === 'singleplayer' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">Singleplayer Worlds</h2>
                <p className="text-sm text-zinc-400">
                  {lang === 'pl' ? 'Twórz, kopiuj seedy i uruchamiaj światy lokalne.' : 'Create, manage, and launch local worlds.'}
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newWorldName.trim()) return;
                  createWorld({
                    name: newWorldName.trim(),
                    gameMode: newWorldMode,
                    mcVersion: activeProfile?.minecraftVersion || '1.21.4',
                  });
                  setNewWorldName('');
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={newWorldName}
                  onChange={(e) => setNewWorldName(e.target.value)}
                  placeholder={lang === 'pl' ? 'Nazwa nowego świata...' : 'New world name...'}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                />
                <select
                  value={newWorldMode}
                  onChange={(e) => setNewWorldMode(e.target.value as typeof newWorldMode)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                >
                  <option value="Survival">Survival</option>
                  <option value="Creative">Creative</option>
                  <option value="Hardcore">Hardcore</option>
                </select>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'pl' ? 'Utwórz' : 'Create'}</span>
                </button>
              </form>
            </div>

            <div className="space-y-3">
              {worlds.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="font-semibold text-base">{w.name}</h3>
                    <p className="text-xs font-mono text-zinc-400">
                      {w.gameMode} · MC {w.mcVersion} · Seed {w.seed} · {w.sizeMb} MB · {w.lastPlayed}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setActiveServerName(w.name);
                        setScreen('ingame');
                      }}
                      className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                    >
                      {lang === 'pl' ? 'Graj w świecie' : 'Play World'}
                    </button>
                    <button
                      onClick={() => deleteWorld(w.id)}
                      className="p-2 rounded-lg border border-zinc-800 hover:border-rose-500 text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= 3. MULTIPLAYER ================= */}
        {screen === 'multiplayer' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">Multiplayer Servers</h2>
                <p className="text-sm text-zinc-400">
                  {lang === 'pl'
                    ? 'Kosmetyki Devus synchronizują się automatycznie z innymi graczami przez Devus API.'
                    : 'Devus cosmetics automatically sync with other Devus Client players via Devus API.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScreen('accounts')}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-violet-500/40 bg-violet-950/30 hover:bg-violet-900/40 text-xs font-semibold text-violet-200"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>IAS: {activeAccount?.minecraftNick || (lang === 'pl' ? 'Zmień konto' : 'Switch Account')}</span>
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newServerName.trim() || !newServerAddr.trim()) return;
                    addServer({ name: newServerName.trim(), address: newServerAddr.trim(), favorite: true });
                    setNewServerName('');
                    setNewServerAddr('');
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    value={newServerName}
                    onChange={(e) => setNewServerName(e.target.value)}
                    placeholder="Server Name"
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                  />
                  <input
                    value={newServerAddr}
                    onChange={(e) => setNewServerAddr(e.target.value)}
                    placeholder="play.example.net"
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white font-mono"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
                  >
                    + Server
                  </button>
                </form>
              </div>
            </div>

            <div className="space-y-3">
              {servers.map((srv) => (
                <div
                  key={srv.id}
                  className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="font-semibold text-base">
                      {srv.name}{' '}
                      <span className="text-xs font-mono text-zinc-500">({srv.address})</span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">{srv.motd}</p>
                    <p className="text-xs font-mono text-emerald-400 mt-1">
                      {srv.playersOnline}/{srv.playersMax} players · {srv.pingMs} ms
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setActiveServerName(srv.address);
                        setScreen('ingame');
                      }}
                      className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                    >
                      {lang === 'pl' ? 'Połącz' : 'Connect'}
                    </button>
                    <button
                      onClick={() => deleteServer(srv.id)}
                      className="p-2 rounded-lg border border-zinc-800 hover:border-rose-500 text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= 4. MODULE EDITOR (ALL 8 CATEGORIES, 80+ MODULES) ================= */}
        {screen === 'modules' && (
          <div className="max-w-7xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">{t('clientModules')}</h2>
                <p className="text-sm text-zinc-400">
                  {lang === 'pl'
                    ? 'Pełna konfiguracja modułów: przypisanie klawiszy, kolory HUD i ustawienia.'
                    : 'Full module control: keybind capture, custom settings, and HUD tuning.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={modQuery}
                  onChange={(e) => setModQuery(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm text-white w-56"
                />
                <button
                  onClick={() => {
                    const reset = modules.map((m) => ({ ...m, keybind: 'NONE' }));
                    updateModules(reset);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('resetDefaults')}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800 w-fit">
              <button
                onClick={() => setSelectedCat('ALL')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  selectedCat === 'ALL' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                ALL ({modules.length})
              </button>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                    selectedCat === cat ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredModules.map((mod) => {
                const isExpanded = expandedModId === mod.id;
                return (
                  <div
                    key={mod.id}
                    className={`rounded-xl border p-4 bg-[#0e0e16] flex flex-col justify-between gap-3 ${
                      mod.enabled ? 'border-violet-500/60' : 'border-zinc-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-zinc-500">{mod.category}</span>
                        <button
                          onClick={() => setCapturingKeyFor(mod.id)}
                          className={`px-2 py-0.5 rounded border text-xs font-mono ${
                            capturingKeyFor === mod.id
                              ? 'border-violet-400 bg-violet-600/20 text-violet-200'
                              : 'border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {capturingKeyFor === mod.id ? 'Press key...' : `Key: ${mod.keybind}`}
                        </button>
                      </div>
                      <h3 className="mt-1.5 font-semibold text-base">{mod.name}</h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        {lang === 'pl' ? mod.descriptionPl : mod.descriptionEn}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80">
                      <button
                        onClick={() => setExpandedModId(isExpanded ? null : mod.id)}
                        className="text-xs text-zinc-400 hover:text-violet-300"
                      >
                        {isExpanded ? 'Hide settings' : 'Configure'}
                      </button>
                      <button
                        onClick={() => toggleModule(mod)}
                        className={`px-3.5 py-1 rounded-lg text-xs font-semibold ${
                          mod.enabled
                            ? 'bg-violet-600 text-white'
                            : 'bg-zinc-900 border border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {mod.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="pt-2 border-t border-zinc-800 space-y-2 text-xs">
                        {mod.hasHud && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400">HUD Color</span>
                            <input
                              type="color"
                              value={mod.hudColor}
                              onChange={(e) => {
                                const next = modules.map((m) =>
                                  m.id === mod.id ? { ...m, hudColor: e.target.value } : m
                                );
                                updateModules(next);
                              }}
                              className="h-6 w-10 rounded bg-transparent border-0 cursor-pointer"
                            />
                          </div>
                        )}
                        {mod.settings.map((s) => (
                          <div key={s.key} className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400">{lang === 'pl' ? s.labelPl : s.labelEn}</span>
                            {s.type === 'boolean' ? (
                              <input
                                type="checkbox"
                                checked={Boolean(s.value)}
                                onChange={(e) => {
                                  const next = modules.map((m) =>
                                    m.id === mod.id
                                      ? {
                                          ...m,
                                          settings: m.settings.map((st) =>
                                            st.key === s.key ? { ...st, value: e.target.checked } : st
                                          ),
                                        }
                                      : m
                                  );
                                  updateModules(next);
                                }}
                                className="accent-violet-600"
                              />
                            ) : s.type === 'number' ? (
                              <input
                                type="number"
                                min={s.min}
                                max={s.max}
                                step={s.step}
                                value={Number(s.value)}
                                onChange={(e) => {
                                  const next = modules.map((m) =>
                                    m.id === mod.id
                                      ? {
                                          ...m,
                                          settings: m.settings.map((st) =>
                                            st.key === s.key ? { ...st, value: Number(e.target.value) } : st
                                          ),
                                        }
                                      : m
                                  );
                                  updateModules(next);
                                }}
                                className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-right font-mono"
                              />
                            ) : s.type === 'select' ? (
                              <select
                                value={String(s.value)}
                                onChange={(e) => {
                                  const next = modules.map((m) =>
                                    m.id === mod.id
                                      ? {
                                          ...m,
                                          settings: m.settings.map((st) =>
                                            st.key === s.key ? { ...st, value: e.target.value } : st
                                          ),
                                        }
                                      : m
                                  );
                                  updateModules(next);
                                }}
                                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1"
                              >
                                {s.options?.map((o) => (
                                  <option key={o} value={o}>
                                    {o}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="color"
                                value={String(s.value)}
                                onChange={(e) => {
                                  const next = modules.map((m) =>
                                    m.id === mod.id
                                      ? {
                                          ...m,
                                          settings: m.settings.map((st) =>
                                            st.key === s.key ? { ...st, value: e.target.value } : st
                                          ),
                                        }
                                      : m
                                  );
                                  updateModules(next);
                                }}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= 5 & 6. DRAGGABLE HUD EDITOR & IN-GAME VIEWPORT ================= */}
        {(screen === 'hud-editor' || screen === 'ingame') && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">
                  {screen === 'hud-editor'
                    ? lang === 'pl'
                      ? 'Edytor pozycji HUD (przeciągnij elementy)'
                      : 'HUD Position Editor (Drag widgets)'
                    : lang === 'pl'
                    ? `Symulacja gry · ${activeServerName || 'Singleplayer'}`
                    : `In-Game Viewport · ${activeServerName || 'Singleplayer'}`}
                </h2>
                <p className="text-xs text-zinc-400">
                  {screen === 'ingame'
                    ? lang === 'pl'
                      ? 'Klikaj w podgląd (test CPS / Combo) lub używaj klawiszy WASD dla Keystrokes.'
                      : 'Click viewport to test live CPS/Combo or press WASD for live Keystrokes.'
                    : lang === 'pl'
                    ? 'Przeciągnij dowolny element HUD i zapisz układ bezpośrednio w Devus API.'
                    : 'Drag any active HUD module to reposition and persist layout.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setScreen(screen === 'hud-editor' ? 'ingame' : 'hud-editor')}
                  className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  {screen === 'hud-editor' ? 'Switch to Live Play' : 'Edit HUD Positions'}
                </button>
              </div>
            </div>

            <div
              ref={hudCanvasRef}
              onPointerMove={handleHudPointerMove}
              onPointerUp={() => setDraggingHudId(null)}
              onClick={() => {
                if (screen === 'ingame') {
                  setSimCps((c) => (c >= 16 ? 7 : c + 1));
                  setSimCombo((k) => (k >= 12 ? 1 : k + 1));
                }
              }}
              className="relative w-full h-[520px] rounded-2xl border border-zinc-800 bg-[#0b0a12] overflow-hidden select-none"
            >
              <img
                src="/src/assets/images/devus_launcher_hero_1797436964060.jpg"
                alt="In-game world preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-65 pointer-events-none"
              />
              {/* Center Custom Crosshair */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <Crosshair className="w-6 h-6 text-violet-300/90" />
              </div>

              {/* Active HUD Widgets */}
              {hudModules.map((mod) => (
                <div
                  key={mod.id}
                  onPointerDown={(e) => {
                    if (screen !== 'hud-editor') return;
                    e.stopPropagation();
                    setDraggingHudId(mod.id);
                  }}
                  style={{
                    left: `${mod.hudX}px`,
                    top: `${mod.hudY}px`,
                    borderColor: mod.hudColor,
                    opacity: mod.hudOpacity,
                    transform: `scale(${mod.hudScale})`,
                  }}
                  className={`absolute px-3 py-1.5 rounded-lg bg-black/75 border text-xs font-mono text-white shadow-sm ${
                    screen === 'hud-editor' ? 'cursor-move hover:ring-2 hover:ring-violet-400' : 'pointer-events-none'
                  }`}
                >
                  {renderHudPreviewValue(mod)}
                </div>
              ))}

              {/* Bottom Minecraft Hotbar */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-lg border border-zinc-700 bg-black/80 p-1.5 pointer-events-none">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`w-9 h-9 rounded border flex items-center justify-center text-xs font-mono ${
                      idx === 0
                        ? 'border-violet-400 bg-violet-600/30 text-white'
                        : 'border-zinc-700 bg-zinc-900/70 text-zinc-500'
                    }`}
                  >
                    {idx + 1}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= 6B. IN-GAME ACCOUNT SWITCHER (IAS MOD) ================= */}
        {screen === 'accounts' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">In-Game Account Switcher (IAS)</h2>
                <p className="text-sm text-zinc-400">
                  {lang === 'pl'
                    ? 'Wbudowany mod Fabric do zmiany konta Microsoft lub Offline bezpośrednio w Minecraft bez restartu gry.'
                    : 'Built-in Fabric mod for switching Microsoft or Offline accounts directly inside Minecraft without restarting.'}
                </p>
              </div>
              <span className="text-xs font-mono text-violet-300">
                in-game-account-switcher v9.0.2+1.21.4
              </span>
            </div>

            {iasStage && (
              <div className="rounded-xl border border-violet-500/40 bg-violet-950/30 p-4 text-sm font-mono text-violet-200">
                {iasStage}
              </div>
            )}
            {iasMessage && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-sm text-emerald-200">
                {iasMessage}
              </div>
            )}
            {iasError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
                {iasError}
              </div>
            )}

            {/* Active In-Game Session Card */}
            {activeAccount ? (
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  <MinecraftHeadAvatar
                    nick={activeAccount.minecraftNick}
                    preset={activeAccount.skinPreset}
                    accentHex={activeAccount.skinAccentHex}
                    size={56}
                  />
                  <div>
                    <p className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Active In-Game Session · {activeAccount.role}</span>
                    </p>
                    <h3 className="mt-0.5 text-xl font-bold text-white">{activeAccount.minecraftNick}</h3>
                    <p className="text-xs font-mono text-zinc-400">
                      UUID: {activeAccount.minecraftUuid} · {cosmeticSync?.ownedCosmeticIds.length ?? activeAccount.ownedCosmeticIds.length} cos. · Rev #{cosmeticSync?.syncRevision ?? 1}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      setIasBusy(true);
                      await simulateNewDeviceSync();
                      setIasBusy(false);
                      setIasMessage(
                        lang === 'pl'
                          ? 'Odświeżono sesję IAS i zsynchronizowano kosmetyki z Devus API.'
                          : 'Refreshed IAS session and re-synced UUID cosmetics from Devus API.'
                      );
                    }}
                    disabled={iasBusy}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-semibold text-zinc-200"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${iasBusy ? 'animate-spin' : ''}`} />
                    <span>{lang === 'pl' ? 'Odśwież token & kosmetyki' : 'Refresh Token & Cosmetics'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => logoutMicrosoft()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-rose-500 text-xs font-semibold text-zinc-300 hover:text-rose-300"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('logout')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 text-sm text-zinc-400">
                {lang === 'pl'
                  ? 'Brak zalogowanego konta w grze. Zaloguj się przez Microsoft OAuth lub dodaj konto Offline poniżej.'
                  : 'No active in-game account. Sign in with Microsoft OAuth or add an Offline account below.'}
              </div>
            )}

            {/* Add Microsoft or Offline Account via IAS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="rounded-xl border border-violet-500/40 bg-[#0e0e16] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-white">
                    {lang === 'pl' ? 'Dodaj / Zaloguj konto Microsoft (IAS)' : 'Add Microsoft Account (IAS)'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {lang === 'pl'
                      ? 'Oficjalne logowanie Microsoft OAuth 2.0 -> Xbox Live -> XSTS -> Minecraft Java bezpośrednio w menu gry.'
                      : 'Official Microsoft OAuth 2.0 -> Xbox Live -> XSTS -> Minecraft Java directly inside the game menu.'}
                  </p>
                  <p className="text-xs font-mono text-zinc-500">
                    Status:{' '}
                    <span className={msOAuthConfigured ? 'text-emerald-400' : 'text-zinc-300'}>
                      {msOAuthConfigured ? 'Azure OAuth Live Ready' : 'Requires MICROSOFT_CLIENT_ID in Secrets'}
                    </span>
                  </p>
                  {iasSetupNotice && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 space-y-1">
                      <p>{iasSetupNotice}</p>
                      <p className="font-mono text-amber-300 break-all">Redirect URI: {msOAuthRedirectUri}</p>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleIasMicrosoftOAuth}
                  className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{lang === 'pl' ? 'Zaloguj przez Microsoft (IAS)' : 'Sign in with Microsoft (IAS)'}</span>
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = iasOfflineNick.trim();
                  if (!clean) return;
                  handleIasSwitchAccount({ minecraftNick: clean });
                  setIasOfflineNick('');
                }}
                className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-white">
                    {lang === 'pl' ? 'Konto Offline / Własny Nick (IAS)' : 'Offline / Cracked Account (IAS)'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {lang === 'pl'
                      ? 'Szybkie przełączenie na dowolny nick Minecraft w trybie Offline/LAN — automatycznie tworzy profil i wiąże kosmetyki z UUID.'
                      : 'Quickly switch to any Minecraft username for Offline/LAN — binds cosmetics to its UUID automatically.'}
                  </p>
                  <input
                    value={iasOfflineNick}
                    onChange={(e) => setIasOfflineNick(e.target.value)}
                    placeholder={lang === 'pl' ? 'Wpisz nick Minecraft (3-16 znaków)...' : 'Enter Minecraft nick (3-16 chars)...'}
                    maxLength={16}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={iasBusy || !iasOfflineNick.trim()}
                  className="w-full py-2.5 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 disabled:opacity-50 text-zinc-100 text-sm font-semibold transition-colors"
                >
                  {lang === 'pl' ? 'Przełącz na ten nick (IAS)' : 'Switch to Nick (IAS)'}
                </button>
              </form>
            </div>

            {/* Saved In-Game Accounts List */}
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-white">
                {lang === 'pl' ? 'Zapisane konta w In-Game Account Switcher' : 'Saved In-Game Accounts'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {accountsPublic.map((acc) => {
                  const isCurrent = activeAccount?.id === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={iasBusy}
                      onClick={() => handleIasSwitchAccount({ accountId: acc.id })}
                      className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-colors ${
                        isCurrent
                          ? 'border-violet-500 bg-violet-950/25'
                          : 'border-zinc-800 bg-[#0e0e16] hover:border-zinc-600'
                      }`}
                    >
                      <MinecraftHeadAvatar
                        nick={acc.minecraftNick}
                        preset={acc.skinPreset}
                        accentHex={acc.skinAccentHex}
                        size={42}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-white truncate">{acc.minecraftNick}</p>
                        <p className="text-xs font-mono text-zinc-400 truncate">
                          {acc.role} · {isCurrent ? (lang === 'pl' ? 'Aktywne w grze' : 'Active') : 'Click to switch'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================= 7. CLIENT SETTINGS ================= */}
        {screen === 'settings' && clientSettings && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h2 className="text-2xl font-bold">{t('clientSettings')}</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-violet-400" />
                  <span>Interface & HUD</span>
                </h3>
                <div className="space-y-3 text-sm">
                  <label className="flex items-center justify-between">
                    <span>GUI Scale</span>
                    <select
                      value={clientSettings.guiScale}
                      onChange={(e) => updateClientSettings({ guiScale: Number(e.target.value) })}
                      className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono"
                    >
                      <option value={1}>1x Small</option>
                      <option value={2}>2x Normal</option>
                      <option value={3}>3x Large</option>
                      <option value={4}>4x Auto</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between">
                    <span>UI Animations</span>
                    <input
                      type="checkbox"
                      checked={clientSettings.uiAnimation}
                      onChange={(e) => updateClientSettings({ uiAnimation: e.target.checked })}
                      className="accent-violet-600"
                    />
                  </label>
                  <label className="flex items-center justify-between">
                    <span>GUI Background Blur</span>
                    <input
                      type="checkbox"
                      checked={clientSettings.blurEnabled}
                      onChange={(e) => updateClientSettings({ blurEnabled: e.target.checked })}
                      className="accent-violet-600"
                    />
                  </label>
                  <label className="flex items-center justify-between">
                    <span>Interface Sounds</span>
                    <input
                      type="checkbox"
                      checked={clientSettings.interfaceSounds}
                      onChange={(e) => updateClientSettings({ interfaceSounds: e.target.checked })}
                      className="accent-violet-600"
                    />
                  </label>
                </div>
              </section>

              <section className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-violet-400" />
                  <span>Cosmetics & Discord RPC</span>
                </h3>
                <div className="space-y-3 text-sm">
                  {(
                    [
                      ['showCosmetics', 'Show Cosmetics'],
                      ['showCapes', 'Show Capes'],
                      ['showHats', 'Show Hats'],
                      ['showAuras', 'Show Auras'],
                      ['showParticles', 'Show Particles'],
                      ['hideOtherPlayersCosmetics', "Hide Other Players' Cosmetics"],
                      ['discordRpcEnabled', 'Enable Discord Rich Presence'],
                      ['discordHideNick', 'Discord RPC: Hide Nickname'],
                      ['discordHideServer', 'Discord RPC: Hide Server IP'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(clientSettings[key])}
                        onChange={(e) => updateClientSettings({ [key]: e.target.checked })}
                        className="accent-violet-600"
                      />
                    </label>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
