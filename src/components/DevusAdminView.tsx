import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi } from '../services/devusApi';
import type {
  AdminRole,
  CosmeticCategory,
  CosmeticItem,
  CosmeticRarity,
  DevusAccount,
  MinecraftVersionRecord,
  ReleaseRecord,
  UpdateChannel,
} from '../shared/types';
import { MinecraftHeadAvatar } from './MinecraftHeadAvatar';

type AdminTab = 'dashboard' | 'cosmetics' | 'users' | 'releases' | 'audit';

const ROLES: AdminRole[] = ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager', 'Moderator', 'Player'];
const RARITIES: CosmeticRarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Exclusive'];

export const DevusAdminView: React.FC = () => {
  const {
    lang,
    t,
    activeAccount,
    compatibility,
    cosmetics,
    setActiveApp,
    saveCosmeticItem,
    deleteCosmeticItem,
    loginWithMicrosoft,
    refreshAll,
  } = useDevusEcosystem();

  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [loadingAdmin, setLoadingAdmin] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [stats, setStats] = useState<{
    totalUsers: number;
    activeUsers: number;
    totalDownloads: number;
    publishedCosmetics: number;
    totalCosmetics: number;
    totalReleases: number;
    sseListeners: number;
  } | null>(null);
  const [accounts, setAccounts] = useState<DevusAccount[]>([]);
  const [adminCosmetics, setAdminCosmetics] = useState<CosmeticItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      actorNick: string;
      actorRole: AdminRole;
      action: string;
      target: string;
      details: string;
      timestamp: string;
    }>
  >([]);
  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [versions, setVersions] = useState<MinecraftVersionRecord[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [cosmeticSearch, setCosmeticSearch] = useState('');
  const [grantCosmeticSelection, setGrantCosmeticSelection] = useState<Record<string, string>>({});

  // Quick Create Account form
  const [newUserNick, setNewUserNick] = useState('');
  const [newUserRole, setNewUserRole] = useState<AdminRole>('Player');
  const [newUserSkin, setNewUserSkin] = useState<DevusAccount['skinPreset']>('amethyst');

  // Quick Create Cosmetic form
  const [quickCosName, setQuickCosName] = useState('');
  const [quickCosCat, setQuickCosCat] = useState<CosmeticCategory>('capes');
  const [quickCosRarity, setQuickCosRarity] = useState<CosmeticRarity>('Epic');
  const [quickCosPrimary, setQuickCosPrimary] = useState('#140a24');
  const [quickCosSecondary, setQuickCosSecondary] = useState('#8b5cf6');
  const [quickCosPublished, setQuickCosPublished] = useState(true);

  // New GitHub Release form
  const [relComponent, setRelComponent] = useState<ReleaseRecord['component']>('Client');
  const [relVersion, setRelVersion] = useState('1.0.1');
  const [relChannel, setRelChannel] = useState<UpdateChannel>('Stable');
  const [relChangelog, setRelChangelog] = useState('Optymalizacje wydajności Fabric i poprawki synchronizacji kosmetyków.');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionTone, setActionTone] = useState<'ok' | 'err'>('ok');

  const notifyAdmin = (msg: string, tone: 'ok' | 'err' = 'ok') => {
    setActionMsg(msg);
    setActionTone(tone);
  };

  const loadAdminOverview = useCallback(async () => {
    try {
      setLoadingAdmin(true);
      setAccessError(null);
      const data = await devusApi.fetchAdminOverview();
      setStats(data.stats);
      setAccounts(data.accounts);
      setAdminCosmetics(data.cosmetics || []);
      setAuditLogs(data.auditLogs);
      setReleases(data.releases);
      setVersions(data.versions);
    } catch (err) {
      setAccessError(err instanceof Error ? err.message : 'Admin access denied');
    } finally {
      setLoadingAdmin(false);
    }
  }, []);

  useEffect(() => {
    loadAdminOverview();
  }, [activeAccount?.id, activeAccount?.role, loadAdminOverview]);

  const effectiveCosmetics = adminCosmetics.length > 0 ? adminCosmetics : cosmetics;

  if (accessError) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#07070b] p-6">
        <div className="max-w-md w-full rounded-xl border border-rose-500/40 bg-[#0e0e16] p-6 space-y-4 text-center">
          <img
            src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
            alt="Devus Admin"
            className="w-12 h-12 object-contain mx-auto drop-shadow-[0_0_16px_rgba(168,85,247,0.55)]"
          />
          <Lock className="w-6 h-6 text-rose-400 mx-auto" />
          <h2 className="text-lg font-bold text-white">
            {lang === 'pl' ? 'Wymagane uprawnienia Devus Admin' : 'Devus Admin Authorization Required'}
          </h2>
          <p className="text-sm text-zinc-400">{accessError}</p>
          <p className="text-xs font-mono text-zinc-500">
            Active account: {activeAccount?.minecraftNick || 'None'} ({activeAccount?.role || 'Guest'})
          </p>
          <button
            onClick={() => loginWithMicrosoft({ accountId: 'acc-devus-owner' })}
            className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
          >
            {lang === 'pl' ? 'Zaloguj jako Admin (PolskiSzefDev)' : 'Switch to Admin (PolskiSzefDev)'}
          </button>
        </div>
      </div>
    );
  }

  const filteredAccounts = accounts.filter((a) => {
    const q = userSearch.trim().toLowerCase();
    return (
      !q ||
      a.minecraftNick.toLowerCase().includes(q) ||
      a.gamertag.toLowerCase().includes(q) ||
      a.minecraftUuid.toLowerCase().includes(q) ||
      a.role.toLowerCase().includes(q)
    );
  });

  const filteredCosmetics = effectiveCosmetics.filter((c) => {
    const q = cosmeticSearch.trim().toLowerCase();
    return (
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.rarity.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 overflow-y-auto bg-[#07070b] text-zinc-100 p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
              alt="Devus Admin"
              className="w-11 h-11 object-contain drop-shadow-[0_0_16px_rgba(168,85,247,0.55)] shrink-0"
            />
            <div>
              <h1 className="text-2xl font-bold">Devus Admin</h1>
              <p className="text-sm text-zinc-400">
                {lang === 'pl'
                  ? 'Centralne zarządzanie ekosystemem: kosmetyki, konta RBAC, wydania GitHub i dziennik audytu.'
                  : 'Central ecosystem command: cosmetics catalog, RBAC accounts, GitHub releases, and audit logs.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
            {(
              [
                ['dashboard', t('adminDashboard'), <Activity className="w-3.5 h-3.5" />],
                ['cosmetics', lang === 'pl' ? 'Kosmetyki' : 'Cosmetics', <Sparkles className="w-3.5 h-3.5" />],
                ['users', t('adminUsers'), <Users className="w-3.5 h-3.5" />],
                ['releases', t('adminUpdates'), <GitBranch className="w-3.5 h-3.5" />],
                ['audit', t('adminAudit'), <History className="w-3.5 h-3.5" />],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                onClick={() => setAdminTab(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  adminTab === id ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {actionMsg && (
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
              actionTone === 'err'
                ? 'border-rose-500/40 bg-rose-950/35 text-rose-100'
                : 'border-violet-500/40 bg-violet-950/35 text-violet-100'
            }`}
          >
            <span>{actionMsg}</span>
            <button onClick={() => setActionMsg(null)} className="text-zinc-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================= DASHBOARD ================= */}
        {adminTab === 'dashboard' && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setAdminTab('users')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Konta Microsoft' : 'Microsoft Accounts'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.totalUsers}</p>
                <p className="mt-1 text-xs font-mono text-emerald-400">{stats.activeUsers} active</p>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('releases')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Łączne pobrania' : 'Total Downloads'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.totalDownloads.toLocaleString()}</p>
                <p className="mt-1 text-xs font-mono text-zinc-500">{stats.totalReleases} GitHub releases</p>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('cosmetics')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Opublikowane kosmetyki' : 'Published Cosmetics'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {stats.publishedCosmetics} / {stats.totalCosmetics}
                </p>
                <p className="mt-1 text-xs font-mono text-violet-400">UUID Ledger Active</p>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('audit')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400">Sync Listeners (SSE)</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.sseListeners}</p>
                <p className="mt-1 text-xs font-mono text-emerald-400">Devus API v1 · Nominal</p>
              </button>
            </div>

            {compatibility && (
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3">
                <h2 className="text-base font-semibold">
                  {lang === 'pl' ? 'Macierz kompatybilności komponentów' : 'Ecosystem Component Compatibility'}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono">
                  <div className="rounded-lg border border-zinc-800 p-3">
                    <p className="text-zinc-500">Launcher</p>
                    <p className="mt-1 text-sm font-semibold text-white">{compatibility.launcher}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 p-3">
                    <p className="text-zinc-500">Client</p>
                    <p className="mt-1 text-sm font-semibold text-white">{compatibility.client}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 p-3">
                    <p className="text-zinc-500">Backend API</p>
                    <p className="mt-1 text-sm font-semibold text-white">{compatibility.backendApi}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 p-3">
                    <p className="text-zinc-500">Admin</p>
                    <p className="mt-1 text-sm font-semibold text-white">{compatibility.admin}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 p-3">
                    <p className="text-zinc-500">Cosmetics Studio</p>
                    <p className="mt-1 text-sm font-semibold text-white">{compatibility.cosmeticsStudio}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= COSMETICS MANAGEMENT ================= */}
        {adminTab === 'cosmetics' && (
          <div className="space-y-6">
            {/* Quick Create Cosmetic */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!quickCosName.trim()) {
                  notifyAdmin(lang === 'pl' ? 'Podaj nazwę nowego kosmetyku.' : 'Enter cosmetic name.', 'err');
                  return;
                }
                try {
                  const created = await saveCosmeticItem({
                    name: quickCosName.trim(),
                    category: quickCosCat,
                    subType: 'Custom',
                    rarity: quickCosRarity,
                    primaryColor: quickCosPrimary,
                    secondaryColor: quickCosSecondary,
                    accentColor: '#e879f9',
                    animated: true,
                    animationStyle: 'pulse',
                    published: quickCosPublished,
                    limited: false,
                    descriptionPl: `Kosmetyk ${quickCosName.trim()} utworzony w Devus Admin.`,
                    descriptionEn: `Cosmetic ${quickCosName.trim()} created in Devus Admin.`,
                  });
                  setQuickCosName('');
                  await loadAdminOverview();
                  notifyAdmin(
                    lang === 'pl'
                      ? `Utworzono kosmetyk „${created.name}” (${created.published ? 'Opublikowany' : 'Szkic'}).`
                      : `Created cosmetic "${created.name}".`
                  );
                } catch (err) {
                  notifyAdmin(err instanceof Error ? err.message : 'Failed to create cosmetic', 'err');
                }
              }}
              className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-violet-400" />
                  <span>{lang === 'pl' ? 'Szybkie tworzenie kosmetyku' : 'Quick Create Cosmetic'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveApp('studio')}
                  className="text-xs font-semibold text-violet-400 hover:text-violet-300"
                >
                  {lang === 'pl' ? 'Otwórz pełny edytor 3D w Studio →' : 'Open full 3D Studio Editor →'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <div className="lg:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Nazwa / Name</label>
                  <input
                    value={quickCosName}
                    onChange={(e) => setQuickCosName(e.target.value)}
                    placeholder="np. Nebula Wings"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Category</label>
                  <select
                    value={quickCosCat}
                    onChange={(e) => setQuickCosCat(e.target.value as CosmeticCategory)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="capes">Capes</option>
                    <option value="hats">Hats</option>
                    <option value="wings">Wings</option>
                    <option value="auras">Auras</option>
                    <option value="particles">Particles</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Rarity</label>
                  <select
                    value={quickCosRarity}
                    onChange={(e) => setQuickCosRarity(e.target.value as CosmeticRarity)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    {RARITIES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={quickCosPrimary}
                    onChange={(e) => setQuickCosPrimary(e.target.value)}
                    title="Primary color"
                    className="h-9 w-12 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                  />
                  <input
                    type="color"
                    value={quickCosSecondary}
                    onChange={(e) => setQuickCosSecondary(e.target.value)}
                    title="Secondary color"
                    className="h-9 w-12 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickCosPublished}
                      onChange={(e) => setQuickCosPublished(e.target.checked)}
                      className="accent-violet-600"
                    />
                    <span>Public</span>
                  </label>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  {lang === 'pl' ? 'Dodaj kosmetyk' : 'Create Cosmetic'}
                </button>
              </div>
            </form>

            {/* Cosmetics Search & List */}
            <div className="space-y-3">
              <input
                value={cosmeticSearch}
                onChange={(e) => setCosmeticSearch(e.target.value)}
                placeholder={lang === 'pl' ? 'Szukaj kosmetyku po nazwie, kategorii lub rzadkości...' : 'Filter cosmetics...'}
                className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm text-white"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredCosmetics.map((cos) => {
                  const ownerCount = accounts.filter((a) => a.ownedCosmeticIds.includes(cos.id)).length;
                  return (
                    <div
                      key={cos.id}
                      className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg border border-white/15 shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${cos.primaryColor}, ${cos.secondaryColor}, ${cos.accentColor})`,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm text-white truncate">{cos.name}</p>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                cos.published
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {cos.published ? 'PUBLISHED' : 'DRAFT'}
                            </span>
                          </div>
                          <p className="text-xs font-mono text-zinc-400 truncate">
                            {cos.category} · {cos.rarity} · {ownerCount} {lang === 'pl' ? 'kont' : 'owners'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await saveCosmeticItem({ ...cos, published: !cos.published });
                              await loadAdminOverview();
                              notifyAdmin(
                                !cos.published
                                  ? `Opublikowano „${cos.name}”.`
                                  : `Ukryto „${cos.name}” jako szkic.`
                              );
                            } catch (err) {
                              notifyAdmin(err instanceof Error ? err.message : 'Update failed', 'err');
                            }
                          }}
                          title={cos.published ? (lang === 'pl' ? 'Ukryj' : 'Unpublish') : lang === 'pl' ? 'Opublikuj' : 'Publish'}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs text-zinc-200 flex items-center gap-1"
                        >
                          {cos.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{cos.published ? (lang === 'pl' ? 'Ukryj' : 'Hide') : lang === 'pl' ? 'Opublikuj' : 'Publish'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteCosmeticItem(cos.id);
                              await loadAdminOverview();
                              notifyAdmin(
                                lang === 'pl' ? `Usunięto kosmetyk „${cos.name}”.` : `Deleted cosmetic "${cos.name}".`
                              );
                            } catch (err) {
                              notifyAdmin(err instanceof Error ? err.message : 'Delete failed', 'err');
                            }
                          }}
                          title={lang === 'pl' ? 'Usuń kosmetyk' : 'Delete cosmetic'}
                          className="p-2 rounded-lg border border-rose-500/30 bg-rose-950/25 hover:bg-rose-900/40 text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================= USERS & UUID COSMETIC GRANTS ================= */}
        {adminTab === 'users' && (
          <div className="space-y-4">
            {/* Create Account Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newUserNick.trim()) {
                  notifyAdmin(lang === 'pl' ? 'Wpisz nick Minecraft (3-16 znaków).' : 'Enter Minecraft nickname.', 'err');
                  return;
                }
                try {
                  const res = await devusApi.adminCreateUser({
                    minecraftNick: newUserNick.trim(),
                    role: newUserRole,
                    skinPreset: newUserSkin,
                  });
                  setNewUserNick('');
                  await Promise.all([loadAdminOverview(), refreshAll()]);
                  notifyAdmin(
                    lang === 'pl'
                      ? `Dodano konto ${res.account.minecraftNick} z rolą ${res.account.role}.`
                      : `Created account ${res.account.minecraftNick} (${res.account.role}).`
                  );
                } catch (err) {
                  notifyAdmin(err instanceof Error ? err.message : 'User creation failed', 'err');
                }
              }}
              className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-violet-400" />
                  <span>{lang === 'pl' ? 'Nowy gracz / konto (Nick MC)' : 'Add Account (Minecraft Nick)'}</span>
                </label>
                <input
                  value={newUserNick}
                  onChange={(e) => setNewUserNick(e.target.value)}
                  placeholder="np. StevePvP"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Role</label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as AdminRole)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {ROLES.filter((r) => r !== 'Owner').map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Skin Preset</label>
                <select
                  value={newUserSkin}
                  onChange={(e) => setNewUserSkin(e.target.value as DevusAccount['skinPreset'])}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  <option value="amethyst">Amethyst</option>
                  <option value="obsidian">Obsidian</option>
                  <option value="emerald">Emerald</option>
                  <option value="classic">Classic</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                {lang === 'pl' ? 'Dodaj konto' : 'Create User'}
              </button>
            </form>

            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={lang === 'pl' ? 'Szukaj po nicku, gamertagu, roli lub UUID...' : 'Search by nick, gamertag, role, or UUID...'}
              className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm text-white"
            />

            <div className="space-y-3">
              {filteredAccounts.map((acc) => {
                const rawSelected = grantCosmeticSelection[acc.id];
                const selectedCos =
                  rawSelected && effectiveCosmetics.some((c) => c.id === rawSelected)
                    ? rawSelected
                    : effectiveCosmetics[0]?.id || '';
                const isSelf = activeAccount?.id === acc.id;

                return (
                  <div key={acc.id} className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <MinecraftHeadAvatar
                          nick={acc.minecraftNick}
                          preset={acc.skinPreset}
                          accentHex={acc.skinAccentHex}
                          size={44}
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-base">{acc.minecraftNick}</span>
                            {acc.blocked ? (
                              <span className="text-xs font-mono text-rose-400 flex items-center gap-1">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>BLOCKED</span>
                              </span>
                            ) : (
                              <span className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>{acc.role}</span>
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                                YOU
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono text-zinc-400">
                            MS: {acc.gamertag} · UUID: {acc.minecraftUuid} · Bound Cosmetics: {acc.ownedCosmeticIds.length}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={acc.role}
                          disabled={acc.role === 'Owner'}
                          onChange={async (e) => {
                            try {
                              await devusApi.adminUpdateUser(acc.id, { role: e.target.value as AdminRole });
                              await Promise.all([loadAdminOverview(), refreshAll()]);
                              notifyAdmin(`Zmieniono rolę ${acc.minecraftNick} -> ${e.target.value}.`);
                            } catch (err) {
                              notifyAdmin(err instanceof Error ? err.message : 'Role update failed', 'err');
                            }
                          }}
                          className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>

                        <select
                          value={selectedCos}
                          onChange={(e) =>
                            setGrantCosmeticSelection((prev) => ({ ...prev, [acc.id]: e.target.value }))
                          }
                          className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white max-w-[180px]"
                        >
                          {effectiveCosmetics.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={!selectedCos}
                          onClick={async () => {
                            try {
                              await devusApi.adminGrantOrRevokeCosmetic(acc.id, selectedCos, 'grant');
                              await Promise.all([loadAdminOverview(), refreshAll()]);
                              notifyAdmin(`Przypisano kosmetyk do UUID ${acc.minecraftNick}.`);
                            } catch (err) {
                              notifyAdmin(err instanceof Error ? err.message : 'Grant failed', 'err');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold"
                        >
                          Grant UUID
                        </button>

                        <button
                          type="button"
                          disabled={!selectedCos}
                          onClick={async () => {
                            try {
                              await devusApi.adminGrantOrRevokeCosmetic(acc.id, selectedCos, 'revoke');
                              await Promise.all([loadAdminOverview(), refreshAll()]);
                              notifyAdmin(`Odebrano kosmetyk z UUID ${acc.minecraftNick}.`);
                            } catch (err) {
                              notifyAdmin(err instanceof Error ? err.message : 'Revoke failed', 'err');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-rose-500 disabled:opacity-40 text-xs text-zinc-300"
                        >
                          Revoke
                        </button>

                        {acc.role !== 'Owner' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await devusApi.adminUpdateUser(acc.id, { blocked: !acc.blocked });
                                  await Promise.all([loadAdminOverview(), refreshAll()]);
                                  notifyAdmin(
                                    !acc.blocked
                                      ? `Zablokowano konto ${acc.minecraftNick}.`
                                      : `Odblokowano konto ${acc.minecraftNick}.`
                                  );
                                } catch (err) {
                                  notifyAdmin(err instanceof Error ? err.message : 'Block toggle failed', 'err');
                                }
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                                acc.blocked
                                  ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-rose-600/20 text-rose-300 border border-rose-500/40'
                              }`}
                            >
                              {acc.blocked ? 'Unblock' : 'Block'}
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await devusApi.adminDeleteUser(acc.id);
                                    await Promise.all([loadAdminOverview(), refreshAll()]);
                                    notifyAdmin(`Usunięto konto ${acc.minecraftNick}.`);
                                  } catch (err) {
                                    notifyAdmin(err instanceof Error ? err.message : 'Delete failed', 'err');
                                  }
                                }}
                                title={lang === 'pl' ? 'Usuń konto' : 'Delete account'}
                                className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-900/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Owned Cosmetics Chips with instant × Revoke */}
                    {acc.ownedCosmeticIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-800/80">
                        <span className="text-[11px] font-mono text-zinc-500 mr-1">Owned:</span>
                        {acc.ownedCosmeticIds.map((cid) => {
                          const item = effectiveCosmetics.find((c) => c.id === cid);
                          return (
                            <span
                              key={cid}
                              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200"
                            >
                              <span>{item ? item.name : cid}</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await devusApi.adminGrantOrRevokeCosmetic(acc.id, cid, 'revoke');
                                    await Promise.all([loadAdminOverview(), refreshAll()]);
                                    notifyAdmin(`Odebrano „${item?.name || cid}” z konta ${acc.minecraftNick}.`);
                                  } catch (err) {
                                    notifyAdmin(err instanceof Error ? err.message : 'Revoke failed', 'err');
                                  }
                                }}
                                title={lang === 'pl' ? 'Odbierz' : 'Revoke'}
                                className="text-zinc-500 hover:text-rose-400"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= GITHUB RELEASES & MC BUILD GATING ================= */}
        {adminTab === 'releases' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await devusApi.adminPublishRelease({
                    component: relComponent,
                    version: relVersion,
                    channel: relChannel,
                    changelogPl: relChangelog,
                    changelogEn: relChangelog,
                  });
                  await Promise.all([loadAdminOverview(), refreshAll()]);
                  notifyAdmin(`Opublikowano wydanie ${relComponent} v${relVersion} (${relChannel}) na GitHub Releases.`);
                } catch (err) {
                  notifyAdmin(err instanceof Error ? err.message : 'Publish failed', 'err');
                }
              }}
              className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 grid grid-cols-1 md:grid-cols-5 gap-4 items-end"
            >
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Component</label>
                <select
                  value={relComponent}
                  onChange={(e) => setRelComponent(e.target.value as ReleaseRecord['component'])}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  <option value="Client">Devus Client</option>
                  <option value="Launcher">Devus Launcher</option>
                  <option value="CosmeticsStudio">Cosmetics Studio</option>
                  <option value="Admin">Devus Admin</option>
                  <option value="Backend">Devus Backend</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Version</label>
                <input
                  value={relVersion}
                  onChange={(e) => setRelVersion(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Channel</label>
                <select
                  value={relChannel}
                  onChange={(e) => setRelChannel(e.target.value as UpdateChannel)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  <option value="Stable">Stable</option>
                  <option value="Beta">Beta</option>
                  <option value="Dev">Dev</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Changelog</label>
                <input
                  value={relChangelog}
                  onChange={(e) => setRelChangelog(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                Publish Release
              </button>
            </form>

            {/* Releases List */}
            <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[#0e0e16]">
              {releases.map((rel) => (
                <div key={rel.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-sm">
                      {rel.component} v{rel.version} · <span className="text-violet-400">{rel.channel}</span>
                      {rel.rolledBack && <span className="text-rose-400"> · ROLLED BACK</span>}
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">{rel.changelogPl}</p>
                    <p className="text-xs font-mono text-zinc-500 mt-1">
                      Tag {rel.githubTag} · SHA-256 {rel.sha256.slice(0, 18)}... · {rel.downloads} downloads
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await devusApi.adminToggleRollback(rel.id);
                          await Promise.all([loadAdminOverview(), refreshAll()]);
                          notifyAdmin(`Zaktualizowano status wydania ${rel.githubTag}.`);
                        } catch (err) {
                          notifyAdmin(err instanceof Error ? err.message : 'Rollback failed', 'err');
                        }
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-amber-500 text-xs font-medium"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{rel.rolledBack ? 'Restore' : 'Rollback'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await devusApi.adminDeleteRelease(rel.id);
                          await Promise.all([loadAdminOverview(), refreshAll()]);
                          notifyAdmin(`Usunięto wydanie ${rel.githubTag}.`);
                        } catch (err) {
                          notifyAdmin(err instanceof Error ? err.message : 'Delete failed', 'err');
                        }
                      }}
                      title={lang === 'pl' ? 'Usuń wydanie' : 'Delete release'}
                      className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-900/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Minecraft Build Readiness Gate */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3">
              <h2 className="text-sm font-semibold">
                {lang === 'pl' ? 'Dostępność wersji Minecraft dla Devus Client' : 'Minecraft Build Readiness Gate'}
              </h2>
              <div className="flex flex-wrap gap-2">
                {versions.map((v) => (
                  <button
                    key={v.id}
                    onClick={async () => {
                      try {
                        await devusApi.adminToggleVersionReady(v.id);
                        await Promise.all([loadAdminOverview(), refreshAll()]);
                        notifyAdmin(`Zmieniono status wersji MC ${v.id}.`);
                      } catch (err) {
                        notifyAdmin(err instanceof Error ? err.message : 'Version toggle failed', 'err');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono ${
                      v.devusBuildReady
                        ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300'
                        : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                    }`}
                  >
                    {v.id} · {v.devusBuildReady ? 'READY' : 'QA TESTING'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= AUDIT LOGS ================= */}
        {adminTab === 'audit' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={loadAdminOverview}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === 'pl' ? 'Odśwież logi' : 'Refresh Logs'}</span>
              </button>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] overflow-x-auto">
              {loadingAdmin ? (
                <div className="p-6 text-sm text-zinc-400">Loading audit logs...</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Target</th>
                      <th className="py-3 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70 font-mono">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-zinc-900/40">
                        <td className="py-2.5 px-4 text-zinc-500 whitespace-nowrap">
                          {log.timestamp.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-200 whitespace-nowrap">
                          {log.actorNick} ({log.actorRole})
                        </td>
                        <td className="py-2.5 px-4 text-violet-300 whitespace-nowrap">{log.action}</td>
                        <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">{log.target}</td>
                        <td className="py-2.5 px-4 font-sans text-zinc-300">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
