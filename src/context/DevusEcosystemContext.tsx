import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  devusApi,
  type CosmeticSyncPayload,
  type EcosystemStateResponse,
  type GithubReleaseCheckResponse,
} from '../services/devusApi';
import { TRANSLATIONS } from '../shared/i18n';
import type {
  ClientProfile,
  ClientSettings,
  ComponentVersionManifest,
  CosmeticCollection,
  CosmeticItem,
  DevusAccount,
  DevusModule,
  EcosystemApp,
  EcosystemNotification,
  EquippedCosmetics,
  Language,
  LauncherSettings,
  MinecraftVersionRecord,
  MultiplayerServer,
  NewsItem,
  ReleaseRecord,
  SingleplayerWorld,
} from '../shared/types';

interface EcosystemContextValue {
  loading: boolean;
  error: string | null;
  activeApp: EcosystemApp;
  setActiveApp: (app: EcosystemApp) => void;
  lang: Language;
  t: (key: string) => string;
  deviceId: string;
  compatibility: ComponentVersionManifest | null;
  accountsPublic: EcosystemStateResponse['accountsPublic'];
  activeAccount: DevusAccount | null;
  cosmeticSync: CosmeticSyncPayload | null;
  cosmetics: CosmeticItem[];
  collections: CosmeticCollection[];
  profiles: ClientProfile[];
  activeProfileId: string;
  setActiveProfileId: (id: string) => void;
  activeProfile: ClientProfile | null;
  modules: DevusModule[];
  versions: MinecraftVersionRecord[];
  liveMojangLatest: string | null;
  liveFabricLatest: string | null;
  releases: ReleaseRecord[];
  news: NewsItem[];
  notifications: EcosystemNotification[];
  launcherSettings: LauncherSettings | null;
  clientSettings: ClientSettings | null;
  worlds: SingleplayerWorld[];
  servers: MultiplayerServer[];
  clientInGame: boolean;
  setClientInGame: (v: boolean) => void;
  activeServerName: string | null;
  setActiveServerName: (s: string | null) => void;
  lastSyncBanner: string | null;
  standaloneLauncherMode: boolean;
  msOAuthConfigured: boolean;
  msOAuthRedirectUri: string;
  githubUpdateInfo: GithubReleaseCheckResponse | null;
  checkingGithubUpdate: boolean;
  applyingGithubUpdate: boolean;
  checkGithubUpdate: (repo?: string) => Promise<GithubReleaseCheckResponse | null>;
  applyGithubUpdate: (autoTriggered?: boolean) => Promise<void>;
  hydrateMicrosoftOAuthSession: () => Promise<boolean>;
  loginWithMicrosoft: (opts: {
    accountId?: string;
    minecraftNick?: string;
    gamertag?: string;
    skinPreset?: DevusAccount['skinPreset'];
    customDeviceId?: string;
  }) => Promise<void>;
  simulateNewDeviceSync: () => Promise<void>;
  logoutMicrosoft: () => Promise<void>;
  refreshAll: () => Promise<void>;
  equipCosmetic: (category: CosmeticItem['category'], cosmeticId?: string, action?: 'equip' | 'unequip' | 'favorite') => Promise<void>;
  unlockCosmetic: (cosmeticId: string) => Promise<void>;
  saveCosmeticItem: (item: Partial<CosmeticItem>) => Promise<CosmeticItem>;
  deleteCosmeticItem: (id: string) => Promise<void>;
  createCollection: (col: Partial<CosmeticCollection>) => Promise<CosmeticCollection>;
  deleteCollection: (id: string) => Promise<void>;
  saveProfile: (profile: Partial<ClientProfile>) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;
  installModrinthMod: (payload: {
    profileId?: string;
    profileIds?: string[];
    projectId?: string;
    slug?: string;
    title?: string;
    description?: string;
    iconUrl?: string;
    author?: string;
  }) => Promise<{ installedProfileCount?: number; addedDependencies?: string[] }>;
  installCustomMods: (payload: {
    profileId?: string;
    profileIds?: string[];
    mods: Array<{
      name: string;
      slug?: string;
      fileName?: string;
      version?: string;
      description?: string;
      sha256?: string;
      sizeMb?: number;
      downloadUrl?: string;
    }>;
  }) => Promise<void>;
  updateModules: (next: DevusModule[]) => Promise<void>;
  updateLauncherSettings: (patch: Partial<LauncherSettings>) => Promise<void>;
  updateClientSettings: (patch: Partial<ClientSettings>) => Promise<void>;
  runVersionAction: (id: string, action: 'install' | 'reinstall' | 'verify' | 'repair' | 'uninstall') => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  createWorld: (payload: { name: string; gameMode: string; mcVersion: string; seed?: string }) => Promise<void>;
  deleteWorld: (id: string) => Promise<void>;
  addServer: (payload: { name: string; address: string; favorite?: boolean }) => Promise<void>;
  deleteServer: (id: string) => Promise<void>;
}

