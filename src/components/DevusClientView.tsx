import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Gamepad2,
  Globe,
  LayoutGrid,
  Lock,
  MessageSquare,
  Move,
  Package,
  Palette,
  Play,
  Plus,
  Radio,
  Settings,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import type { DevusModule, ModuleCategory, MultiplayerServer } from '../shared/types';
import { playDevusUiSound } from '../utils/uiSounds';
import { DEVUS_NICK_BADGE_SRC, DevusNickBadge } from './DevusNickBadge';
import { ServerJoinOverlay, type ServerJoinAnimationStyle } from './ServerJoinOverlay';

type ModViewTab = 'overview' | 'servers' | 'modules' | 'hud-editor' | 'settings';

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
    activeAccount,
    onlineDevusPlayers,
    activeProfile,
    modules,
    updateModules,
    clientSettings,
    updateClientSettings,
    updateDevusPresence,
    servers,
    addServer,
    deleteServer,
    activeServerName,
    setActiveServerName,
    clientInGame,
    setClientInGame,
    setActiveApp,
  } = useDevusEcosystem();

  const [tab, setTab] = useState<ModViewTab>('overview');
  const [selectedCat, setSelectedCat] = useState<'ALL' | ModuleCategory>('ALL');
  const [modQuery, setModQuery] = useState('');
  const [expandedModId, setExpandedModId] = useState<string | null>(null);
  const [capturingKeyFor, setCapturingKeyFor] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [joiningServer, setJoiningServer] = useState<MultiplayerServer | null>(null);
  const [newServerName, setNewServerName] = useState('');
  const [newServerAddr, setNewServerAddr] = useState('');
  const [addingServer, setAddingServer] = useState(false);

  const joinAnimStyle: ServerJoinAnimationStyle = clientSettings?.serverJoinAnimation || 'obsidian-warp';

  const filteredModules = useMemo(() => {
    return modules.filter((m) => {
      const catOk = selectedCat === 'ALL' || m.category === selectedCat;
      const q = modQuery.trim().toLowerCase();
      const desc = lang === 'pl' ? m.descriptionPl : m.descriptionEn;
      const qOk = !q || m.name.toLowerCase().includes(q) || desc.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [modules, selectedCat, modQuery, lang]);

  const toggleModule = async (modId: string) => {
    playDevusUiSound('toggle', clientSettings?.interfaceSounds ?? true);
    const next = modules.map((m) => (m.id === modId ? { ...m, enabled: !m.enabled } : m));
    await updateModules(next);
  };

  const updateModuleSetting = async (modId: string, key: string, value: string | number | boolean) => {
    const next = modules.map((m) =>
      m.id === modId
        ? {
            ...m,
            settings: m.settings.map((s) => (s.key === key ? { ...s, value } : s)),
          }
        : m
    );
    await updateModules(next);
  };

  const bindModuleKey = async (modId: string, keyLabel: string) => {
    const next = modules.map((m) => (m.id === modId ? { ...m, keybind: keyLabel } : m));
    await updateModules(next);
    setCapturingKeyFor(null);
  };

  const resetAllModules = async () => {
    const next = modules.map((m) => ({
      ...m,
      enabled: ['hud-fps', 'hud-ping', 'hud-coords', 'perf-fps-opt', 'soc-friends'].includes(m.id),
    }));
    await updateModules(next);
    setStatusBanner(
      lang === 'pl'
        ? 'Przywrócono domyślną konfigurację modułów moda Devus Client.'
        : 'Restored default Devus Client mod configuration.'
    );
  };

  const hudModules = modules.filter((m) => m.hasHud);

  const moveHudModule = async (modId: string, dx: number, dy: number) => {
    const next = modules.map((m) =>
      m.id === modId
        ? {
            ...m,
            hudX: Math.max(2, Math.min(82, m.hudX + dx)),
            hudY: Math.max(4, Math.min(88, m.hudY + dy)),
          }
        : m
    );
    await updateModules(next);
  };

  const exportModConfigJson = () => {
    const payload = {
      modId: 'devus-client',
      version: '1.0.0',
      minecraftVersion: activeProfile?.minecraftVersion || '1.21.4',
      fabricLoaderVersion: activeProfile?.fabricLoaderVersion || '0.16.10',
      nickBadge: {
        enabled: clientSettings?.showDevusNickBadge ?? true,
        texture: 'devus-client:textures/gui/devus_badge.png',
        showInNametag: clientSettings?.showDevusNickBadge ?? true,
        showInTabList: clientSettings?.showBadgeInTabList ?? true,
        showInChat: clientSettings?.showBadgeInChat ?? true,
      },
      clientSettings,
      modules: modules.map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        enabled: m.enabled,
        keybind: m.keybind,
        hudX: m.hudX,
        hudY: m.hudY,
        settings: m.settings,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'devus-client.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderHudWidgetSample = (mod: DevusModule) => {
    switch (mod.id) {
      case 'hud-fps':
        return 'FPS Counter';
      case 'hud-cps':
      case 'pvp-cps':
        return 'CPS [LMB | RMB]';
      case 'hud-ping':
        return 'Ping (ms)';
      case 'hud-coords':
      case 'hud-xyz':
        return 'XYZ Coordinates';
      case 'hud-combo':
      case 'pvp-combo':
        return 'Combo Counter';
      case 'pvp-reach':
        return 'Reach Display';
      case 'hud-watermark':
        return 'DEVUS 1.0.0';
      case 'hud-target':
        return 'Target HUD';
      case 'hud-keystrokes':
        return 'W / A / S / D';
      default:
        return mod.name;
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#07070b] text-zinc-100">
      {/* Sub-Navigation Bar */}
      <div className="border-b border-zinc-800 bg-[#0b0b12] px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <img
            src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
            alt="Devus Mod"
            className="w-6 h-6 object-contain mr-1.5 drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]"
          />
          {(
            [
              ['overview', lang === 'pl' ? 'Mod Devus (.jar)' : 'Devus Mod (.jar)', <Package className="w-3.5 h-3.5" />],
              ['servers', lang === 'pl' ? 'Serwery Multiplayer' : 'Multiplayer Servers', <Globe className="w-3.5 h-3.5" />],
              ['modules', t('clientModules'), <Sliders className="w-3.5 h-3.5" />],
              ['hud-editor', t('clientHudEditor'), <LayoutGrid className="w-3.5 h-3.5" />],
              ['settings', t('clientSettings'), <Settings className="w-3.5 h-3.5" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/v1/mod/devus-client.jar"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>devus-client-1.0.0.jar</span>
          </a>
          <button
            onClick={() => setActiveApp('launcher')}
            className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-medium text-zinc-200 whitespace-nowrap"
          >
            {lang === 'pl' ? 'Wróć do Launchera' : 'Back to Launcher'}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        {statusBanner && (
          <div className="max-w-6xl mx-auto mb-5 rounded-lg border border-violet-500/40 bg-violet-950/40 px-4 py-2.5 text-sm text-violet-100 flex items-center justify-between">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner(null)} className="text-xs text-violet-300 hover:text-white">
              OK
            </button>
          </div>
        )}

        {/* ================= 1. DEVUS FABRIC MOD OVERVIEW & NICK BADGE PRESENCE ================= */}
        {tab === 'overview' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-2xl border border-zinc-800 bg-[#0d0c14] p-6 lg:p-7 space-y-5">
                <div className="flex items-center gap-4">
                  <img
                    src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
                    alt="Devus Client Mod"
                    className="w-14 h-14 object-contain drop-shadow-[0_0_20px_rgba(168,85,247,0.65)] shrink-0"
                  />
                  <div>
                    <p className="text-xs font-mono text-violet-400">
                      MINECRAFT JAVA EDITION · FABRIC MOD (.JAR)
                    </p>
                    <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                      Devus Client Mod v1.0.0
                    </h1>
                  </div>
                </div>

                <p className="text-sm text-zinc-300 leading-relaxed">
                  {lang === 'pl'
                    ? 'Client to prawdziwy Minecraft Java Edition na Fabric Loaderze z wgranym modem devus-client-1.0.0.jar oraz In-Game Account Switcher (IAS). Gdy ktoś gra na Devus Client, jego nick automatycznie otrzymuje plakietkę Devus w grze, na liście Tab, na czacie i w Launcherze.'
                    : 'The Client is real Minecraft Java Edition running on Fabric Loader with devus-client-1.0.0.jar and In-Game Account Switcher (IAS). Players running Devus Client automatically display the Devus badge next to their nickname in-game and across the ecosystem.'}
                </p>

                <div className="flex flex-wrap gap-3">
                  <a
                    href="/api/v1/mod/devus-client.jar"
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {lang === 'pl' ? 'Pobierz mod devus-client-1.0.0.jar' : 'Download devus-client-1.0.0.jar'}
                    </span>
                  </a>
                  <button
                    onClick={exportModConfigJson}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-sm font-medium text-zinc-100"
                  >
                    <FolderOpen className="w-4 h-4 text-violet-400" />
                    <span>
                      {lang === 'pl' ? 'Eksportuj config/devus-client.json' : 'Export config/devus-client.json'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Modpack Stack */}
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3">
                <h2 className="text-base font-bold text-white">
                  {lang === 'pl' ? 'Paczka Fabric w grze (mods/)' : 'In-Game Fabric Stack (mods/)'}
                </h2>
                <div className="space-y-2.5 text-sm">
                  {[
                    {
                      jar: 'devus-client-1.0.0.jar',
                      descPl: 'Główny mod Devus Client (konfiguracja HUD, tekstura plakietki nicku assets/devus-client/textures/gui/devus_badge.png oraz splash screen).',
                      descEn: 'Core Devus Client Fabric mod (HUD config, devus_badge.png nick texture & splashes inside Minecraft).',
                    },
                    {
                      jar: 'fabric-api (Modrinth)',
                      descPl: `Automatycznie pobierany dla Minecraft ${activeProfile?.minecraftVersion || '1.21.4'} przy uruchomieniu z launchera.`,
                      descEn: `Automatically downloaded from Modrinth for Minecraft ${activeProfile?.minecraftVersion || '1.21.4'} on launch.`,
                    },
                    {
                      jar: 'in-game-account-switcher (Modrinth)',
                      descPl: 'Mod IAS do logowania kontem Microsoft lub nickiem offline bezpośrednio w menu głównym / multiplayer gry.',
                      descEn: 'IAS mod for switching Microsoft OAuth & offline accounts directly inside Minecraft.',
                    },
                  ].map((item) => (
                    <div
                      key={item.jar}
                      className="flex items-start gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-mono text-xs font-semibold text-violet-300">{item.jar}</p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {lang === 'pl' ? item.descPl : item.descEn}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Devus Client Nick Badge & Live In-Game Presence Preview */}
            <div className="lg:col-span-5 rounded-2xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl border border-violet-500/40 bg-violet-950/30 flex items-center justify-center p-1.5 shrink-0">
                    <img
                      src={DEVUS_NICK_BADGE_SRC}
                      alt="Devus Nick Badge"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain drop-shadow-[0_0_10px_rgba(168,85,247,0.8)]"
                    />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      {lang === 'pl' ? 'Plakietka Devus koło nicku' : 'Devus Client Nick Badge'}
                    </h2>
                    <p className="text-[11px] font-mono text-zinc-400">
                      devus-client:textures/gui/devus_badge.png
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{lang === 'pl' ? 'Zawsze założona' : 'Always Equipped'}</span>
                </span>
              </div>

              {/* In-Game Nametag, Tab List & Chat Preview */}
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3.5 space-y-1.5">
                  <p className="text-[11px] font-mono text-zinc-500 flex items-center gap-1.5">
                    <Tag className="w-3 h-3 text-violet-400" />
                    <span>{lang === 'pl' ? 'Nametag nad postacią w grze' : 'In-Game Player Nametag'}</span>
                  </p>
                  <div className="flex items-center justify-center py-3 rounded-lg bg-[#09090f] border border-zinc-800/80">
                    <span className="px-2.5 py-1 rounded bg-black/75 border border-white/10 font-mono text-sm text-white">
                      <DevusNickBadge
                        nick={activeAccount?.minecraftNick || 'PolskiSzefDev'}
                        playingOnDevusClient={true}
                        size="sm"
                      />
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3.5 space-y-2">
                  <p className="text-[11px] font-mono text-zinc-500 flex items-center gap-1.5">
                    <Users className="w-3 h-3 text-violet-400" />
                    <span>{lang === 'pl' ? 'Lista graczy (TAB) na serwerze' : 'Server Player List (TAB)'}</span>
                  </p>
                  <div className="space-y-1.5 font-mono text-xs">
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-zinc-900/90 border border-zinc-800/80">
                      <DevusNickBadge
                        nick={activeAccount?.minecraftNick || 'PolskiSzefDev'}
                        playingOnDevusClient={true}
                        size="xs"
                      />
                      <span className="text-emerald-400">14ms</span>
                    </div>
                    {onlineDevusPlayers
                      .filter((p) => p.minecraftNick !== activeAccount?.minecraftNick)
                      .slice(0, 2)
                      .map((p) => (
                        <div
                          key={p.minecraftUuid}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded bg-zinc-900/90 border border-zinc-800/80"
                        >
                          <DevusNickBadge
                            nick={p.minecraftNick}
                            playingOnDevusClient={true}
                            size="xs"
                          />
                          <span className="text-emerald-400">21ms</span>
                        </div>
                      ))}
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-zinc-900/50 border border-zinc-800/50 text-zinc-400">
                      <span>VanillaSteve</span>
                      <span>48ms</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3.5 space-y-1.5">
                  <p className="text-[11px] font-mono text-zinc-500 flex items-center gap-1.5">
                    <MessageSquare className="w-3 h-3 text-violet-400" />
                    <span>{lang === 'pl' ? 'Czat w Minecraft' : 'Minecraft Chat'}</span>
                  </p>
                  <div className="rounded-lg bg-black/70 border border-zinc-800/80 px-3 py-2 font-mono text-xs text-zinc-200 flex items-center gap-1.5">
                    <span className="text-zinc-500">&lt;</span>
                    <DevusNickBadge
                      nick={activeAccount?.minecraftNick || 'PolskiSzefDev'}
                      playingOnDevusClient={true}
                      size="xs"
                    />
                    <span className="text-zinc-500">&gt;</span>
                    <span>GG! PLAY DIFFERENT.</span>
                  </div>
                </div>
              </div>

              <div className="w-full flex items-center justify-between text-xs text-zinc-400 pt-2 border-t border-zinc-800">
                <span>
                  {lang === 'pl'
                    ? `Aktywne moduły: ${modules.filter((m) => m.enabled).length} / ${modules.length}`
                    : `Enabled modules: ${modules.filter((m) => m.enabled).length} / ${modules.length}`}
                </span>
                <button
                  onClick={() => setTab('modules')}
                  className="text-violet-400 hover:text-violet-300 font-semibold"
                >
                  {lang === 'pl' ? 'Konfiguruj moduły →' : 'Configure modules →'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 2. MULTIPLAYER SERVERS & JOIN ANIMATION ================= */}
        {tab === 'servers' && (
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
                  <Globe className="w-6 h-6 text-violet-400" />
                  <span>{lang === 'pl' ? 'Serwery Multiplayer' : 'Multiplayer Servers'}</span>
                </h2>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {lang === 'pl'
                    ? 'Kliknij Dołącz przy dowolnym serwerze, aby uruchomić animację połączenia Devus Client.'
                    : 'Click Join on any server to launch the Devus Client server connection animation.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeServerName && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-3 py-1.5 text-xs">
                    <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                    <span className="text-emerald-200 font-medium">
                      {lang === 'pl' ? `Połączono: ${activeServerName}` : `Connected: ${activeServerName}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveServerName(null);
                      }}
                      className="ml-1 rounded px-2 py-0.5 bg-zinc-800 hover:bg-rose-600 text-zinc-200 hover:text-white font-semibold transition-colors"
                    >
                      {lang === 'pl' ? 'Rozłącz' : 'Disconnect'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Join Animation Style Selector */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-violet-400 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {lang === 'pl' ? 'Styl animacji dołączania na serwer' : 'Server Join Animation Style'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {lang === 'pl'
                      ? 'Wybierz efekt przejścia wyświetlany podczas łączenia z serwerem.'
                      : 'Choose the portal/transition effect displayed when joining a server.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                {(
                  [
                    ['obsidian-warp', 'Obsidian Warp'],
                    ['quantum-portal', 'Quantum Portal'],
                    ['cyber-grid', 'Cyber Grid'],
                  ] as const
                ).map(([styleId, label]) => (
                  <button
                    key={styleId}
                    type="button"
                    onClick={() => updateClientSettings({ serverJoinAnimation: styleId })}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      joinAnimStyle === styleId
                        ? 'bg-violet-600 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Add Server Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newServerName.trim() || !newServerAddr.trim()) return;
                setAddingServer(true);
                try {
                  await addServer({ name: newServerName.trim(), address: newServerAddr.trim() });
                  setNewServerName('');
                  setNewServerAddr('');
                  setStatusBanner(
                    lang === 'pl'
                      ? 'Dodano serwer do listy Devus Client.'
                      : 'Added server to your Devus Client list.'
                  );
                } finally {
                  setAddingServer(false);
                }
              }}
              className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center gap-3"
            >
              <input
                value={newServerName}
                onChange={(e) => setNewServerName(e.target.value)}
                placeholder={lang === 'pl' ? 'Nazwa serwera (np. Mój SMP)' : 'Server name'}
                className="flex-1 min-w-[180px] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
              <input
                value={newServerAddr}
                onChange={(e) => setNewServerAddr(e.target.value)}
                placeholder={lang === 'pl' ? 'Adres IP (np. play.mojserwer.pl)' : 'Server IP address'}
                className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-mono text-white"
              />
              <button
                type="submit"
                disabled={addingServer || !newServerName.trim() || !newServerAddr.trim()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'pl' ? 'Dodaj serwer' : 'Add Server'}</span>
              </button>
            </form>

            {/* Server Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {servers.map((srv) => {
                const isConnectedHere = activeServerName === srv.name;
                return (
                  <div
                    key={srv.id}
                    className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                      isConnectedHere
                        ? 'border-emerald-500/50 bg-emerald-950/15'
                        : 'border-zinc-800 bg-[#0e0e16] hover:border-violet-500/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-white truncate">{srv.name}</h3>
                          {isConnectedHere && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-semibold">
                              ONLINE
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-violet-300">{srv.address}</p>
                        <p className="text-xs text-zinc-400 line-clamp-2">{srv.motd}</p>
                      </div>
                      <div className="text-right font-mono text-xs shrink-0 space-y-1">
                        <p className="text-emerald-400 font-semibold">{srv.pingMs} ms</p>
                        <p className="text-zinc-400">
                          {srv.playersOnline.toLocaleString()} / {srv.playersMax.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => deleteServer(srv.id)}
                        className="flex items-center gap-1 text-xs text-zinc-500 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'pl' ? 'Usuń' : 'Remove'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setJoiningServer(srv)}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{lang === 'pl' ? 'Dołącz na serwer' : 'Join Server'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= 2. MODULE CONFIGURATOR ================= */}
        {tab === 'modules' && (
          <div className="max-w-6xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  {lang === 'pl' ? 'Konfiguracja modułów moda Devus Client' : 'Devus Client Mod Modules'}
                </h2>
                <p className="text-sm text-zinc-400">
                  {lang === 'pl'
                    ? 'Zmiany zapisują się do config/devus-client.json i trafiają bezpośrednio do pobieranego pliku devus-client-1.0.0.jar.'
                    : 'Changes save directly to config/devus-client.json and are bundled into devus-client-1.0.0.jar.'}
                </p>
              </div>
              <button
                onClick={resetAllModules}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-300"
              >
                {t('resetDefaults')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setSelectedCat('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  selectedCat === 'ALL' ? 'bg-violet-600 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-400'
                }`}
              >
                ALL ({modules.length})
              </button>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    selectedCat === cat ? 'bg-violet-600 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <input
                value={modQuery}
                onChange={(e) => setModQuery(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="ml-auto w-56 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredModules.map((mod) => {
                const isExpanded = expandedModId === mod.id;
                const desc = lang === 'pl' ? mod.descriptionPl : mod.descriptionEn;
                return (
                  <div
                    key={mod.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      mod.enabled
                        ? 'border-violet-500/45 bg-[#110f1d]'
                        : 'border-zinc-800 bg-[#0e0e16]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono text-violet-400">{mod.category}</span>
                        <h3 className="text-sm font-bold text-white truncate">{mod.name}</h3>
                      </div>
                      <button
                        onClick={() => toggleModule(mod.id)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold shrink-0 ${
                          mod.enabled
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {mod.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">{desc}</p>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80 text-xs">
                      <button
                        onClick={() => setCapturingKeyFor(capturingKeyFor === mod.id ? null : mod.id)}
                        onKeyDown={(e) => {
                          if (capturingKeyFor === mod.id) {
                            e.preventDefault();
                            bindModuleKey(mod.id, e.key.toUpperCase());
                          }
                        }}
                        className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 font-mono text-zinc-300"
                      >
                        {capturingKeyFor === mod.id ? 'Press key...' : `Key: ${mod.keybind}`}
                      </button>
                      <button
                        onClick={() => setExpandedModId(isExpanded ? null : mod.id)}
                        className="text-violet-400 hover:text-violet-300 font-medium"
                      >
                        {isExpanded ? 'Hide' : 'Configure'}
                      </button>
                    </div>

                    {isExpanded && mod.settings.length > 0 && (
                      <div className="pt-2 space-y-2 border-t border-zinc-800/80 text-xs">
                        {mod.settings.map((setting) => (
                          <div key={setting.key} className="flex items-center justify-between gap-2">
                            <span className="font-mono text-zinc-400">
                              {lang === 'pl' ? setting.labelPl : setting.labelEn}
                            </span>
                            {setting.type === 'boolean' ? (
                              <button
                                onClick={() => updateModuleSetting(mod.id, setting.key, !setting.value)}
                                className={`px-2 py-0.5 rounded font-semibold ${
                                  setting.value ? 'bg-violet-600 text-white' : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {setting.value ? 'true' : 'false'}
                              </button>
                            ) : setting.type === 'number' ? (
                              <input
                                type="number"
                                min={setting.min}
                                max={setting.max}
                                step={setting.step}
                                value={Number(setting.value)}
                                onChange={(e) =>
                                  updateModuleSetting(mod.id, setting.key, Number(e.target.value))
                                }
                                className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-right font-mono"
                              />
                            ) : setting.type === 'select' && setting.options ? (
                              <select
                                value={String(setting.value)}
                                onChange={(e) =>
                                  updateModuleSetting(mod.id, setting.key, e.target.value)
                                }
                                className="w-28 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono"
                              >
                                {setting.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={String(setting.value)}
                                onChange={(e) =>
                                  updateModuleSetting(mod.id, setting.key, e.target.value)
                                }
                                className="w-28 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono"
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

        {/* ================= 3. HUD LAYOUT EDITOR ================= */}
        {tab === 'hud-editor' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8">
              <div className="relative h-[460px] rounded-2xl border border-zinc-800 bg-[#0b0b12] overflow-hidden">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(124,58,237,0.16),transparent_65%)]" />
                {hudModules
                  .filter((m) => m.enabled)
                  .map((m) => (
                    <div
                      key={m.id}
                      style={{ left: `${m.hudX}%`, top: `${m.hudY}%` }}
                      className="absolute px-3 py-1.5 rounded-lg border border-violet-500/40 bg-zinc-950/85 text-xs font-mono text-white shadow-lg"
                    >
                      {renderHudWidgetSample(m)}
                    </div>
                  ))}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3 max-h-[460px] overflow-y-auto">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Move className="w-4 h-4 text-violet-400" />
                <span>{lang === 'pl' ? 'Pozycja widgetów HUD' : 'HUD Widget Positions'}</span>
              </h3>
              {hudModules.map((m) => (
                <div key={m.id} className="rounded-lg border border-zinc-800 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{m.name}</span>
                    <button
                      onClick={() => toggleModule(m.id)}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        m.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {m.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-zinc-400 font-mono">
                    <span>
                      X: {m.hudX}% · Y: {m.hudY}%
                    </span>
                    <div className="flex items-center gap-1">
                      <button onClick={() => moveHudModule(m.id, -4, 0)} className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700">←</button>
                      <button onClick={() => moveHudModule(m.id, 4, 0)} className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700">→</button>
                      <button onClick={() => moveHudModule(m.id, 0, -4)} className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700">↑</button>
                      <button onClick={() => moveHudModule(m.id, 0, 4)} className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700">↓</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= 4. MOD SETTINGS ================= */}
        {tab === 'settings' && clientSettings && (
          <div className="max-w-3xl mx-auto rounded-2xl border border-zinc-800 bg-[#0e0e16] p-6 space-y-5">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Palette className="w-5 h-5 text-violet-400" />
              <span>{t('clientSettings')}</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-zinc-400">Menu Backdrop</span>
                <select
                  value={clientSettings.menuBackground}
                  onChange={(e) =>
                    updateClientSettings({
                      menuBackground: e.target.value as 'obsidian-citadel' | 'aurora-void' | 'minimal-dark',
                    })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
                >
                  <option value="obsidian-citadel">Obsidian Citadel</option>
                  <option value="aurora-void">Aurora Void</option>
                  <option value="minimal-dark">Minimal Dark</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs text-zinc-400">
                  {lang === 'pl' ? 'Animacja dołączania na serwer' : 'Server Join Animation'}
                </span>
                <select
                  value={joinAnimStyle}
                  onChange={(e) =>
                    updateClientSettings({
                      serverJoinAnimation: e.target.value as ServerJoinAnimationStyle,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
                >
                  <option value="obsidian-warp">Obsidian Warp</option>
                  <option value="quantum-portal">Quantum Portal</option>
                  <option value="cyber-grid">Cyber Grid</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs text-zinc-400">HUD Scale ({clientSettings.hudGlobalScale}x)</span>
                <input
                  type="range"
                  min={0.75}
                  max={1.5}
                  step={0.05}
                  value={clientSettings.hudGlobalScale}
                  onChange={(e) => updateClientSettings({ hudGlobalScale: Number(e.target.value) })}
                  className="w-full accent-violet-500 mt-2"
                />
              </label>
            </div>

            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-3.5 flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2 font-medium text-emerald-200">
                <Lock className="w-4 h-4 text-emerald-400" />
                <span>
                  {lang === 'pl'
                    ? 'Plakietka Devus koło nicku (Nametag, TAB, Czat)'
                    : 'Devus Nick Badge (Nametag, TAB, Chat)'}
                </span>
              </span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {lang === 'pl' ? 'ZAWSZE ZAŁOŻONA (BLOKADA)' : 'ALWAYS EQUIPPED (LOCKED)'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm pt-1">
              {[
                ['discordRpcEnabled', 'Discord Rich Presence', Gamepad2],
                ['interfaceSounds', lang === 'pl' ? 'Dźwięki interfejsu' : 'UI Sounds', clientSettings.interfaceSounds ? Volume2 : VolumeX],
                ['uiAnimation', lang === 'pl' ? 'Animacje interfejsu' : 'UI Animations', Sliders],
              ].map(([key, label, IconComp]) => {
                const k = key as keyof typeof clientSettings;
                const active = Boolean(clientSettings[k]);
                const Icon = IconComp as React.ComponentType<{ className?: string }>;
                return (
                  <button
                    key={String(key)}
                    onClick={() => updateClientSettings({ [k]: !active })}
                    className={`flex items-center justify-between rounded-xl border p-3.5 text-left ${
                      active ? 'border-violet-500/45 bg-violet-950/25' : 'border-zinc-800 bg-zinc-900/40'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Icon className="w-4 h-4 text-violet-400" />
                      <span>{String(label)}</span>
                    </span>
                    <span className={`text-xs font-mono font-bold ${active ? 'text-emerald-400' : 'text-zinc-500'}`}>
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <ServerJoinOverlay
        server={joiningServer}
        styleMode={joinAnimStyle}
        playerNick={activeAccount?.minecraftNick || 'PolskiSzefDev'}
        showBadge={true}
        lang={lang}
        uiSounds={clientSettings?.interfaceSounds ?? true}
        onConnected={async (srv) => {
          setActiveServerName(srv.name);
          setClientInGame(true);
          await updateDevusPresence(true, {
            profileName: srv.name,
            mcVersion: activeProfile?.minecraftVersion || '1.21.4',
          });
          setStatusBanner(
            lang === 'pl'
              ? `Połączono z serwerem ${srv.name} (${srv.address}) z aktywną plakietką Devus!`
              : `Connected to ${srv.name} (${srv.address}) with active Devus Client badge!`
          );
        }}
        onCancel={() => setJoiningServer(null)}
      />
    </div>
  );
};
