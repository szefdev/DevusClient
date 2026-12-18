import type {
  AdminRole,
  ClientProfile,
  ClientSettings,
  ComponentVersionManifest,
  CosmeticCollection,
  CosmeticItem,
  DevusAccount,
  DevusModule,
  EcosystemNotification,
  EquippedCosmetics,
  LauncherSettings,
  MinecraftVersionRecord,
  MultiplayerServer,
  NewsItem,
  ReleaseRecord,
  SingleplayerWorld,
  UpdateChannel,
} from '../shared/types';

export interface CosmeticSyncPayload {
  minecraftUuid: string;
  msAccountId: string;
  ownedCosmeticIds: string[];
  equippedCosmetics: EquippedCosmetics;
  favoriteCosmeticIds: string[];
  syncRevision: number;
  lastSyncedAt: string;
  boundDeviceIds?: string[];
  entitlementProof: string | null;
}

export interface EcosystemStateResponse {
  compatibility: ComponentVersionManifest;
  accountsPublic: Array<{
    id: string;
    msAccountId: string;
    gamertag: string;
    minecraftNick: string;
    minecraftUuid: string;
    skinPreset: DevusAccount['skinPreset'];
    skinAccentHex: string;
    role: AdminRole;
    blocked: boolean;
    lastLoginAt: string;
  }>;
  activeAccount: DevusAccount | null;
  cosmetics: CosmeticItem[];
  collections: CosmeticCollection[];
  profiles: ClientProfile[];
  modules: DevusModule[];
  versions: MinecraftVersionRecord[];
  releases: ReleaseRecord[];
  news: NewsItem[];
  notifications: EcosystemNotification[];
  launcherSettings: LauncherSettings;
  clientSettings: ClientSettings;
  worlds: SingleplayerWorld[];
  servers: MultiplayerServer[];
}

export interface MicrosoftLoginResponse {
  devusSessionToken: string;
  authPipeline: {
    microsoftOAuth: string;
    xboxLive: string;
    xstsToken: string;
    minecraftServices: string;
    javaEditionOwnership: boolean;
  };
  account: DevusAccount;
  cosmeticSync: CosmeticSyncPayload;
}

export interface MicrosoftOAuthStatusResponse {
  connected: boolean;
  configured: boolean;
  redirectUri: string;
  devusSessionToken?: string;
  account?: DevusAccount;
  cosmeticSync?: CosmeticSyncPayload;
}

export interface GithubReleaseCheckResponse {
  repo: string;
  channel: UpdateChannel;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  source: 'github' | 'devus-registry';
  releaseTag: string;
  releaseName: string;
  changelog: string;
  publishedAt: string;
  downloadUrl: string;
  assets: Array<{ name: string; url: string; size: number }>;
}

class DevusApiClient {
  private bearerToken: string | null = null;
  private eventSource: EventSource | null = null;

  setToken(token: string | null) {
    this.bearerToken = token;
  }

