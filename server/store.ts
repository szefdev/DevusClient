import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  ALL_DEVUS_MODULES,
  DEFAULT_MODS,
  INITIAL_SERVERS,
  INITIAL_VERSIONS,
  INITIAL_WORLDS,
} from '../src/shared/catalog';
import type {
  AdminRole,
  AuditLogEntry,
  ClientProfile,
  ClientSettings,
  ComponentVersionManifest,
  DevusAccount,
  DevusModule,
  LauncherSettings,
  MinecraftVersionRecord,
  MultiplayerServer,
  NewsItem,
  ReleaseRecord,
  SingleplayerWorld,
} from '../src/shared/types';

export interface DevusDatabase {
  accounts: DevusAccount[];
  profiles: ClientProfile[];
  modules: DevusModule[];
  versions: MinecraftVersionRecord[];
  releases: ReleaseRecord[];
  news: NewsItem[];
  auditLogs: AuditLogEntry[];
  launcherSettings: LauncherSettings;
  clientSettings: ClientSettings;
  worlds: SingleplayerWorld[];
  servers: MultiplayerServer[];
  adminAuth?: {
    passwordHash: string;
    updatedAt: string;
  };
  stats: {
    totalDownloads: number;
  };
}

function getDataDir(): string {
  return process.env.DEVUS_DATA_DIR
    ? path.resolve(process.env.DEVUS_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
}

function getDbFile(): string {
  return path.join(getDataDir(), 'devus-ecosystem.json');
}

const SEED_ACCOUNTS: DevusAccount[] = [
  {
    id: 'acc-devus-owner',
    msAccountId: 'msa-9f8e7d6c-devus-0001',
    gamertag: 'PolskiSzefDev',
    minecraftNick: 'PolskiSzefDev',
    minecraftUuid: '8667ba71b85a4004af54457a9734eed7',
    xboxXuid: '2535418829104411',
    ownsJavaEdition: true,
    skinPreset: 'obsidian',
    skinAccentHex: '#9333ea',
    role: 'Owner',
    blocked: false,
    playingOnDevusClient: true,
    createdAt: '2026-11-15T10:00:00Z',
    lastLoginAt: '2026-12-16T07:55:00Z',
  },
  {
    id: 'acc-ms-player',
    msAccountId: 'msa-4b21a09c-player-0002',
    gamertag: 'AmethystPlayer',
    minecraftNick: 'AmethystPvP',
    minecraftUuid: '069a79f444e94726a5befca90e38aaf5',
    xboxXuid: '2535499120311002',
    ownsJavaEdition: true,
    skinPreset: 'amethyst',
    skinAccentHex: '#c084fc',
    role: 'Player',
    blocked: false,
    playingOnDevusClient: true,
    createdAt: '2026-12-02T14:20:00Z',
    lastLoginAt: '2026-12-15T19:10:00Z',
  },
];

function createSeedDatabase(): DevusDatabase {
  return {
    accounts: SEED_ACCOUNTS,
    profiles: [
      {
        id: 'prof-pvp',
        name: 'Devus PvP',
        kind: 'PvP',
        accountId: 'acc-devus-owner',
        minecraftVersion: '1.21.4',
        fabricLoaderVersion: '0.16.10',
        gameDir: '~/devus/profiles/devus-pvp',
        ramMb: 4096,
        javaPath: '/usr/lib/jvm/temurin-21/bin/java',
        jvmArgs: '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200',
        cloudSync: true,
        mods: DEFAULT_MODS,
        activeModuleIds: ALL_DEVUS_MODULES.filter((m) => m.enabled).map((m) => m.id),
        moduleOverrides: {},
        updatedAt: '2026-12-16T07:50:00Z',
      },
      {
        id: 'prof-survival',
        name: 'Devus Survival',
        kind: 'Survival',
        accountId: 'acc-devus-owner',
        minecraftVersion: '1.21.5',
        fabricLoaderVersion: '0.16.12',
        gameDir: '~/devus/profiles/devus-survival',
        ramMb: 6144,
        javaPath: '/usr/lib/jvm/temurin-21/bin/java',
        jvmArgs: '-XX:+UseZGC -XX:+ZGenerational',
        cloudSync: true,
        mods: DEFAULT_MODS.map((m) => ({ ...m, mcVersion: '1.21.5', enabled: m.slug === 'iris' ? true : m.enabled })),
        activeModuleIds: ['cam-zoom', 'hud-fps', 'hud-coords', 'vis-fullbright', 'wld-waypoints', 'wld-death-coords'],
        moduleOverrides: {},
        updatedAt: '2026-12-15T18:30:00Z',
      },
      {
        id: 'prof-performance',
        name: 'Devus Performance',
        kind: 'Performance',
        accountId: 'acc-devus-owner',
        minecraftVersion: '26.1',
        fabricLoaderVersion: '0.18.0',
        gameDir: '~/devus/profiles/devus-perf',
        ramMb: 8192,
        javaPath: '/usr/lib/jvm/temurin-25/bin/java',
        jvmArgs: '-XX:+UseG1GC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40',
        cloudSync: false,
        mods: DEFAULT_MODS.filter((m) => m.slug !== 'iris').map((m) => ({ ...m, mcVersion: '26.1' })),
        activeModuleIds: ['hud-fps', 'perf-fps-opt', 'perf-mem', 'perf-animations', 'perf-hud'],
        moduleOverrides: {},
        updatedAt: '2026-12-14T12:15:00Z',
      },
      {
        id: 'prof-vanilla',
        name: 'Devus Vanilla+',
        kind: 'Vanilla',
        accountId: 'acc-ms-player',
        minecraftVersion: '1.21.4',
        fabricLoaderVersion: '0.16.10',
        gameDir: '~/devus/profiles/devus-vanilla',
        ramMb: 4096,
        javaPath: '/usr/lib/jvm/temurin-21/bin/java',
        jvmArgs: '-XX:+UseG1GC',
        cloudSync: true,
        mods: DEFAULT_MODS.slice(0, 3),
        activeModuleIds: ['cam-zoom', 'hud-fps', 'hud-coords', 'mov-toggle-sprint'],
        moduleOverrides: {},
        updatedAt: '2026-12-13T16:00:00Z',
      },
    ],
    modules: ALL_DEVUS_MODULES,
    versions: INITIAL_VERSIONS,
    releases: [
      {
        id: 'rel-client-100',
        component: 'Client',
        version: '1.0.0',
        channel: 'Stable',
        changelogPl: 'Premiera Devus Client 1.0.0: pełny ekosystem Fabric 1.21.4–26.2, 80+ modułów, edytor HUD, plakietka nicku Devus i Discord RPC.',
        changelogEn: 'Devus Client 1.0.0 release: Fabric 1.21.4–26.2 runtime, 80+ modules, HUD Editor, Devus Nick Badge, and Discord RPC.',
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        signatureVerified: true,
        githubTag: 'client-v1.0.0',
        platforms: ['Windows EXE', 'Windows MSI', 'Linux AppImage', 'Linux DEB', 'macOS DMG'],
        downloads: 18420,
        rolledBack: false,
        publishedBy: 'PolskiSzefDev',
        publishedAt: '2026-12-15T12:00:00Z',
      },
      {
        id: 'rel-launcher-100',
        component: 'Launcher',
        version: '1.0.0',
        channel: 'Stable',
        changelogPl: 'Devus Launcher 1.0.0 z natywnym logowaniem Microsoft OAuth, instalatorem Fabric i weryfikacją SHA-256.',
        changelogEn: 'Devus Launcher 1.0.0 featuring Microsoft OAuth, Fabric installer, and SHA-256 integrity checks.',
        sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
        signatureVerified: true,
        githubTag: 'launcher-v1.0.0',
        platforms: ['Windows EXE', 'Windows MSI', 'Linux AppImage', 'Linux DEB', 'macOS DMG'],
        downloads: 21950,
        rolledBack: false,
        publishedBy: 'PolskiSzefDev',
        publishedAt: '2026-12-14T09:30:00Z',
      },
      {
        id: 'rel-client-110-beta',
        component: 'Client',
        version: '1.1.0-beta.2',
        channel: 'Beta',
        changelogPl: 'Eksperymentalne wsparcie Minecraft 26.3 oraz ikona Devus Client obok nicku w grze.',
        changelogEn: 'Experimental Minecraft 26.3 support and in-game Devus Client nick badge indicator.',
        sha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
        signatureVerified: true,
        githubTag: 'client-v1.1.0-beta.2',
        platforms: ['Windows EXE', 'Linux AppImage', 'macOS DMG'],
        downloads: 2390,
        rolledBack: false,
        publishedBy: 'PolskiSzefDev',
        publishedAt: '2026-12-16T06:10:00Z',
      },
    ],
    news: [
      {
        id: 'news-launch-100',
        titlePl: 'Premiera Devus Client 1.0.0 Ultimate',
        titleEn: 'Devus Client 1.0.0 Ultimate Launch',
        summaryPl: 'Pełny ekosystem Minecraft Fabric jest już dostępny na Windows, Linux i macOS. Każdy gracz uruchomiony z Devus Client otrzymuje dedykowaną plakietkę Devus obok nicku.',
        summaryEn: 'The complete Minecraft Fabric ecosystem is now live on Windows, Linux, and macOS. Players on Devus Client display the signature Devus emblem beside their nickname.',
        category: 'Update',
        imageUrl: '/src/assets/images/devus_news_update_1797436965989.jpg',
        publishedAt: '2026-12-16',
        author: 'Devus Studio',
      },
      {
        id: 'news-mc-26',
        titlePl: 'Wsparcie Minecraft 26.1 – 26.2 oraz testy 26.3',
        titleEn: 'Minecraft 26.1 – 26.2 Support & 26.3 Beta',
        summaryPl: 'Zaktualizowaliśmy manifesty Fabric Loader oraz automatyczne pobieranie Java 25 dla najnowszych wydań 26.x.',
        summaryEn: 'Updated Fabric Loader manifests and automated Java 25 runtime provisioning for the 26.x release line.',
        category: 'Minecraft',
        imageUrl: '/src/assets/images/devus_launcher_hero_1797436964060.jpg',
        publishedAt: '2026-12-14',
        author: 'Devus Engineering',
      },
    ],
    auditLogs: [
      {
        id: 'aud-1',
        actorNick: 'PolskiSzefDev',
        actorRole: 'Owner',
        action: 'RELEASE_PUBLISHED',
        target: 'client-v1.0.0',
        details: 'Published Stable release 1.0.0 across Windows, Linux, and macOS with SHA-256 verification.',
        timestamp: '2026-12-15T12:00:00Z',
      },
    ],
    launcherSettings: {
      javaPath: '/usr/lib/jvm/temurin-21/bin/java',
      autoDetectJava: true,
      autoDownloadJava: true,
      defaultRamMb: 4096,
      jvmPreset: 'G1GC-LowLatency',
      customJvmArgs: '-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions',
      minecraftDir: '~/devus/profiles',
      autoUpdates: true,
      autoIntegrityCheck: true,
      updateChannel: 'Stable',
      githubRepo: process.env.DEVUS_GITHUB_REPO || '',
      installedLauncherVersion: process.env.DEVUS_APP_VERSION?.trim() || '1.0.0',
      language: 'pl',
      theme: 'devus-obsidian',
      launchOnStartup: false,
      minimizeOnLaunch: true,
      debugMode: false,
    },
    clientSettings: {
      guiScale: 2,
      uiAnimation: true,
      blurEnabled: true,
      menuBackground: 'obsidian-citadel',
      accentColor: '#9333ea',
      interfaceSounds: true,
      fontFamily: 'Outfit',
      hudGlobalScale: 1.0,
      hudGlobalOpacity: 0.88,
      showDevusNickBadge: true,
      showBadgeInTabList: true,
      showBadgeInChat: true,
      serverJoinAnimation: 'obsidian-warp',
      discordRpcEnabled: true,
      discordHideNick: false,
      discordHideServer: false,
    },
    worlds: INITIAL_WORLDS,
    servers: INITIAL_SERVERS,
    stats: {
      totalDownloads: 42760,
    },
  };
}

let cachedDb: DevusDatabase | null = null;

export function loadDatabase(): DevusDatabase {
  if (cachedDb) {
    return cachedDb;
  }
  try {
    const dbFile = getDbFile();
    if (fs.existsSync(dbFile)) {
      const raw = fs.readFileSync(dbFile, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, unknown> & Partial<DevusDatabase>;

      // Strip removed cosmetics & notifications collections if present in older DB snapshots
      delete parsed.cosmetics;
      delete parsed.collections;
      delete parsed.cosmeticBindingsByUuid;
      delete parsed.notifications;

      const rawAccounts = Array.isArray(parsed.accounts)
        ? (parsed.accounts as unknown as Array<Record<string, unknown>>)
        : [];
      const sanitizedAccounts: DevusAccount[] = rawAccounts
        .filter((a) => a.id !== 'acc-cosmetics-mgr')
        .map((a) => {
          const clean = { ...a } as Record<string, unknown>;
          delete clean.ownedCosmeticIds;
          delete clean.equippedCosmetics;
          delete clean.favoriteCosmeticIds;

          if (clean.id === 'acc-devus-owner' && clean.minecraftNick === 'DevusKacper') {
            const hasPolskiSzef = rawAccounts.some(
              (other) => String(other.minecraftNick || '').toLowerCase() === 'polskiszefdev'
            );
            if (!hasPolskiSzef) {
              clean.minecraftNick = 'PolskiSzefDev';
              clean.gamertag = 'PolskiSzefDev';
            }
          }
          if (String(clean.minecraftNick || '').toLowerCase() === 'polskiszefdev') {
            clean.role = 'Owner';
            clean.blocked = false;
          } else if (clean.role === 'Cosmetics Manager') {
            clean.role = 'Developer';
          }
          // Plakietka Devus Client jest zawsze założona i nie można jej zdjąć
          clean.playingOnDevusClient = true;
          return clean as unknown as DevusAccount;
        });

      const db = parsed as unknown as DevusDatabase;
      db.accounts = sanitizedAccounts.length > 0 ? sanitizedAccounts : [...SEED_ACCOUNTS];

      if (Array.isArray(db.news)) {
        db.news = db.news.filter((n) => (n as { category?: string }).category !== 'Cosmetics');
      }
      if (Array.isArray(db.releases)) {
        db.releases = db.releases.filter((r) => (r as { component?: string }).component !== 'CosmeticsStudio');
      }

      const rawLs = (db.launcherSettings || {}) as unknown as Record<string, unknown>;
      delete rawLs.notificationsEnabled;
      if (typeof db.launcherSettings.githubRepo !== 'string') {
        db.launcherSettings.githubRepo = process.env.DEVUS_GITHUB_REPO || '';
      }
      if (process.env.DEVUS_APP_VERSION?.trim()) {
        db.launcherSettings.installedLauncherVersion = process.env.DEVUS_APP_VERSION.trim();
      } else if (!db.launcherSettings.installedLauncherVersion) {
        db.launcherSettings.installedLauncherVersion = '1.0.0';
      }
      const legacySeedServerIds = new Set(['srv-devus-eu', 'srv-hypixel', 'srv-minemen', 'srv-vanilla-smp']);
      db.servers = Array.isArray(db.servers)
        ? db.servers.filter((s) => !legacySeedServerIds.has(s.id))
        : [];
      if (
        !db.launcherSettings.minecraftDir ||
        db.launcherSettings.minecraftDir === '~/.devus/minecraft'
      ) {
        db.launcherSettings.minecraftDir = '~/devus/profiles';
      }

      // Normalize clientSettings and enforce permanent Devus Nick Badge
      const rawCs = (db.clientSettings || {}) as unknown as Record<string, unknown>;
      delete rawCs.showCosmetics;
      delete rawCs.showAuras;
      delete rawCs.showCapes;
      delete rawCs.showHats;
      delete rawCs.showParticles;
      delete rawCs.hideOtherPlayersCosmetics;
      delete rawCs.moduleNotifications;
      db.clientSettings = {
        ...createSeedDatabase().clientSettings,
        ...(rawCs as Partial<ClientSettings>),
        showDevusNickBadge: true,
        showBadgeInTabList: true,
        showBadgeInChat: true,
        serverJoinAnimation:
          rawCs.serverJoinAnimation === 'quantum-portal' ||
          rawCs.serverJoinAnimation === 'cyber-grid' ||
          rawCs.serverJoinAnimation === 'obsidian-warp'
            ? rawCs.serverJoinAnimation
            : 'obsidian-warp',
      };

      const iasMod = DEFAULT_MODS.find((m) => m.id === 'mod-ias');
      for (const prof of db.profiles) {
        if (!prof.gameDir || prof.gameDir === '~/.devus/minecraft') {
          const slug =
            prof.name
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, '-')
              .replace(/^-+|-+$/g, '') || 'default';
          prof.gameDir = `~/devus/profiles/${slug}`;
        } else if (prof.gameDir.startsWith('~/.devus/instances/')) {
          prof.gameDir = prof.gameDir.replace('~/.devus/instances/', '~/devus/profiles/');
        }
        if (iasMod && !prof.mods.some((m) => m.id === 'mod-ias' || m.slug === 'in-game-account-switcher')) {
          prof.mods.splice(2, 0, { ...iasMod, mcVersion: prof.minecraftVersion });
        }
      }

      if (!Array.isArray(db.versions) || db.versions.length === 0) {
        db.versions = [...INITIAL_VERSIONS];
      } else {
        for (const seedVer of INITIAL_VERSIONS) {
          const existingVer = db.versions.find((v) => v.id === seedVer.id);
          if (!existingVer) {
            db.versions.push({ ...seedVer });
          } else {
            existingVer.recommendedFabric = seedVer.recommendedFabric;
            existingVer.recommendedJava = seedVer.recommendedJava;
            if (seedVer.id === '26.3' && existingVer.releaseType === 'upcoming') {
              existingVer.releaseType = seedVer.releaseType;
              existingVer.devusBuildReady = seedVer.devusBuildReady;
            }
          }
        }
      }

      cachedDb = db;
      return cachedDb;
    }
  } catch {
    // Fallback to clean seed if file is corrupted
  }
  cachedDb = createSeedDatabase();
  saveDatabase(cachedDb);
  return cachedDb;
}

export function saveDatabase(db: DevusDatabase): void {
  cachedDb = db;
  const dataDir = getDataDir();
  const dbFile = getDbFile();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const tmpFile = `${dbFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, dbFile);
}

export function getCompatibilityManifest(): ComponentVersionManifest {
  return {
    launcher: '1.0.0',
    client: '1.0.0',
    backendApi: '1.0',
    admin: '1.0.0',
    compatible: true,
    minimumSupportedLauncher: '1.0.0',
    checkedAt: new Date().toISOString(),
  };
}

export function recordAuditLog(
  db: DevusDatabase,
  actorNick: string,
  actorRole: AdminRole,
  action: string,
  target: string,
  details: string
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    actorNick,
    actorRole,
    action,
    target,
    details,
    timestamp: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 250) {
    db.auditLogs = db.auditLogs.slice(0, 250);
  }
  return entry;
}