const DevusContext = createContext<EcosystemContextValue | null>(null);

const UI_PREFS_KEY = 'devus_ui_prefs_v1';

export function DevusEcosystemProvider({ children }: { children: React.ReactNode }) {
  const savedPrefs = useMemo(() => {
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      return raw ? (JSON.parse(raw) as { activeApp?: EcosystemApp; activeProfileId?: string; deviceId?: string }) : {};
    } catch {
      return {};
    }
  }, []);

  const standaloneLauncherMode = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('mode') === 'launcher';
    } catch {
      return false;
    }
  }, []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeApp, setActiveAppState] = useState<EcosystemApp>(() =>
    standaloneLauncherMode ? 'launcher' : savedPrefs.activeApp || 'launcher'
  );
  const [deviceId, setDeviceId] = useState<string>(savedPrefs.deviceId || 'devus-desktop-primary');
  const [compatibility, setCompatibility] = useState<ComponentVersionManifest | null>(null);
  const [accountsPublic, setAccountsPublic] = useState<EcosystemStateResponse['accountsPublic']>([]);
  const [activeAccount, setActiveAccount] = useState<DevusAccount | null>(null);
  const [cosmeticSync, setCosmeticSync] = useState<CosmeticSyncPayload | null>(null);
  const [cosmetics, setCosmetics] = useState<CosmeticItem[]>([]);
  const [collections, setCollections] = useState<CosmeticCollection[]>([]);
  const [profiles, setProfiles] = useState<ClientProfile[]>([]);
  const [activeProfileId, setActiveProfileIdState] = useState<string>(savedPrefs.activeProfileId || 'prof-pvp');
  const [modules, setModules] = useState<DevusModule[]>([]);
  const [versions, setVersions] = useState<MinecraftVersionRecord[]>([]);
  const [liveMojangLatest, setLiveMojangLatest] = useState<string | null>(null);
  const [liveFabricLatest, setLiveFabricLatest] = useState<string | null>(null);
  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [notifications, setNotifications] = useState<EcosystemNotification[]>([]);
  const [launcherSettings, setLauncherSettings] = useState<LauncherSettings | null>(null);
  const [clientSettings, setClientSettings] = useState<ClientSettings | null>(null);
  const [worlds, setWorlds] = useState<SingleplayerWorld[]>([]);
  const [servers, setServers] = useState<MultiplayerServer[]>([]);
  const [clientInGame, setClientInGame] = useState(false);
  const [activeServerName, setActiveServerName] = useState<string | null>(null);
  const [lastSyncBanner, setLastSyncBanner] = useState<string | null>(null);
  const [msOAuthConfigured, setMsOAuthConfigured] = useState(false);
  const [msOAuthRedirectUri, setMsOAuthRedirectUri] = useState(() => `${window.location.origin}/auth/callback`);
  const [githubUpdateInfo, setGithubUpdateInfo] = useState<GithubReleaseCheckResponse | null>(null);
  const [checkingGithubUpdate, setCheckingGithubUpdate] = useState(false);
  const [applyingGithubUpdate, setApplyingGithubUpdate] = useState(false);

  const sseCleanupRef = useRef<(() => void) | null>(null);

  const persistUiPrefs = useCallback(
    (patch: Partial<{ activeApp: EcosystemApp; activeProfileId: string; deviceId: string }>) => {
      try {
        const cur = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || '{}');
        localStorage.setItem(UI_PREFS_KEY, JSON.stringify({ ...cur, ...patch }));
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const setActiveApp = useCallback(
    (app: EcosystemApp) => {
      setActiveAppState(app);
      persistUiPrefs({ activeApp: app });
    },
    [persistUiPrefs]
  );

  const setActiveProfileId = useCallback(
    (id: string) => {
      setActiveProfileIdState(id);
      persistUiPrefs({ activeProfileId: id });
    },
    [persistUiPrefs]
  );

  const applyEcosystemState = useCallback((state: EcosystemStateResponse) => {
    setCompatibility(state.compatibility);
    setAccountsPublic(state.accountsPublic);
    setActiveAccount(state.activeAccount);
    setCosmetics(state.cosmetics);
    setCollections(state.collections);
    setProfiles(state.profiles);
    setModules(state.modules);
    setVersions(state.versions);
    setReleases(state.releases);
    setNews(state.news);
    setNotifications(state.notifications);
    setLauncherSettings(state.launcherSettings);
    setClientSettings(state.clientSettings);
    setWorlds(state.worlds);
    setServers(state.servers);
  }, []);

  const attachCosmeticSyncListener = useCallback((token: string) => {
    sseCleanupRef.current?.();
    sseCleanupRef.current = devusApi.subscribeCosmeticSync(token, (evt) => {
      setCosmeticSync({
        minecraftUuid: evt.minecraftUuid,
        msAccountId: evt.msAccountId,
        ownedCosmeticIds: evt.ownedCosmeticIds,
        equippedCosmetics: evt.equippedCosmetics,
        favoriteCosmeticIds: evt.favoriteCosmeticIds,
        syncRevision: evt.syncRevision,
        lastSyncedAt: evt.lastSyncedAt,
        entitlementProof: evt.entitlementProof,
      });
      setActiveAccount((prev) =>
        prev && prev.minecraftUuid === evt.minecraftUuid
          ? {
              ...prev,
              ownedCosmeticIds: evt.ownedCosmeticIds,
              equippedCosmetics: evt.equippedCosmetics,
              favoriteCosmeticIds: evt.favoriteCosmeticIds,
            }
          : prev
      );
      if (evt.type === 'cosmetics:updated') {
        setLastSyncBanner(`UUID ${evt.minecraftUuid.slice(0, 8)}... rev #${evt.syncRevision}`);
      }
    });
  }, []);

  const loginWithMicrosoft = useCallback(
    async (opts: {
      accountId?: string;
      minecraftNick?: string;
      gamertag?: string;
      skinPreset?: DevusAccount['skinPreset'];
      customDeviceId?: string;
    }) => {
      const targetDevice = opts.customDeviceId || deviceId;
      if (opts.customDeviceId) {
        setDeviceId(opts.customDeviceId);
        persistUiPrefs({ deviceId: opts.customDeviceId });
      }
      const loginResp = await devusApi.loginMicrosoft({
        accountId: opts.accountId,
        minecraftNick: opts.minecraftNick,
        gamertag: opts.gamertag,
        skinPreset: opts.skinPreset,
        deviceId: targetDevice,
      });
      devusApi.setToken(loginResp.devusSessionToken);
      setActiveAccount(loginResp.account);
      setCosmeticSync(loginResp.cosmeticSync);
      attachCosmeticSyncListener(loginResp.devusSessionToken);

      const state = await devusApi.fetchState();
      applyEcosystemState(state);
      setLastSyncBanner(`UUID ${loginResp.account.minecraftUuid.slice(0, 8)}... rev #${loginResp.cosmeticSync.syncRevision}`);
    },
    [applyEcosystemState, attachCosmeticSyncListener, deviceId, persistUiPrefs]
  );

  const hydrateMicrosoftOAuthSession = useCallback(async (): Promise<boolean> => {
    try {
      const status = await devusApi.getMicrosoftOAuthStatus();
      setMsOAuthConfigured(status.configured);
      if (status.redirectUri) setMsOAuthRedirectUri(status.redirectUri);
      if (status.connected && status.devusSessionToken && status.account && status.cosmeticSync) {
        devusApi.setToken(status.devusSessionToken);
        setActiveAccount(status.account);
        setCosmeticSync(status.cosmeticSync);
        attachCosmeticSyncListener(status.devusSessionToken);
        const state = await devusApi.fetchState();
        applyEcosystemState(state);
        setLastSyncBanner(`UUID ${status.account.minecraftUuid.slice(0, 8)}... rev #${status.cosmeticSync.syncRevision}`);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [applyEcosystemState, attachCosmeticSyncListener]);

  const checkGithubUpdate = useCallback(async (repo?: string): Promise<GithubReleaseCheckResponse | null> => {
    try {
      setCheckingGithubUpdate(true);
      const info = await devusApi.checkGithubReleaseUpdate(repo);
      setGithubUpdateInfo(info);
      return info;
    } catch {
      return null;
    } finally {
      setCheckingGithubUpdate(false);
    }
  }, []);

  const applyGithubUpdate = useCallback(async () => {
    if (!githubUpdateInfo || !githubUpdateInfo.updateAvailable) return;
    try {
      setApplyingGithubUpdate(true);
      const res = await devusApi.applyGithubUpdate(githubUpdateInfo.latestVersion, githubUpdateInfo.releaseTag);
      setLauncherSettings(res.launcherSettings);
      setNotifications(res.notifications);
      const refreshed = await devusApi.checkGithubReleaseUpdate(githubUpdateInfo.repo);
      setGithubUpdateInfo(refreshed);
    } finally {
      setApplyingGithubUpdate(false);
    }
  }, [githubUpdateInfo]);

  const simulateNewDeviceSync = useCallback(async () => {
    if (!activeAccount) return;
    const newDevice = `devus-client-reinstall-${Math.floor(100 + Math.random() * 899)}`;
    // Clear client-side session & cosmetic state, then re-authenticate MS UUID and re-hydrate from backend
    sseCleanupRef.current?.();
    devusApi.setToken(null);
    setCosmeticSync(null);
    await new Promise((r) => setTimeout(r, 350));
    await loginWithMicrosoft({ accountId: activeAccount.id, customDeviceId: newDevice });
  }, [activeAccount, loginWithMicrosoft]);

  const logoutMicrosoft = useCallback(async () => {
    try {
      if (devusApi.getToken()) {
        await devusApi.logout();
      }
    } catch {
      // Ignore logout network error
    }
    await devusApi.logoutMicrosoftOAuth();
    sseCleanupRef.current?.();
    devusApi.setToken(null);
    setActiveAccount(null);
    setCosmeticSync(null);
    setLastSyncBanner(null);
  }, []);

  const refreshAll = useCallback(async () => {
    const state = await devusApi.fetchState();
    applyEcosystemState(state);
    if (state.activeAccount) {
      const syncData = await devusApi.fetchAccountCosmeticsByUuid(state.activeAccount.minecraftUuid);
      setCosmeticSync(syncData);
    }
  }, [applyEcosystemState]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const oauthHydrated = await hydrateMicrosoftOAuthSession();
        if (!mounted) return;
        if (!oauthHydrated) {
          // Initialize preview session with PolskiSzefDev (Owner/Admin) if no OAuth cookie is present yet
          const loginResp = await devusApi.loginMicrosoft({
            accountId: 'acc-devus-owner',
            deviceId,
          });
          if (!mounted) return;
          devusApi.setToken(loginResp.devusSessionToken);
          setCosmeticSync(loginResp.cosmeticSync);
          attachCosmeticSyncListener(loginResp.devusSessionToken);
        }

        const [state, mcVers, ghUpd] = await Promise.all([
          devusApi.fetchState(),
          devusApi.fetchMinecraftVersions().catch(() => null),
          devusApi.checkGithubReleaseUpdate().catch(() => null),
        ]);
        if (!mounted) return;
        applyEcosystemState(state);
        if (mcVers) {
          setVersions(mcVers.versions);
          setLiveMojangLatest(mcVers.liveMojangLatest);
          setLiveFabricLatest(mcVers.liveFabricLatest);
        }
        if (ghUpd) {
          setGithubUpdateInfo(ghUpd);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to initialize Devus Ecosystem');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      sseCleanupRef.current?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lang: Language = launcherSettings?.language || 'pl';
  const t = useCallback((key: string) => TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key, [lang]);

  // Keep HTML theme synced when user switches theme in Settings
  useEffect(() => {
    if (!launcherSettings) return;
    if (launcherSettings.theme === 'devus-light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  }, [launcherSettings?.theme]);

  const activeProfile = useMemo(() => {
    return profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
  }, [profiles, activeProfileId]);

  const equipCosmetic = useCallback(
    async (category: CosmeticItem['category'], cosmeticId?: string, action: 'equip' | 'unequip' | 'favorite' = 'equip') => {
      const resp = await devusApi.equipCosmetic(category, cosmeticId, action);
      setActiveAccount(resp.account);
      setCosmeticSync(resp.cosmeticSync);
    },
    []
  );

  const unlockCosmetic = useCallback(async (cosmeticId: string) => {
    const resp = await devusApi.unlockCosmetic(cosmeticId);
    setActiveAccount(resp.account);
    setCosmeticSync(resp.cosmeticSync);
    const state = await devusApi.fetchState();
    applyEcosystemState(state);
  }, [applyEcosystemState]);

  const saveCosmeticItem = useCallback(
    async (item: Partial<CosmeticItem>) => {
      const resp = await devusApi.saveCosmeticStudioItem(item);
      setCosmetics(resp.cosmetics);
      if (resp.collections) setCollections(resp.collections);
      await refreshAll();
      return resp.cosmetic;
    },
    [refreshAll]
  );

  const deleteCosmeticItem = useCallback(
    async (id: string) => {
      const resp = await devusApi.deleteCosmetic(id);
      setCosmetics(resp.cosmetics);
      if (resp.collections) setCollections(resp.collections);
      await refreshAll();
    },
    [refreshAll]
  );

  const createCollection = useCallback(
    async (col: Partial<CosmeticCollection>) => {
      const resp = await devusApi.createCollection(col);
      setCollections(resp.collections);
      if (resp.cosmetics) setCosmetics(resp.cosmetics);
      await refreshAll();
      return resp.collection;
    },
    [refreshAll]
  );

  const deleteCollection = useCallback(
    async (id: string) => {
      const resp = await devusApi.deleteCollection(id);
      setCollections(resp.collections);
      if (resp.cosmetics) setCosmetics(resp.cosmetics);
      await refreshAll();
    },
    [refreshAll]
  );

  const saveProfile = useCallback(async (profile: Partial<ClientProfile>) => {
    const resp = await devusApi.saveProfile(profile);
    setProfiles(resp.profiles);
    setActiveProfileId(resp.profile.id);
  }, [setActiveProfileId]);

  const deleteProfile = useCallback(async (id: string) => {
    const resp = await devusApi.deleteProfile(id);
    setProfiles(resp.profiles);
    if (resp.profiles[0]) setActiveProfileId(resp.profiles[0].id);
  }, [setActiveProfileId]);

  const installModrinthMod = useCallback(
    async (payload: {
      profileId?: string;
      profileIds?: string[];
      projectId?: string;
      slug?: string;
      title?: string;
      description?: string;
      iconUrl?: string;
      author?: string;
    }) => {
      const resp = await devusApi.installModrinthMod(payload);
      setProfiles(resp.profiles);
      return {
        installedProfileCount: resp.installedProfileCount,
        addedDependencies: resp.addedDependencies,
      };
    },
    []
  );

  const installCustomMods = useCallback(
    async (payload: {
      profileId?: string;
      profileIds?: string[];
      mods: Array<{
        name: string;
        slug?: string;
        fileName?: string;
        version?: string;
        description?: string;
        sha256?: string;
        sizeMb?: number;
        downloadUrl?: string;
      }>;
    }) => {
      const resp = await devusApi.installCustomMods(payload);
      setProfiles(resp.profiles);
    },
    []
  );

  const updateModules = useCallback(async (next: DevusModule[]) => {
    setModules(next);
    const resp = await devusApi.saveModules(next);
    setModules(resp.modules);
  }, []);

  const updateLauncherSettings = useCallback(async (patch: Partial<LauncherSettings>) => {
    const resp = await devusApi.saveLauncherSettings(patch);
    setLauncherSettings(resp.launcherSettings);
  }, []);

  const updateClientSettings = useCallback(async (patch: Partial<ClientSettings>) => {
    const resp = await devusApi.saveClientSettings(patch);
    setClientSettings(resp.clientSettings);
  }, []);

  const runVersionAction = useCallback(
    async (id: string, action: 'install' | 'reinstall' | 'verify' | 'repair' | 'uninstall') => {
      const resp = await devusApi.runVersionAction(id, action);
      setVersions(resp.versions);
    },
    []
  );

  const markNotificationsRead = useCallback(async () => {
    const resp = await devusApi.markAllNotificationsRead();
    setNotifications(resp.notifications);
  }, []);

  const createWorld = useCallback(async (payload: { name: string; gameMode: string; mcVersion: string; seed?: string }) => {
    const resp = await devusApi.createWorld(payload);
    setWorlds(resp.worlds);
  }, []);

  const deleteWorld = useCallback(async (id: string) => {
    const resp = await devusApi.deleteWorld(id);
    setWorlds(resp.worlds);
  }, []);

  const addServer = useCallback(async (payload: { name: string; address: string; favorite?: boolean }) => {
    const resp = await devusApi.addServer(payload);
    setServers(resp.servers);
  }, []);

  const deleteServer = useCallback(async (id: string) => {
    const resp = await devusApi.deleteServer(id);
    setServers(resp.servers);
  }, []);

  const value: EcosystemContextValue = {
    loading,
    error,
    activeApp,
    setActiveApp,
    lang,
    t,
    deviceId,
    compatibility,
    accountsPublic,
    activeAccount,
    cosmeticSync,
    cosmetics,
    collections,
    profiles,
    activeProfileId,
    setActiveProfileId,
    activeProfile,
    modules,
    versions,
    liveMojangLatest,
    liveFabricLatest,
    releases,
    news,
    notifications,
    launcherSettings,
    clientSettings,
    worlds,
    servers,
    clientInGame,
    setClientInGame,
    activeServerName,
    setActiveServerName,
    lastSyncBanner,
    standaloneLauncherMode,
    msOAuthConfigured,
    msOAuthRedirectUri,
    githubUpdateInfo,
    checkingGithubUpdate,
    applyingGithubUpdate,
    checkGithubUpdate,
    applyGithubUpdate,
    hydrateMicrosoftOAuthSession,
    loginWithMicrosoft,
    simulateNewDeviceSync,
    logoutMicrosoft,
    refreshAll,
    equipCosmetic,
    unlockCosmetic,
    saveCosmeticItem,
    deleteCosmeticItem,
    createCollection,
    deleteCollection,
    saveProfile,
    deleteProfile,
    installModrinthMod,
    installCustomMods,
    updateModules,
    updateLauncherSettings,
    updateClientSettings,
    runVersionAction,
    markNotificationsRead,
    createWorld,
    deleteWorld,
    addServer,
    deleteServer,
  };

  return <DevusContext.Provider value={value}>{children}</DevusContext.Provider>;
}

export function useDevusEcosystem(): EcosystemContextValue {
  const ctx = useContext(DevusContext);
  if (!ctx) {
    throw new Error('useDevusEcosystem must be used inside DevusEcosystemProvider');
  }
  return ctx;
}
