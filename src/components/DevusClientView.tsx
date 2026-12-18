import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Gamepad2,
  LayoutGrid,
  Move,
  Package,
  Palette,
  Settings,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import type { CosmeticCategory, CosmeticItem, DevusModule, ModuleCategory } from '../shared/types';
import { playDevusUiSound } from '../utils/uiSounds';
import { MinecraftCharacter3D } from './MinecraftCharacter3D';

type ModViewTab = 'overview' | 'modules' | 'hud-editor' | 'settings';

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
    cosmeticSync,
    activeProfile,
    cosmetics,
    modules,
    updateModules,
    clientSettings,
    updateClientSettings,
    setActiveApp,
  } = useDevusEcosystem();

  const [tab, setTab] = useState<ModViewTab>('overview');
  const [selectedCat, setSelectedCat] = useState<'ALL' | ModuleCategory>('ALL');
  const [modQuery, setModQuery] = useState('');
  const [expandedModId, setExpandedModId] = useState<string | null>(null);
  const [capturingKeyFor, setCapturingKeyFor] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const equippedIds = cosmeticSync?.equippedCosmetics || activeAccount?.equippedCosmetics || {};

  const resolvedEquipped = useMemo(() => {
    const out: Partial<Record<CosmeticCategory, CosmeticItem | null>> = {};
    for (const cat of ['capes', 'hats', 'auras', 'wings', 'particles'] as CosmeticCategory[]) {
      const id = equippedIds[cat];
      out[cat] = id ? cosmetics.find((c) => c.id === id) || null : null;
    }
    return out;
  }, [equippedIds, cosmetics]);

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
      enabled: ['hud-fps', 'hud-ping', 'hud-coords', 'perf-fps-boost', 'social-cosmetics'].includes(m.id),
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

        {/* ================= 1. DEVUS FABRIC MOD OVERVIEW & EXPORT ================= */}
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
                    ? 'Client to prawdziwy Minecraft Java Edition na Fabric Loaderze z wgranym modem devus-client-1.0.0.jar oraz In-Game Account Switcher (IAS). Launcher automatycznie pobiera i instaluje te mody przy starcie gry — możesz też pobrać sam plik .jar do własnego folderu mods/.'
                    : 'The Client is real Minecraft Java Edition running on Fabric Loader with devus-client-1.0.0.jar and In-Game Account Switcher (IAS). Devus Launcher installs these mods automatically on launch, or you can download the .jar directly for any Fabric mods/ folder.'}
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
                  {activeAccount &&
                    ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(activeAccount.role) && (
                      <button
                        onClick={() => setActiveApp('studio')}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-sm font-medium text-zinc-100"
                      >
                        <Sparkles className="w-4 h-4 text-violet-400" />
                        <span>Cosmetics Studio</span>
                      </button>
                    )}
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
                      descPl: 'Główny mod Devus Client (konfiguracja HUD, profil kosmetyków, branding & splash screen w Minecraft).',
                      descEn: 'Core Devus Client Fabric mod (HUD config, cosmetics bridge, branding & splashes inside Minecraft).',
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

            {/* Right: 3D Cosmetic Model Preview */}
            <div className="lg:col-span-5 rounded-2xl border border-zinc-800 bg-[#0e0e16] p-5 flex flex-col items-center justify-between space-y-4">
              <div className="w-full flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono">
                  {lang === 'pl' ? 'Podgląd kosmetyków w modzie 3D' : '3D Mod Cosmetics Preview'}
                </span>
                <span className="font-semibold text-violet-300">
                  {activeAccount?.minecraftNick || 'Player'}
                </span>
              </div>
              <MinecraftCharacter3D
                skinPreset={activeAccount?.skinPreset || 'obsidian'}
                skinAccentHex={activeAccount?.skinAccentHex}
                equipped={resolvedEquipped}
                pose="showcase"
                height={360}
                cameraPreset="quarter"
              />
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2">
              {[
                ['discordRpcEnabled', 'Discord Rich Presence', Gamepad2],
                ['interfaceSounds', lang === 'pl' ? 'Dźwięki interfejsu' : 'UI Sounds', clientSettings.interfaceSounds ? Volume2 : VolumeX],
                ['showCosmetics', lang === 'pl' ? 'Renderuj kosmetyki Devus' : 'Render Devus Cosmetics', Sparkles],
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
    </div>
  );
};
