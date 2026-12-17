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
} from '../src/shared/types';

export interface AccountCosmeticEntitlement {
  minecraftUuid: string;
  msAccountId: string;
  ownedCosmeticIds: string[];
  equippedCosmetics: EquippedCosmetics;
  favoriteCosmeticIds: string[];
  syncRevision: number;
  lastSyncedAt: string;
  boundDeviceIds: string[];
}

export interface DevusDatabase {
  accounts: DevusAccount[];
  cosmeticBindingsByUuid: Record<string, AccountCosmeticEntitlement>;
  cosmetics: CosmeticItem[];
  collections: CosmeticCollection[];
  profiles: ClientProfile[];
  modules: DevusModule[];
  versions: MinecraftVersionRecord[];
  releases: ReleaseRecord[];
  news: NewsItem[];
  auditLogs: AuditLogEntry[];
  notifications: EcosystemNotification[];
  launcherSettings: LauncherSettings;
  clientSettings: ClientSettings;
  worlds: SingleplayerWorld[];
  servers: MultiplayerServer[];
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

const SEED_COSMETICS: CosmeticItem[] = [
  {
    id: 'cos-cape-void-monarch',
    name: 'Void Monarch Cape',
    descriptionPl: 'Królewska peleryna z płynnym fioletowym gradientem i runami Devus.',
    descriptionEn: 'Regal obsidian cape with flowing violet gradient and Devus runes.',
    category: 'capes',
    subType: 'Animated',
    rarity: 'Mythic',
    collectionId: 'col-obsidian-launch',
    primaryColor: '#12081f',
    secondaryColor: '#7c3aed',
    accentColor: '#e879f9',
    animated: true,
    animationStyle: 'wave',
    published: true,
    limited: true,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    id: 'cos-cape-amethyst-classic',
    name: 'Amethyst Core Cape',
    descriptionPl: 'Klasyczna peleryna Devus Client z kryształowym emblematem D.',
    descriptionEn: 'Classic Devus Client cape featuring the crystalline D crest.',
    category: 'capes',
    subType: 'Classic',
    rarity: 'Rare',
    collectionId: 'col-obsidian-launch',
    primaryColor: '#181026',
    secondaryColor: '#8b5cf6',
    accentColor: '#c084fc',
    animated: false,
    animationStyle: 'none',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-01T10:05:00Z',
  },
  {
    id: 'cos-hat-obsidian-crown',
    name: 'Obsidian Eclipse Crown',
    descriptionPl: 'Geometryczna korona z ciemnego obsydianu i fioletowych kryształów.',
    descriptionEn: 'Geometric dark obsidian crown inlaid with violet crystal spires.',
    category: 'hats',
    subType: 'Crown',
    rarity: 'Legendary',
    collectionId: 'col-obsidian-launch',
    primaryColor: '#1f162d',
    secondaryColor: '#a855f7',
    accentColor: '#f0abfc',
    animated: true,
    animationStyle: 'pulse',
    published: true,
    limited: true,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-02T12:00:00Z',
  },
  {
    id: 'cos-hat-neon-ears',
    name: 'Neon Fox Ears',
    descriptionPl: 'Stylowe neonowe uszy z fioletową poświatą reaktywną.',
    descriptionEn: 'Sleek neon fox ears with reactive violet rim glow.',
    category: 'hats',
    subType: 'Ears',
    rarity: 'Epic',
    collectionId: 'col-neon-pulse',
    primaryColor: '#18181b',
    secondaryColor: '#d946ef',
    accentColor: '#a855f7',
    animated: true,
    animationStyle: 'pulse',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-03T14:00:00Z',
  },
  {
    id: 'cos-wings-crystal-seraph',
    name: 'Crystal Seraph Wings',
    descriptionPl: 'Animowane kryształowe skrzydła rozkładane płynnie w ruchu.',
    descriptionEn: 'Articulated crystalline wings with smooth animated flap physics.',
    category: 'wings',
    subType: 'Animated Wings',
    rarity: 'Exclusive',
    collectionId: 'col-obsidian-launch',
    primaryColor: '#2e1065',
    secondaryColor: '#9333ea',
    accentColor: '#f472b6',
    animated: true,
    animationStyle: 'flap',
    published: true,
    limited: true,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-04T09:00:00Z',
  },
  {
    id: 'cos-wings-cyber-neon',
    name: 'Neon Vector Wings',
    descriptionPl: 'Lekkie skrzydła z neonowych listew świetlnych.',
    descriptionEn: 'Lightweight geometric vector wings with neon violet struts.',
    category: 'wings',
    subType: 'Neon Wings',
    rarity: 'Epic',
    collectionId: 'col-neon-pulse',
    primaryColor: '#0f172a',
    secondaryColor: '#8b5cf6',
    accentColor: '#ec4899',
    animated: true,
    animationStyle: 'flap',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-05T11:30:00Z',
  },
  {
    id: 'cos-aura-starlight',
    name: 'Amethyst Starlight Aura',
    descriptionPl: 'Orbitujący pierścień fioletowych gwiazd wokół postaci.',
    descriptionEn: 'Orbiting ring of violet starlight energy around the player.',
    category: 'auras',
    subType: 'Star Aura',
    rarity: 'Legendary',
    collectionId: 'col-obsidian-launch',
    primaryColor: '#7c3aed',
    secondaryColor: '#c084fc',
    accentColor: '#f5d0fe',
    animated: true,
    animationStyle: 'orbit',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-06T15:00:00Z',
  },
  {
    id: 'cos-aura-solar-ember',
    name: 'Void Ember Aura',
    descriptionPl: 'Ognista aura fioletowego płomienia u podstawy stóp.',
    descriptionEn: 'Swirling void-fire aura ring beneath the character.',
    category: 'auras',
    subType: 'Fire Aura',
    rarity: 'Rare',
    collectionId: 'col-neon-pulse',
    primaryColor: '#a855f7',
    secondaryColor: '#ec4899',
    accentColor: '#fb7185',
    animated: true,
    animationStyle: 'orbit',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-07T16:00:00Z',
  },
  {
    id: 'cos-part-void-step',
    name: 'Void Step Particles',
    descriptionPl: 'Neonowe iskry pojawiające się podczas chodzenia, skoku i lądowania.',
    descriptionEn: 'Violet crystal sparks emitted on walking, jumping, and landing.',
    category: 'particles',
    subType: 'Ambient & Walk',
    rarity: 'Epic',
    collectionId: 'col-neon-pulse',
    primaryColor: '#a855f7',
    secondaryColor: '#e879f9',
    accentColor: '#38bdf8',
    animated: true,
    animationStyle: 'sparkle',
    published: true,
    limited: false,
    createdBy: 'DevusStudio',
    createdAt: '2026-12-08T17:00:00Z',
  },
];

const SEED_COLLECTIONS: CosmeticCollection[] = [
  {
    id: 'col-obsidian-launch',
    name: 'Obsidian Monarch · Season 1',
    descriptionPl: 'Inauguracyjna limitowana kolekcja wydana na premierę Devus Client 1.0.0.',
    descriptionEn: 'Inaugural limited collection released for Devus Client 1.0.0 launch.',
    limited: true,
    published: true,
    cosmeticIds: [
      'cos-cape-void-monarch',
      'cos-cape-amethyst-classic',
      'cos-hat-obsidian-crown',
      'cos-wings-crystal-seraph',
      'cos-aura-starlight',
    ],
    releaseDate: '2026-12-01',
  },
  {
    id: 'col-neon-pulse',
    name: 'Neon Pulse Collection',
    descriptionPl: 'Dynamiczne akcesoria i cząsteczki o wysokim kontraście neonowym.',
    descriptionEn: 'High-contrast neon wings, ears, auras, and reactive particle trails.',
    limited: false,
    published: true,
    cosmeticIds: [
      'cos-hat-neon-ears',
      'cos-wings-cyber-neon',
      'cos-aura-solar-ember',
      'cos-part-void-step',
    ],
    releaseDate: '2026-12-05',
  },
];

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
    ownedCosmeticIds: [
      'cos-cape-void-monarch',
      'cos-cape-amethyst-classic',
      'cos-hat-obsidian-crown',
      'cos-wings-crystal-seraph',
      'cos-aura-starlight',
      'cos-part-void-step',
    ],
    equippedCosmetics: {
      capes: 'cos-cape-void-monarch',
      hats: 'cos-hat-obsidian-crown',
      wings: 'cos-wings-crystal-seraph',
      auras: 'cos-aura-starlight',
      particles: 'cos-part-void-step',
    },
    favoriteCosmeticIds: ['cos-cape-void-monarch', 'cos-wings-crystal-seraph'],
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
    ownedCosmeticIds: ['cos-cape-amethyst-classic', 'cos-hat-neon-ears', 'cos-aura-solar-ember'],
    equippedCosmetics: {
      capes: 'cos-cape-amethyst-classic',
      hats: 'cos-hat-neon-ears',
      auras: 'cos-aura-solar-ember',
    },
    favoriteCosmeticIds: ['cos-cape-amethyst-classic'],
    createdAt: '2026-12-02T14:20:00Z',
    lastLoginAt: '2026-12-15T19:10:00Z',
  },
  {
    id: 'acc-cosmetics-mgr',
    msAccountId: 'msa-7c33e881-artist-0003',
    gamertag: 'VortexArtist',
    minecraftNick: 'VortexStudio',
    minecraftUuid: '61699b2ed3274a019f1e0ea8c3f06bc6',
    xboxXuid: '2535477211908844',
    ownsJavaEdition: true,
    skinPreset: 'emerald',
    skinAccentHex: '#d946ef',
    role: 'Cosmetics Manager',
    blocked: false,
    ownedCosmeticIds: [
      'cos-cape-amethyst-classic',
      'cos-wings-cyber-neon',
      'cos-part-void-step',
    ],
    equippedCosmetics: {
      wings: 'cos-wings-cyber-neon',
      particles: 'cos-part-void-step',
    },
    favoriteCosmeticIds: ['cos-wings-cyber-neon'],
    createdAt: '2026-12-03T11:00:00Z',
    lastLoginAt: '2026-12-15T22:00:00Z',
  },
];

