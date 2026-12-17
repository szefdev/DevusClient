export type Language = 'pl' | 'en';
export type EcosystemApp = 'launcher' | 'client' | 'studio' | 'admin';
export type ThemeMode = 'devus-obsidian' | 'devus-amethyst' | 'devus-crimson' | 'devus-light';

export type AdminRole =
  | 'Owner'
  | 'Administrator'
  | 'Developer'
  | 'Cosmetics Manager'
  | 'Moderator'
  | 'Player';

export type CosmeticCategory = 'capes' | 'hats' | 'auras' | 'wings' | 'particles';
export type CosmeticRarity =
  | 'Common'
  | 'Uncommon'
  | 'Rare'
  | 'Epic'
  | 'Legendary'
  | 'Mythic'
  | 'Exclusive';

export type UpdateChannel = 'Stable' | 'Beta' | 'Dev';

export type ModuleCategory =
  | 'CAMERA'
  | 'HUD'
  | 'VISUAL'
  | 'MOVEMENT'
  | 'PVP'
  | 'WORLD'
  | 'SOCIAL'
  | 'PERFORMANCE';

export interface EquippedCosmetics {
  capes?: string;
  hats?: string;
  auras?: string;
  wings?: string;
  particles?: string;
}

export interface DevusAccount {
  id: string;
  msAccountId: string;
  gamertag: string;
  minecraftNick: string;
  minecraftUuid: string;
  xboxXuid: string;
  ownsJavaEdition: boolean;
  skinPreset: 'obsidian' | 'amethyst' | 'emerald' | 'classic' | 'custom';
  skinAccentHex: string;
  skinTextureDataUrl?: string;
  role: AdminRole;
  blocked: boolean;
  blockReason?: string;
  ownedCosmeticIds: string[];
  equippedCosmetics: EquippedCosmetics;
  favoriteCosmeticIds: string[];
  createdAt: string;
  lastLoginAt: string;
}

export interface CosmeticCustomConfig {
  scale?: number;
  glowIntensity?: number;
  speed?: number;
  metalness?: number;
  opacity?: number;
  particleCount?: number;
}

export interface CosmeticItem {
  id: string;
  name: string;
  descriptionPl: string;
  descriptionEn: string;
  category: CosmeticCategory;
  subType: string;
  rarity: CosmeticRarity;
  collectionId?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  animated: boolean;
  animationStyle: 'pulse' | 'wave' | 'orbit' | 'flap' | 'sparkle' | 'none';
  textureDataUrl?: string;
  customConfig?: CosmeticCustomConfig;
  published: boolean;
  limited: boolean;
  createdBy: string;
  createdAt: string;
}

export interface CosmeticCollection {
  id: string;
  name: string;
  descriptionPl: string;
  descriptionEn: string;
  limited: boolean;
  published: boolean;
  cosmeticIds: string[];
  releaseDate: string;
}

