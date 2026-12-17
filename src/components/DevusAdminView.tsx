import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  GitBranch,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi } from '../services/devusApi';
import type {
  AdminRole,
  DevusAccount,
  MinecraftVersionRecord,
  ReleaseRecord,
  UpdateChannel,
} from '../shared/types';
import { MinecraftHeadAvatar } from './MinecraftHeadAvatar';

type AdminTab = 'dashboard' | 'users' | 'releases' | 'audit';

const ROLES: AdminRole[] = ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager', 'Moderator', 'Player'];

export const DevusAdminView: React.FC = () => {
  const {
    lang,
    t,
    activeAccount,
    compatibility,
    cosmetics,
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
  const [grantCosmeticSelection, setGrantCosmeticSelection] = useState<Record<string, string>>({});

  // New GitHub Release form
  const [relComponent, setRelComponent] = useState<ReleaseRecord['component']>('Client');
  const [relVersion, setRelVersion] = useState('1.0.1');
  const [relChannel, setRelChannel] = useState<UpdateChannel>('Stable');
  const [relChangelog, setRelChangelog] = useState('Optymalizacje wydajności Fabric i poprawki synchronizacji kosmetyków.');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadAdminOverview = useCallback(async () => {
    try {
      setLoadingAdmin(true);
      setAccessError(null);
      const data = await devusApi.fetchAdminOverview();
      setStats(data.stats);
      setAccounts(data.accounts);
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
      a.minecraftUuid.toLowerCase().includes(q)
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
                  ? 'Centralne zarządzanie ekosystemem: uprawnienia RBAC, kosmetyki UUID, wydania GitHub i dziennik audytu.'
                  : 'Central ecosystem command: RBAC permissions, UUID cosmetic grants, GitHub releases, and audit logs.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
            {(
              [
                ['dashboard', t('adminDashboard'), <Activity className="w-3.5 h-3.5" />],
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
          <div className="rounded-lg border border-violet-500/40 bg-violet-950/35 px-4 py-2.5 text-sm text-violet-100">
            {actionMsg}
          </div>
        )}

        {/* ================= DASHBOARD ================= */}
        {adminTab === 'dashboard' && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Konta Microsoft' : 'Microsoft Accounts'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.totalUsers}</p>
                <p className="mt-1 text-xs font-mono text-emerald-400">{stats.activeUsers} active</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Łączne pobrania' : 'Total Downloads'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.totalDownloads.toLocaleString()}</p>
                <p className="mt-1 text-xs font-mono text-zinc-500">{stats.totalReleases} GitHub releases</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Opublikowane kosmetyki' : 'Published Cosmetics'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {stats.publishedCosmetics} / {stats.totalCosmetics}
                </p>
                <p className="mt-1 text-xs font-mono text-violet-400">UUID Ledger Active</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-400">Sync Listeners (SSE)</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.sseListeners}</p>
                <p className="mt-1 text-xs font-mono text-emerald-400">Devus API v1 · Nominal</p>
              </div>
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

        {/* ================= USERS & UUID COSMETIC GRANTS ================= */}
        {adminTab === 'users' && (
          <div className="space-y-4">
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={lang === 'pl' ? 'Szukaj po nicku, gamertagu lub UUID...' : 'Search by nick, gamertag, or UUID...'}
              className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm text-white"
            />

            <div className="space-y-3">
              {filteredAccounts.map((acc) => {
                const selectedCos = grantCosmeticSelection[acc.id] || cosmetics[0]?.id || '';
                return (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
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
                        </div>
                        <p className="text-xs font-mono text-zinc-400">
                          MS: {acc.gamertag} · UUID: {acc.minecraftUuid} · Bound Cosmetics:{' '}
                          {acc.ownedCosmeticIds.length}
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
                            await loadAdminOverview();
                            setActionMsg(`Zmieniono rolę ${acc.minecraftNick} -> ${e.target.value}.`);
                          } catch (err) {
                            setActionMsg(err instanceof Error ? err.message : 'Role update failed');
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
                        {cosmetics.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={async () => {
                          await devusApi.adminGrantOrRevokeCosmetic(acc.id, selectedCos, 'grant');
                          await Promise.all([loadAdminOverview(), refreshAll()]);
                          setActionMsg(`Przypisano kosmetyk do UUID ${acc.minecraftNick}.`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                      >
                        Grant UUID
                      </button>

                      <button
                        onClick={async () => {
                          await devusApi.adminGrantOrRevokeCosmetic(acc.id, selectedCos, 'revoke');
                          await Promise.all([loadAdminOverview(), refreshAll()]);
                          setActionMsg(`Odebrano kosmetyk z UUID ${acc.minecraftNick}.`);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-rose-500 text-xs text-zinc-300"
                      >
                        Revoke
                      </button>

                      {acc.role !== 'Owner' && (
                        <button
                          onClick={async () => {
                            await devusApi.adminUpdateUser(acc.id, { blocked: !acc.blocked });
                            await loadAdminOverview();
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            acc.blocked
                              ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-rose-600/20 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {acc.blocked ? 'Unblock' : 'Block'}
                        </button>
                      )}
                    </div>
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
                  setActionMsg(`Opublikowano wydanie ${relComponent} v${relVersion} (${relChannel}) na GitHub Releases.`);
                } catch (err) {
                  setActionMsg(err instanceof Error ? err.message : 'Publish failed');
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
                  <button
                    onClick={async () => {
                      await devusApi.adminToggleRollback(rel.id);
                      await Promise.all([loadAdminOverview(), refreshAll()]);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-amber-500 text-xs font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{rel.rolledBack ? 'Restore' : 'Rollback'}</span>
                  </button>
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
                      await devusApi.adminToggleVersionReady(v.id);
                      await Promise.all([loadAdminOverview(), refreshAll()]);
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
        )}
      </div>
    </div>
  );
};