  getToken(): string | null {
    return this.bearerToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.bearerToken) {
      headers.Authorization = `Bearer ${this.bearerToken}`;
    }
    const resp = await fetch(path, { ...init, headers });
    const text = await resp.text();
    const data = text ? JSON.parse(text) : {};
    if (!resp.ok) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    return data as T;
  }

  fetchState(): Promise<EcosystemStateResponse> {
    return this.request('/api/v1/ecosystem/state');
  }

  loginMicrosoft(payload: {
    accountId?: string;
    minecraftNick?: string;
    gamertag?: string;
    skinPreset?: DevusAccount['skinPreset'];
    deviceId?: string;
  }): Promise<MicrosoftLoginResponse> {
    return this.request('/api/v1/auth/microsoft/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  refreshSession(): Promise<{ account: DevusAccount; cosmeticSync: CosmeticSyncPayload }> {
    return this.request('/api/v1/auth/session/refresh', { method: 'POST' });
  }

  logout(): Promise<{ success: boolean }> {
    return this.request('/api/v1/auth/logout', { method: 'POST' });
  }

  async getMicrosoftOAuthUrl(deviceId: string): Promise<{ configured: boolean; url?: string; redirectUri: string; error?: string }> {
    const resp = await fetch(`/api/auth/microsoft/url?deviceId=${encodeURIComponent(deviceId)}`, {
      credentials: 'include',
    });
    return resp.json();
  }

  async getMicrosoftOAuthStatus(): Promise<MicrosoftOAuthStatusResponse> {
    const resp = await fetch('/api/auth/microsoft/status', { credentials: 'include' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
  }

  async logoutMicrosoftOAuth(): Promise<void> {
    await fetch('/api/auth/microsoft/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
  }

  checkGithubReleaseUpdate(repo?: string): Promise<GithubReleaseCheckResponse> {
    const qs = repo ? `?repo=${encodeURIComponent(repo)}` : '';
    return this.request(`/api/v1/updates/github/check${qs}`);
  }

  applyGithubUpdate(targetVersion: string, releaseTag?: string): Promise<{
    appliedVersion: string;
    launcherSettings: LauncherSettings;
    notifications: EcosystemNotification[];
  }> {
    return this.request('/api/v1/updates/github/apply', {
      method: 'POST',
      body: JSON.stringify({ targetVersion, releaseTag }),
    });
  }

  fetchAccountCosmeticsByUuid(minecraftUuid: string): Promise<CosmeticSyncPayload & { bound: boolean }> {
    return this.request(`/api/v1/cosmetics/account/${encodeURIComponent(minecraftUuid)}`);
  }

  equipCosmetic(
    category: CosmeticItem['category'],
    cosmeticId: string | undefined,
    action: 'equip' | 'unequip' | 'favorite' = 'equip'
  ): Promise<{ account: DevusAccount; cosmeticSync: CosmeticSyncPayload }> {
    return this.request('/api/v1/cosmetics/account/equip', {
      method: 'POST',
      body: JSON.stringify({ category, cosmeticId, action }),
    });
  }

  unlockCosmetic(cosmeticId: string): Promise<{ account: DevusAccount; cosmeticSync: CosmeticSyncPayload }> {
    return this.request('/api/v1/cosmetics/account/unlock', {
      method: 'POST',
      body: JSON.stringify({ cosmeticId }),
    });
  }

  saveCosmeticStudioItem(
    item: Partial<CosmeticItem>
  ): Promise<{ cosmetic: CosmeticItem; cosmetics: CosmeticItem[]; collections?: CosmeticCollection[] }> {
    return this.request('/api/v1/cosmetics', {
      method: 'POST',
      body: JSON.stringify(item),
    });
  }

  deleteCosmetic(id: string): Promise<{ cosmetics: CosmeticItem[]; collections?: CosmeticCollection[] }> {
    return this.request(`/api/v1/cosmetics/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  createCollection(
    payload: Partial<CosmeticCollection>
  ): Promise<{ collection: CosmeticCollection; collections: CosmeticCollection[]; cosmetics?: CosmeticItem[] }> {
    return this.request('/api/v1/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  deleteCollection(id: string): Promise<{ collections: CosmeticCollection[]; cosmetics?: CosmeticItem[] }> {
    return this.request(`/api/v1/collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  saveProfile(profile: Partial<ClientProfile>): Promise<{ profile: ClientProfile; profiles: ClientProfile[] }> {
    return this.request('/api/v1/profiles', {
      method: 'POST',
      body: JSON.stringify(profile),
    });
  }

  deleteProfile(id: string): Promise<{ profiles: ClientProfile[] }> {
    return this.request(`/api/v1/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  searchModrinthMods(
    q: string,
    mcVersion?: string,
    sort?: 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated'
  ): Promise<{
    mods: Array<{
      projectId: string;
      slug: string;
      title: string;
      description: string;
      downloads: number;
      iconUrl: string;
      author: string;
      categories: string[];
      versions?: string[];
      latestVersion: string;
    }>;
  }> {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (mcVersion) params.set('mcVersion', mcVersion);
    if (sort) params.set('sort', sort);
    return this.request(`/api/v1/mods/modrinth/search?${params.toString()}`);
  }

  installModrinthMod(payload: {
    profileId?: string;
    profileIds?: string[];
    projectId?: string;
    slug?: string;
    title?: string;
    description?: string;
    iconUrl?: string;
    author?: string;
  }): Promise<{
    profile: ClientProfile;
    profiles: ClientProfile[];
    installedProfileCount?: number;
    addedDependencies?: string[];
  }> {
    return this.request('/api/v1/mods/modrinth/install', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  installCustomMods(payload: {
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
  }): Promise<{ profile: ClientProfile; profiles: ClientProfile[] }> {
    return this.request('/api/v1/mods/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  saveModules(modules: DevusModule[]): Promise<{ modules: DevusModule[] }> {
    return this.request('/api/v1/modules', {
      method: 'PUT',
      body: JSON.stringify({ modules }),
    });
  }

  saveLauncherSettings(settings: Partial<LauncherSettings>): Promise<{ launcherSettings: LauncherSettings }> {
    return this.request('/api/v1/settings/launcher', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  saveClientSettings(settings: Partial<ClientSettings>): Promise<{ clientSettings: ClientSettings }> {
    return this.request('/api/v1/settings/client', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  fetchMinecraftVersions(): Promise<{
    versions: MinecraftVersionRecord[];
    liveMojangLatest: string | null;
    liveFabricLatest: string | null;
  }> {
    return this.request('/api/v1/versions/minecraft');
  }

  runVersionAction(
    id: string,
    action: 'install' | 'reinstall' | 'verify' | 'repair' | 'uninstall'
  ): Promise<{ version: MinecraftVersionRecord; versions: MinecraftVersionRecord[] }> {
    return this.request(`/api/v1/versions/${encodeURIComponent(id)}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  }

  markAllNotificationsRead(): Promise<{ notifications: EcosystemNotification[] }> {
    return this.request('/api/v1/notifications/read-all', { method: 'POST' });
  }

  createWorld(payload: { name: string; gameMode: string; mcVersion: string; seed?: string }): Promise<{ worlds: SingleplayerWorld[] }> {
    return this.request('/api/v1/worlds', { method: 'POST', body: JSON.stringify(payload) });
  }

  deleteWorld(id: string): Promise<{ worlds: SingleplayerWorld[] }> {
    return this.request(`/api/v1/worlds/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  addServer(payload: { name: string; address: string; favorite?: boolean }): Promise<{ servers: MultiplayerServer[] }> {
    return this.request('/api/v1/servers', { method: 'POST', body: JSON.stringify(payload) });
  }

  deleteServer(id: string): Promise<{ servers: MultiplayerServer[] }> {
    return this.request(`/api/v1/servers/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  fetchAdminOverview(): Promise<{
    stats: {
      totalUsers: number;
      activeUsers: number;
      totalDownloads: number;
      publishedCosmetics: number;
      totalCosmetics: number;
      totalReleases: number;
      sseListeners: number;
    };
    accounts: DevusAccount[];
    cosmetics: CosmeticItem[];
    collections: CosmeticCollection[];
    auditLogs: Array<{
      id: string;
      actorNick: string;
      actorRole: AdminRole;
      action: string;
      target: string;
      details: string;
      timestamp: string;
    }>;
    releases: ReleaseRecord[];
    versions: MinecraftVersionRecord[];
  }> {
    return this.request('/api/v1/admin/overview');
  }

  adminCreateUser(payload: {
    minecraftNick: string;
    gamertag?: string;
    role?: AdminRole;
    skinPreset?: DevusAccount['skinPreset'];
  }): Promise<{ account: DevusAccount; accounts: DevusAccount[]; auditLogs: unknown[] }> {
    return this.request('/api/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  adminDeleteUser(accountId: string): Promise<{ accounts: DevusAccount[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
    });
  }

  adminGrantOrRevokeCosmetic(
    accountId: string,
    cosmeticId: string,
    action: 'grant' | 'revoke'
  ): Promise<{ accounts: DevusAccount[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(accountId)}/cosmetics`, {
      method: 'POST',
      body: JSON.stringify({ cosmeticId, action }),
    });
  }

  adminUpdateUser(
    accountId: string,
    payload: { role?: AdminRole; blocked?: boolean; blockReason?: string }
  ): Promise<{ accounts: DevusAccount[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(accountId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  adminPublishRelease(payload: {
    component: ReleaseRecord['component'];
    version: string;
    channel: UpdateChannel;
    changelogPl: string;
    changelogEn: string;
  }): Promise<{ releases: ReleaseRecord[]; auditLogs: unknown[] }> {
    return this.request('/api/v1/admin/releases', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  adminToggleRollback(releaseId: string): Promise<{ releases: ReleaseRecord[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/releases/${encodeURIComponent(releaseId)}/rollback`, {
      method: 'POST',
    });
  }

  adminDeleteRelease(releaseId: string): Promise<{ releases: ReleaseRecord[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/releases/${encodeURIComponent(releaseId)}`, {
      method: 'DELETE',
    });
  }

  adminToggleVersionReady(versionId: string): Promise<{ versions: MinecraftVersionRecord[]; auditLogs: unknown[] }> {
    return this.request(`/api/v1/admin/versions/${encodeURIComponent(versionId)}/toggle-ready`, {
      method: 'POST',
    });
  }

  /**
   * Client-side SSE listener for account-bound cosmetics sync.
   * Automatically receives updates when cosmetics are modified on another device or granted in Devus Admin.
   */
  subscribeCosmeticSync(
    token: string,
    onEvent: (event: CosmeticSyncPayload & { type: string; reason?: string }) => void
  ): () => void {
    this.disconnectCosmeticSync();
    const es = new EventSource(`/api/v1/cosmetics/sync/stream?token=${encodeURIComponent(token)}`);
    this.eventSource = es;
    es.addEventListener('cosmetics_sync', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        onEvent(parsed);
      } catch {
        // Ignore malformed frame
      }
    });
    return () => {
      this.disconnectCosmeticSync();
    };
  }

  disconnectCosmeticSync() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }
}

export const devusApi = new DevusApiClient();