export interface ModuleSettingDef {
  key: string;
  labelPl: string;
  labelEn: string;
  type: 'boolean' | 'number' | 'select' | 'color';
  value: boolean | number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export interface DevusModule {
  id: string;
  name: string;
  category: ModuleCategory;
  descriptionPl: string;
  descriptionEn: string;
  enabled: boolean;
  keybind: string;
  hasHud: boolean;
  hudX: number;
  hudY: number;
  hudScale: number;
  hudColor: string;
  hudOpacity: number;
  settings: ModuleSettingDef[];
}

export interface ModEntry {
  id: string;
  name: string;
  slug: string;
  version: string;
  mcVersion: string;
  enabled: boolean;
  required: boolean;
  descriptionPl: string;
  descriptionEn: string;
  sha256: string;
  sizeMb: number;
  source?: 'builtin' | 'modrinth' | 'custom';
  modrinthProjectId?: string;
  iconUrl?: string;
  downloadUrl?: string;
  fileName?: string;
  author?: string;
}

export interface ClientProfile {
  id: string;
  name: string;
  kind: 'PvP' | 'Survival' | 'Vanilla' | 'Performance' | 'Custom';
  accountId: string;
  minecraftVersion: string;
  fabricLoaderVersion: string;
  gameDir: string;
  ramMb: number;
  javaPath: string;
  jvmArgs: string;
  cloudSync: boolean;
  mods: ModEntry[];
  activeModuleIds: string[];
  moduleOverrides: Record<string, { enabled: boolean; keybind: string; hudX: number; hudY: number; hudScale: number; hudColor: string; hudOpacity: number }>;
  updatedAt: string;
}

export interface MinecraftVersionRecord {
  id: string;
  releaseType: 'release' | 'snapshot' | 'upcoming';
  releasedAt: string;
  fabricSupported: boolean;
  recommendedFabric: string;
  recommendedJava: number;
  devusBuildReady: boolean;
  installed: boolean;
  integrityVerified: boolean;
  sizeMb: number;
  sha256: string;
  manifestUrl: string;
}

export interface ReleaseRecord {
  id: string;
  component: 'Launcher' | 'Client' | 'Backend' | 'Admin' | 'CosmeticsStudio';
  version: string;
  channel: UpdateChannel;
  changelogPl: string;
  changelogEn: string;
  sha256: string;
  signatureVerified: boolean;
  githubTag: string;
  platforms: ('Windows EXE' | 'Windows MSI' | 'Linux AppImage' | 'Linux DEB' | 'macOS DMG')[];
  downloads: number;
  rolledBack: boolean;
  publishedBy: string;
  publishedAt: string;
}

export interface NewsItem {
  id: string;
  titlePl: string;
  titleEn: string;
  summaryPl: string;
  summaryEn: string;
  category: 'Update' | 'Cosmetics' | 'Minecraft' | 'Security';
  imageUrl?: string;
  publishedAt: string;
  author: string;
}

export interface AuditLogEntry {
  id: string;
  actorNick: string;
  actorRole: AdminRole;
  action: string;
  target: string;
  details: string;
  timestamp: string;
}

export interface EcosystemNotification {
  id: string;
  type: 'update' | 'cosmetic' | 'version' | 'download' | 'integrity' | 'auth' | 'network' | 'system';
  titlePl: string;
  titleEn: string;
  messagePl: string;
  messageEn: string;
  createdAt: string;
  read: boolean;
}

export interface LauncherSettings {
  javaPath: string;
  autoDetectJava: boolean;
  autoDownloadJava: boolean;
  defaultRamMb: number;
  jvmPreset: 'Aikar' | 'G1GC-LowLatency' | 'ZGC-Gen' | 'Custom';
  customJvmArgs: string;
  minecraftDir: string;
  autoUpdates: boolean;
  autoIntegrityCheck: boolean;
  updateChannel: UpdateChannel;
  githubRepo?: string;
  installedLauncherVersion?: string;
  language: Language;
  theme: ThemeMode;
  launchOnStartup: boolean;
  minimizeOnLaunch: boolean;
  notificationsEnabled: boolean;
  debugMode: boolean;
}

export interface ClientSettings {
  guiScale: number;
  uiAnimation: boolean;
  blurEnabled: boolean;
  menuBackground: 'obsidian-citadel' | 'aurora-void' | 'minimal-dark';
  accentColor: string;
  interfaceSounds: boolean;
  fontFamily: 'Outfit' | 'Plus Jakarta Sans' | 'JetBrains Mono';
  moduleNotifications: boolean;
  hudGlobalScale: number;
  hudGlobalOpacity: number;
  showCosmetics: boolean;
  showAuras: boolean;
  showCapes: boolean;
  showHats: boolean;
  showParticles: boolean;
  hideOtherPlayersCosmetics: boolean;
  discordRpcEnabled: boolean;
  discordHideNick: boolean;
  discordHideServer: boolean;
}

export interface SingleplayerWorld {
  id: string;
  name: string;
  gameMode: 'Survival' | 'Creative' | 'Hardcore' | 'Adventure';
  mcVersion: string;
  seed: string;
  lastPlayed: string;
  sizeMb: number;
}

export interface MultiplayerServer {
  id: string;
  name: string;
  address: string;
  motd: string;
  playersOnline: number;
  playersMax: number;
  pingMs: number;
  favorite: boolean;
  lastJoined?: string;
}

export interface ComponentVersionManifest {
  launcher: string;
  client: string;
  backendApi: string;
  admin: string;
  cosmeticsStudio: string;
  compatible: boolean;
  minimumSupportedLauncher: string;
  checkedAt: string;
}