function createSeedDatabase(): DevusDatabase {
  const cosmeticBindingsByUuid: Record<string, AccountCosmeticEntitlement> = {};
  for (const acc of SEED_ACCOUNTS) {
    cosmeticBindingsByUuid[acc.minecraftUuid] = {
      minecraftUuid: acc.minecraftUuid,
      msAccountId: acc.msAccountId,
      ownedCosmeticIds: [...acc.ownedCosmeticIds],
      equippedCosmetics: { ...acc.equippedCosmetics },
      favoriteCosmeticIds: [...acc.favoriteCosmeticIds],
      syncRevision: 1,
      lastSyncedAt: acc.lastLoginAt,
      boundDeviceIds: ['devus-desktop-primary'],
    };
  }

  return {
    accounts: SEED_ACCOUNTS,
    cosmeticBindingsByUuid,
    cosmetics: SEED_COSMETICS,
    collections: SEED_COLLECTIONS,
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
        changelogPl: 'Premiera Devus Client 1.0.0: pełny ekosystem Fabric 1.21.4–26.2, 80+ modułów, edytor HUD, Cosmetics Sync i Discord RPC.',
        changelogEn: 'Devus Client 1.0.0 release: Fabric 1.21.4–26.2 runtime, 80+ modules, HUD Editor, Cosmetics Sync, and Discord RPC.',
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
        changelogPl: 'Eksperymentalne wsparcie Minecraft 26.3 oraz ulepszony shader skrzydeł Crystal Seraph.',
        changelogEn: 'Experimental Minecraft 26.3 support and enhanced Crystal Seraph wing shader.',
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
        summaryPl: 'Pełny ekosystem Minecraft Fabric jest już dostępny na Windows, Linux i macOS. Twoje kosmetyki są na stałe przypisane do konta Microsoft i automatycznie synchronizują się na każdym urządzeniu.',
        summaryEn: 'The complete Minecraft Fabric ecosystem is now live on Windows, Linux, and macOS. Your cosmetics remain permanently bound to your Microsoft account across all devices.',
        category: 'Update',
        imageUrl: '/src/assets/images/devus_news_update_1797436965989.jpg',
        publishedAt: '2026-12-16',
        author: 'Devus Studio',
      },
      {
        id: 'news-obsidian-col',
        titlePl: 'Kolekcja Obsidian Monarch & Crystal Seraph',
        titleEn: 'Obsidian Monarch & Crystal Seraph Collection',
        summaryPl: 'Nowe animowane skrzydła Crystal Seraph, korona Obsidian Eclipse oraz peleryna Void Monarch są już gotowe w Cosmetics Studio z podglądem 3D.',
        summaryEn: 'Animated Crystal Seraph wings, Obsidian Eclipse Crown, and Void Monarch Cape are now available in Cosmetics Studio with real-time 3D preview.',
        category: 'Cosmetics',
        imageUrl: '/src/assets/images/devus_news_cosmetics_1797436964638.jpg',
        publishedAt: '2026-12-15',
        author: 'VortexStudio',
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
        actorNick: 'DevusKacper',
        actorRole: 'Owner',
        action: 'RELEASE_PUBLISHED',
        target: 'client-v1.0.0',
        details: 'Published Stable release 1.0.0 across Windows, Linux, and macOS with SHA-256 verification.',
        timestamp: '2026-12-15T12:00:00Z',
      },
      {
        id: 'aud-2',
        actorNick: 'VortexStudio',
        actorRole: 'Cosmetics Manager',
        action: 'COLLECTION_PUBLISHED',
        target: 'col-obsidian-launch',
        details: 'Published Obsidian Monarch · Season 1 (5 cosmetics).',
        timestamp: '2026-12-15T09:15:00Z',
      },
      {
        id: 'aud-3',
        actorNick: 'DevusKacper',
        actorRole: 'Owner',
        action: 'COSMETIC_GRANTED_UUID',
        target: '069a79f444e94726a5befca90e38aaf5',
        details: 'Bound cos-hat-neon-ears permanently to Microsoft UUID 069a79f444e94726a5befca90e38aaf5.',
        timestamp: '2026-12-14T18:42:00Z',
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        type: 'cosmetic',
        titlePl: 'Zsynchronizowano kosmetyki z kontem Microsoft',
        titleEn: 'Microsoft Account Cosmetics Synced',
        messagePl: 'Twoja biblioteka kosmetyków została zweryfikowana przez Devus API i jest gotowa na tym urządzeniu.',
        messageEn: 'Your account-bound cosmetics library was verified by Devus API and synced to this device.',
        createdAt: '2026-12-16T07:55:00Z',
        read: false,
      },
      {
        id: 'notif-2',
        type: 'update',
        titlePl: 'Dostępna wersja Beta 1.1.0-beta.2',
        titleEn: 'Beta Update 1.1.0-beta.2 Available',
        messagePl: 'Nowe wydanie kanału Beta na GitHub Releases zawiera testy Minecraft 26.3.',
        messageEn: 'New Beta channel release on GitHub Releases includes Minecraft 26.3 testing.',
        createdAt: '2026-12-16T06:15:00Z',
        read: false,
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
      installedLauncherVersion: '1.0.0',
      language: 'pl',
      theme: 'devus-obsidian',
      launchOnStartup: false,
      minimizeOnLaunch: true,
      notificationsEnabled: true,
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
      moduleNotifications: true,
      hudGlobalScale: 1.0,
      hudGlobalOpacity: 0.88,
      showCosmetics: true,
      showAuras: true,
      showCapes: true,
      showHats: true,
      showParticles: true,
      hideOtherPlayersCosmetics: false,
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
      const parsed = JSON.parse(raw) as DevusDatabase;
      // Ensure cosmeticBindingsByUuid exists & syncs account views
      if (!parsed.cosmeticBindingsByUuid) {
        parsed.cosmeticBindingsByUuid = {};
      }
      for (const acc of parsed.accounts) {
        if (acc.id === 'acc-devus-owner' && acc.minecraftNick === 'DevusKacper') {
          const hasPolskiSzef = parsed.accounts.some(
            (a) => a.minecraftNick.toLowerCase() === 'polskiszefdev'
          );
          if (!hasPolskiSzef) {
            acc.minecraftNick = 'PolskiSzefDev';
            acc.gamertag = 'PolskiSzefDev';
          }
        }
        if (acc.minecraftNick.toLowerCase() === 'polskiszefdev') {
          acc.role = 'Owner';
          acc.blocked = false;
        }
        if (!parsed.cosmeticBindingsByUuid[acc.minecraftUuid]) {
          parsed.cosmeticBindingsByUuid[acc.minecraftUuid] = {
            minecraftUuid: acc.minecraftUuid,
            msAccountId: acc.msAccountId,
            ownedCosmeticIds: [...(acc.ownedCosmeticIds || [])],
            equippedCosmetics: { ...(acc.equippedCosmetics || {}) },
            favoriteCosmeticIds: [...(acc.favoriteCosmeticIds || [])],
            syncRevision: 1,
            lastSyncedAt: acc.lastLoginAt || new Date().toISOString(),
            boundDeviceIds: ['devus-desktop-primary'],
          };
        }
      }
      if (typeof parsed.launcherSettings.githubRepo !== 'string') {
        parsed.launcherSettings.githubRepo = process.env.DEVUS_GITHUB_REPO || '';
      }
      if (!parsed.launcherSettings.installedLauncherVersion) {
        parsed.launcherSettings.installedLauncherVersion = '1.0.0';
      }
      if (
        !parsed.launcherSettings.minecraftDir ||
        parsed.launcherSettings.minecraftDir === '~/.devus/minecraft'
      ) {
        parsed.launcherSettings.minecraftDir = '~/devus/profiles';
      }
      const iasMod = DEFAULT_MODS.find((m) => m.id === 'mod-ias');
      for (const prof of parsed.profiles) {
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
      cachedDb = parsed;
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

/**
 * Synchronizes the canonical UUID-bound cosmetic entitlement ledger back onto the account object
 * so every response has identical source-of-truth state.
 */
export function syncAccountWithUuidLedger(
  db: DevusDatabase,
  account: DevusAccount,
  deviceId?: string
): AccountCosmeticEntitlement {
  let ledger = db.cosmeticBindingsByUuid[account.minecraftUuid];
  if (!ledger) {
    ledger = {
      minecraftUuid: account.minecraftUuid,
      msAccountId: account.msAccountId,
      ownedCosmeticIds: [...account.ownedCosmeticIds],
      equippedCosmetics: { ...account.equippedCosmetics },
      favoriteCosmeticIds: [...account.favoriteCosmeticIds],
      syncRevision: 1,
      lastSyncedAt: new Date().toISOString(),
      boundDeviceIds: deviceId ? [deviceId] : ['devus-web-client'],
    };
    db.cosmeticBindingsByUuid[account.minecraftUuid] = ledger;
  } else {
    ledger.lastSyncedAt = new Date().toISOString();
    if (deviceId && !ledger.boundDeviceIds.includes(deviceId)) {
      ledger.boundDeviceIds.push(deviceId);
    }
  }

  // Mirror canonical ledger onto account view
  account.ownedCosmeticIds = [...ledger.ownedCosmeticIds];
  account.equippedCosmetics = { ...ledger.equippedCosmetics };
  account.favoriteCosmeticIds = [...ledger.favoriteCosmeticIds];
  return ledger;
}

export function getCompatibilityManifest(): ComponentVersionManifest {
  return {
    launcher: '1.0.0',
    client: '1.0.0',
    backendApi: '1.0',
    admin: '1.0.0',
    cosmeticsStudio: '1.0.0',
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
