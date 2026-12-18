import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Gamepad2,
  GitBranch,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi, type AdminAuthStatusResponse } from '../services/devusApi';
import type {
  AdminRole,
  DevusAccount,
  MinecraftVersionRecord,
  ReleaseRecord,
  UpdateChannel,
} from '../shared/types';
import { DEVUS_NICK_BADGE_SRC, DevusNickBadge } from './DevusNickBadge';
import { MinecraftHeadAvatar } from './MinecraftHeadAvatar';

type AdminTab = 'dashboard' | 'users' | 'releases' | 'audit';

const ROLES: AdminRole[] = ['Owner', 'Administrator', 'Developer', 'Moderator', 'Player'];

export const DevusAdminView: React.FC = () => {
  const {
    lang,
    t,
    activeAccount,
    compatibility,
    setActiveApp,
    refreshAll,
  } = useDevusEcosystem();

  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [loadingAdmin, setLoadingAdmin] = useState(true);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatusResponse>({
    passwordConfigured: false,
    envPasscodeActive: false,
    unlocked: false,
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // First-run setup & login password inputs
  const [setupPassword, setSetupPassword] = useState('');
  const [setupPasswordConfirm, setSetupPasswordConfirm] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Change password inline panel
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [nextPasswordConfirm, setNextPasswordConfirm] = useState('');

  const [stats, setStats] = useState<{
    totalUsers: number;
    activeUsers: number;
    onlineDevusPlayers: number;
    totalDownloads: number;
    totalReleases: number;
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

  // Quick Create Account form
  const [newUserNick, setNewUserNick] = useState('');
  const [newUserRole, setNewUserRole] = useState<AdminRole>('Player');
  const [newUserSkin, setNewUserSkin] = useState<DevusAccount['skinPreset']>('amethyst');

  // New GitHub Release form
  const [relComponent, setRelComponent] = useState<ReleaseRecord['component']>('Client');
  const [relVersion, setRelVersion] = useState('1.0.1');
  const [relChannel, setRelChannel] = useState<UpdateChannel>('Stable');
  const [relChangelog, setRelChangelog] = useState('Optymalizacje wydajności Fabric i plakietka Devus koło nicku.');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionTone, setActionTone] = useState<'ok' | 'err'>('ok');

  const notifyAdmin = (msg: string, tone: 'ok' | 'err' = 'ok') => {
    setActionMsg(msg);
    setActionTone(tone);
  };

  const loadAdminOverview = useCallback(async () => {
    try {
      setLoadingAdmin(true);
      const data = await devusApi.fetchAdminOverview();
      setStats(data.stats);
      setAccounts(data.accounts);
      setAuditLogs(data.auditLogs);
      setReleases(data.releases);
      setVersions(data.versions);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin access denied';
      if (!devusApi.getAdminToken()) {
        setAuthStatus((prev) => ({ ...prev, unlocked: false }));
        setAuthError(msg);
      } else {
        notifyAdmin(msg, 'err');
      }
    } finally {
      setLoadingAdmin(false);
    }
  }, []);

  const refreshAdminAuth = useCallback(async () => {
    try {
      setCheckingAuth(true);
      setAuthError(null);
      const status = await devusApi.getAdminAuthStatus();
      setAuthStatus(status);
      if (status.unlocked) {
        await loadAdminOverview();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to verify admin status');
    } finally {
      setCheckingAuth(false);
    }
  }, [loadAdminOverview]);

  useEffect(() => {
    refreshAdminAuth();
  }, [refreshAdminAuth]);

  const handleLockAdmin = () => {
    devusApi.clearAdminToken();
    setAuthStatus((prev) => ({ ...prev, unlocked: false }));
    setLoginPassword('');
    setShowChangePassword(false);
    setActionMsg(null);
    setAuthError(null);
  };

  if (checkingAuth) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#07070b] p-6">
        <div className="text-sm font-mono text-zinc-400">
          {lang === 'pl' ? 'Sprawdzanie dostępu Devus Admin...' : 'Checking Devus Admin security...'}
        </div>
      </div>
    );
  }

  if (!authStatus.passwordConfigured) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#07070b] p-6 overflow-y-auto">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthError(null);
            if (setupPassword.trim().length < 4) {
              setAuthError(
                lang === 'pl'
                  ? 'Hasło musi mieć minimum 4 znaki.'
                  : 'Password must be at least 4 characters.'
              );
              return;
            }
            if (setupPassword !== setupPasswordConfirm) {
              setAuthError(
                lang === 'pl' ? 'Hasła nie są identyczne.' : 'Passwords do not match.'
              );
              return;
            }
            try {
              setAuthSubmitting(true);
              const res = await devusApi.setupAdminPassword(setupPassword);
              setAuthStatus(res.status);
              setSetupPassword('');
              setSetupPasswordConfirm('');
              await loadAdminOverview();
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Setup failed');
            } finally {
              setAuthSubmitting(false);
            }
          }}
          className="max-w-md w-full rounded-xl border border-violet-500/40 bg-[#0e0e16] p-6 space-y-4"
        >
          <div className="text-center space-y-2">
            <img
              src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
              alt="Devus Admin"
              className="w-12 h-12 object-contain mx-auto drop-shadow-[0_0_16px_rgba(168,85,247,0.55)]"
            />
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-300">
              <KeyRound className="w-3.5 h-3.5" />
              <span>F2 + W · DEVUS ADMIN</span>
            </div>
            <h2 className="text-lg font-bold text-white">
              {lang === 'pl' ? 'Ustaw hasło do Devus Admin' : 'Set Devus Admin Password'}
            </h2>
            <p className="text-xs text-zinc-400">
              {lang === 'pl'
                ? 'Dostęp działa niezależnie od nicku i roli konta. Ustaw własne hasło administratora na start.'
                : 'Access works independently of Minecraft nickname or account role. Set your admin password.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'pl' ? 'Nowe hasło administratora' : 'New admin password'}
              </label>
              <input
                type="password"
                autoFocus
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'pl' ? 'Powtórz hasło' : 'Confirm password'}
              </label>
              <input
                type="password"
                value={setupPasswordConfirm}
                onChange={(e) => setSetupPasswordConfirm(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {authSubmitting
              ? lang === 'pl'
                ? 'Zapisywanie...'
                : 'Saving...'
              : lang === 'pl'
              ? 'Zapisz hasło i otwórz Devus Admin'
              : 'Save Password & Enter Devus Admin'}
          </button>

          <button
            type="button"
            onClick={() => setActiveApp('launcher')}
            className="w-full py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'pl' ? 'Wróć do Launchera (F2 + W)' : 'Back to Launcher (F2 + W)'}</span>
          </button>
        </form>
      </div>
    );
  }

  if (!authStatus.unlocked) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#07070b] p-6 overflow-y-auto">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthError(null);
            if (!loginPassword) {
              setAuthError(lang === 'pl' ? 'Wpisz hasło administratora.' : 'Enter admin password.');
              return;
            }
            try {
              setAuthSubmitting(true);
              const res = await devusApi.loginAdminPassword(loginPassword);
              setAuthStatus(res.status);
              setLoginPassword('');
              await loadAdminOverview();
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Invalid password');
            } finally {
              setAuthSubmitting(false);
            }
          }}
          className="max-w-md w-full rounded-xl border border-zinc-800 bg-[#0e0e16] p-6 space-y-4"
        >
          <div className="text-center space-y-2">
            <img
              src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
              alt="Devus Admin"
              className="w-12 h-12 object-contain mx-auto drop-shadow-[0_0_16px_rgba(168,85,247,0.55)]"
            />
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-300">
              <Lock className="w-3.5 h-3.5" />
              <span>F2 + W · DEVUS ADMIN</span>
            </div>
            <h2 className="text-lg font-bold text-white">
              {lang === 'pl' ? 'Odblokuj Devus Admin' : 'Unlock Devus Admin'}
            </h2>
            <p className="text-xs text-zinc-400">
              {lang === 'pl'
                ? 'Podaj swoje hasło administratora, aby uzyskać dostęp niezależnie od zalogowanego nicku.'
                : 'Enter your administrator password to unlock access regardless of your active nickname.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              {lang === 'pl' ? 'Hasło administratora' : 'Admin password'}
            </label>
            <input
              type="password"
              autoFocus
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {authSubmitting
              ? lang === 'pl'
                ? 'Logowanie...'
                : 'Unlocking...'
              : lang === 'pl'
              ? 'Odblokuj panel'
              : 'Unlock Admin Panel'}
          </button>

          <button
            type="button"
            onClick={() => setActiveApp('launcher')}
            className="w-full py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'pl' ? 'Wróć do Launchera (F2 + W)' : 'Back to Launcher (F2 + W)'}</span>
          </button>
        </form>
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
                  ? 'Centralne zarządzanie ekosystemem: konta RBAC, obecność w Devus Client, wydania GitHub i dziennik audytu.'
                  : 'Central ecosystem command: RBAC accounts, Devus Client presence, GitHub releases, and audit logs.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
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

            {!authStatus.envPasscodeActive && (
              <button
                type="button"
                onClick={() => setShowChangePassword((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:border-violet-500 text-xs font-medium text-zinc-200"
              >
                <KeyRound className="w-3.5 h-3.5 text-violet-400" />
                <span>{lang === 'pl' ? 'Zmień hasło' : 'Change Password'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLockAdmin}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:border-rose-500/60 text-xs font-medium text-zinc-300"
            >
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              <span>{lang === 'pl' ? 'Zablokuj' : 'Lock'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveApp('launcher')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:border-zinc-700 text-xs font-medium text-zinc-300"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'pl' ? 'Wróć (F2+W)' : 'Back (F2+W)'}</span>
            </button>
          </div>
        </div>

        {showChangePassword && !authStatus.envPasscodeActive && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (nextPassword.trim().length < 4) {
                notifyAdmin(
                  lang === 'pl'
                    ? 'Nowe hasło musi mieć co najmniej 4 znaki.'
                    : 'New password must be at least 4 characters.',
                  'err'
                );
                return;
              }
              if (nextPassword !== nextPasswordConfirm) {
                notifyAdmin(
                  lang === 'pl' ? 'Nowe hasła nie są identyczne.' : 'New passwords do not match.',
                  'err'
                );
                return;
              }
              try {
                await devusApi.changeAdminPassword(currentPassword, nextPassword);
                setCurrentPassword('');
                setNextPassword('');
                setNextPasswordConfirm('');
                setShowChangePassword(false);
                await loadAdminOverview();
                notifyAdmin(lang === 'pl' ? 'Hasło Devus Admin zostało zmienione.' : 'Devus Admin password updated.');
              } catch (err) {
                notifyAdmin(err instanceof Error ? err.message : 'Failed to change password', 'err');
              }
            }}
            className="rounded-xl border border-violet-500/40 bg-[#0e0e16] p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'pl' ? 'Obecne hasło' : 'Current password'}
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'pl' ? 'Nowe hasło' : 'New password'}
              </label>
              <input
                type="password"
                value={nextPassword}
                onChange={(e) => setNextPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'pl' ? 'Powtórz nowe hasło' : 'Confirm new password'}
              </label>
              <input
                type="password"
                value={nextPasswordConfirm}
                onChange={(e) => setNextPasswordConfirm(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                {lang === 'pl' ? 'Zapisz hasło' : 'Save Password'}
              </button>
              <button
                type="button"
                onClick={() => setShowChangePassword(false)}
                className="px-3 py-2 rounded-lg border border-zinc-700 text-xs text-zinc-300"
              >
                {t('cancel')}
              </button>
            </div>
          </form>
        )}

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
                onClick={() => setAdminTab('users')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <img src={DEVUS_NICK_BADGE_SRC} alt="" className="w-3.5 h-3.5 object-contain" />
                  <span>{lang === 'pl' ? 'Aktywni w Devus Client' : 'Playing on Devus Client'}</span>
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{stats.onlineDevusPlayers}</p>
                <p className="mt-1 text-xs font-mono text-violet-400">Devus Nick Badge Active</p>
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
                onClick={() => setAdminTab('audit')}
                className="text-left rounded-xl border border-zinc-800 hover:border-violet-500/50 bg-[#0e0e16] p-4 transition-colors"
              >
                <p className="text-xs text-zinc-400">{lang === 'pl' ? 'Dziennik audytu' : 'Audit Events'}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{auditLogs.length}</p>
                <p className="mt-1 text-xs font-mono text-emerald-400">Devus API v1 · Nominal</p>
              </button>
            </div>

            {compatibility && (
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3">
                <h2 className="text-base font-semibold">
                  {lang === 'pl' ? 'Macierz kompatybilności komponentów' : 'Ecosystem Component Compatibility'}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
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
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= USERS & DEVUS PRESENCE ================= */}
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
                const isSelf = activeAccount?.id === acc.id;
                const isPlaying = Boolean(acc.playingOnDevusClient);

                return (
                  <div key={acc.id} className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4">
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
                            <DevusNickBadge
                              nick={acc.minecraftNick}
                              playingOnDevusClient={isPlaying}
                              size="sm"
                              nickClassName="font-semibold text-base"
                            />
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
                            MS: {acc.gamertag} · UUID: {acc.minecraftUuid} ·{' '}
                            {isPlaying
                              ? `Devus Client (${acc.activeMcVersion || '1.21.4'})`
                              : lang === 'pl'
                              ? 'Offline w grze'
                              : 'Not in-game'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-emerald-500/15 border-emerald-500/40 text-emerald-300">
                          <Gamepad2 className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'pl' ? 'Plakietka Devus: Zawsze założona' : 'Devus Badge: Always Equipped'}
                          </span>
                        </span>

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
