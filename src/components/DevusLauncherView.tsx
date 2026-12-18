import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  GitBranch,
  HardDrive,
  Heart,
  Home,
  Layers,
  Link as LinkIcon,
  MonitorDown,
  Newspaper,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi } from '../services/devusApi';
import { DEFAULT_MODS } from '../shared/catalog';
import type { ClientProfile, CosmeticCategory, CosmeticItem, MinecraftVersionRecord } from '../shared/types';
import { playDevusUiSound } from '../utils/uiSounds';
import { MinecraftCharacter3D, type CharacterPose } from './MinecraftCharacter3D';
import { PWAInstallButton } from './PWAInstallButton';

declare global {
  interface Window {
    devusDesktop?: {
      isDesktopApp: boolean;
      platform: string;
      launchMinecraft: (payload: {
        profileId?: string;
        profileName?: string;
        minecraftVersion: string;
        fabricLoaderVersion: string;
        javaPath: string;
        ramMb: number;
        jvmArgs: string;
        gameDir: string;
        minecraftNick: string;
        minecraftUuid: string;
        devusSessionToken: string | null;
        minimizeOnLaunch?: boolean;
        mods?: Array<{
          slug?: string;
          enabled?: boolean;
          fileName?: string;
          downloadUrl?: string;
          modrinthProjectId?: string;
        }>;
        cosmetics?: Record<string, unknown>;
      }) => Promise<{
        launched: boolean;
        pid?: number;
        resolvedMcVer?: string;
        gameDir?: string;
        modsInstalled?: string[];
        command?: string;
        error?: string;
      }>;
      openInstanceFolder?: (payload: {
        profileId?: string;
        profileName?: string;
        gameDir?: string;
      }) => Promise<{ opened: boolean; path: string }>;
      pickAndAddModJars?: (payload: {
        profileId?: string;
        profileName?: string;
        gameDir?: string;
      }) => Promise<{
        canceled: boolean;
        modsDir?: string;
        mods: Array<{
          name: string;
          slug: string;
          fileName: string;
          version: string;
          description: string;
          sha256: string;
          sizeMb: number;
        }>;
      }>;
      removeModJarFile?: (payload: {
        profileId?: string;
        profileName?: string;
        gameDir?: string;
        fileName: string;
      }) => Promise<{ removed: boolean }>;
      checkGithubUpdate: (repo?: string) => Promise<{ updateAvailable: boolean; latestVersion?: string }>;
      onLaunchProgress?: (callback: (data: { pct: number; stage: string }) => void) => () => void;
    };
  }
}

type LauncherTab = 'home' | 'play' | 'versions' | 'mods' | 'cosmetics' | 'news' | 'settings';

const LAUNCHER_TAB_KEY = 'devus_launcher_tab_v1';
const VALID_LAUNCHER_TABS: LauncherTab[] = ['home', 'play', 'versions', 'mods', 'cosmetics', 'news', 'settings'];

export const DevusLauncherView: React.FC = () => {
  const {
    lang,
    t,
    deviceId,
    accountsPublic,
    activeAccount,
    cosmeticSync,
    cosmetics,
    profiles,
    activeProfile,
    setActiveProfileId,
    versions,
    liveMojangLatest,
    liveFabricLatest,
    releases,
    news,
    launcherSettings,
    clientSettings,
    lastSyncBanner,
    standaloneLauncherMode,
    githubUpdateInfo,
    checkingGithubUpdate,
    applyingGithubUpdate,
    checkGithubUpdate,
    applyGithubUpdate,
    setActiveApp,
    setClientInGame,
    loginWithMicrosoft,
    simulateNewDeviceSync,
    equipCosmetic,
    unlockCosmetic,
    saveProfile,
    deleteProfile,
    installModrinthMod,
    installCustomMods,
    updateLauncherSettings,
    runVersionAction,
  } = useDevusEcosystem();

  const [tab, setTabState] = useState<LauncherTab>(() => {
    try {
      const saved = localStorage.getItem(LAUNCHER_TAB_KEY) as LauncherTab | null;
      return saved && VALID_LAUNCHER_TABS.includes(saved) ? saved : 'home';
    } catch {
      return 'home';
    }
  });

  const setTab = (next: LauncherTab) => {
    playDevusUiSound('click', clientSettings?.interfaceSounds ?? true);
    setTabState(next);
    try {
      localStorage.setItem(LAUNCHER_TAB_KEY, next);
    } catch {
      // Ignore storage error
    }
  };

  // Launch pipeline state
  const [launchProgress, setLaunchProgress] = useState<{ active: boolean; pct: number; stage: string }>({
    active: false,
    pct: 0,
    stage: '',
  });

  // Version installer progress state
  const [installJob, setInstallJob] = useState<{
    versionId: string;
    pct: number;
    speedMbps: number;
    etaSec: number;
    cancelled: boolean;
  } | null>(null);
  const installCancelRef = useRef(false);

  // Cosmetics filter & 3D pose
  const [cosCategory, setCosCategory] = useState<'all' | CosmeticCategory>('all');
  const [cosPose, setCosPose] = useState<CharacterPose>('showcase');
  const [syncingDevice, setSyncingDevice] = useState(false);

  // Profile editor state (create & edit custom profiles)
  const [newProfileOpen, setNewProfileOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [newProfName, setNewProfName] = useState('');
  const [newProfFolderSlug, setNewProfFolderSlug] = useState('');
  const [newProfKind, setNewProfKind] = useState<ClientProfile['kind']>('Custom');
  const [newProfVersion, setNewProfVersion] = useState('1.21.4');
  const [customMcVersionInput, setCustomMcVersionInput] = useState('');
  const [newProfFabricLoader, setNewProfFabricLoader] = useState('0.16.10');
  const [newProfRam, setNewProfRam] = useState(4096);
  const [newProfJvmArgs, setNewProfJvmArgs] = useState('-XX:+UseG1GC -XX:+ParallelRefProcEnabled');
  const [newProfStarterPack, setNewProfStarterPack] = useState<'core' | 'clean' | 'copy'>('core');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const modFileInputRef = useRef<HTMLInputElement | null>(null);

  // Repo architecture modal
  const [showRepoModal, setShowRepoModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Custom mod URL / Modrinth link & multi-instance target state
  const [customUrlOpen, setCustomUrlOpen] = useState(false);
  const [customModInput, setCustomModInput] = useState('');
  const [customModName, setCustomModName] = useState('');
  const [targetModProfileIds, setTargetModProfileIds] = useState<string[]>([]);

  // Modrinth browser state
  const [modrinthQuery, setModrinthQuery] = useState('');
  const [modrinthSort, setModrinthSort] = useState<'relevance' | 'downloads' | 'newest' | 'updated'>('downloads');
  const [modrinthResults, setModrinthResults] = useState<
    Array<{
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
    }>
  >([]);
  const [modrinthLoading, setModrinthLoading] = useState(false);
  const [modrinthError, setModrinthError] = useState<string | null>(null);
  const [installingModId, setInstallingModId] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 4200);
  };

  useEffect(() => {
    if (activeProfile && targetModProfileIds.length === 0) {
      setTargetModProfileIds([activeProfile.id]);
    }
  }, [activeProfile, targetModProfileIds.length]);

  const runModrinthSearch = async (queryText: string, sortOverride?: typeof modrinthSort) => {
    setModrinthLoading(true);
    setModrinthError(null);
    try {
      const sortToUse = sortOverride || (queryText.trim() ? 'relevance' : modrinthSort);
      const res = await devusApi.searchModrinthMods(queryText, activeProfile?.minecraftVersion, sortToUse);
      setModrinthResults(res.mods);
    } catch (err) {
      setModrinthError(err instanceof Error ? err.message : 'Modrinth search failed');
    } finally {
      setModrinthLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'mods') {
      runModrinthSearch(modrinthQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, activeProfile?.minecraftVersion]);

  const equippedObjects = useMemo(() => {
    const eq = activeAccount?.equippedCosmetics || {};
    const find = (id?: string) => cosmetics.find((c) => c.id === id) || null;
    return {
      capes: find(eq.capes),
      hats: find(eq.hats),
      wings: find(eq.wings),
      auras: find(eq.auras),
      particles: find(eq.particles),
    };
  }, [activeAccount?.equippedCosmetics, cosmetics]);

  const handleLaunchGame = async (targetProfile?: ClientProfile) => {
    const profileToLaunch = targetProfile || activeProfile;
    if (!profileToLaunch) return;
    playDevusUiSound('launch', clientSettings?.interfaceSounds ?? true);

    const configuredRepo = (launcherSettings?.githubRepo || '').trim();
    // Check GitHub Releases before launching when Auto-Updates and repo are configured
    if (launcherSettings?.autoUpdates && configuredRepo) {
      setLaunchProgress({
        active: true,
        pct: 15,
        stage:
          lang === 'pl'
            ? `Sprawdzanie aktualizacji GitHub (${configuredRepo})...`
            : `Checking GitHub Releases (${configuredRepo})...`,
      });
      await checkGithubUpdate(configuredRepo);
    }

    // In standalone Desktop Launcher (.exe), download & launch real Minecraft Java + Fabric + Devus Mod
    if (window.devusDesktop?.isDesktopApp) {
      const unsubscribe = window.devusDesktop.onLaunchProgress?.(({ pct, stage }) => {
        setLaunchProgress({ active: true, pct, stage });
      });
      setLaunchProgress({
        active: true,
        pct: 4,
        stage:
          lang === 'pl'
            ? `Tworzenie ${profileToLaunch.gameDir} (Minecraft + Fabric + Devus Mod)...`
            : `Preparing ${profileToLaunch.gameDir} (Minecraft + Fabric + Devus Mod)...`,
      });
      try {
        const res = await window.devusDesktop.launchMinecraft({
          profileId: profileToLaunch.id,
          profileName: profileToLaunch.name,
          minecraftVersion: profileToLaunch.minecraftVersion,
          fabricLoaderVersion: profileToLaunch.fabricLoaderVersion,
          javaPath: profileToLaunch.javaPath,
          ramMb: profileToLaunch.ramMb,
          jvmArgs: profileToLaunch.jvmArgs,
          gameDir: profileToLaunch.gameDir,
          minecraftNick: activeAccount?.minecraftNick || 'Player',
          minecraftUuid: activeAccount?.minecraftUuid || '00000000000000000000000000000000',
          devusSessionToken: devusApi.getToken(),
          minimizeOnLaunch: launcherSettings?.minimizeOnLaunch ?? true,
          mods: profileToLaunch.mods.map((m) => ({
            slug: m.slug,
            enabled: m.enabled,
            fileName: m.fileName,
            downloadUrl: m.downloadUrl,
            modrinthProjectId: m.modrinthProjectId,
          })),
          cosmetics: (cosmeticSync?.equippedCosmetics || {}) as Record<string, unknown>,
        });
        if (res.launched) {
          const mcName = res.resolvedMcVer || profileToLaunch.minecraftVersion;
          notify(
            lang === 'pl'
              ? `Uruchomiono Minecraft ${mcName} z folderu ${res.gameDir || profileToLaunch.gameDir} (mods/: ${(res.modsInstalled || ['devus-client-1.0.0.jar']).join(', ')}).`
              : `Launched Minecraft ${mcName} from ${res.gameDir || profileToLaunch.gameDir} (mods/: ${(res.modsInstalled || ['devus-client-1.0.0.jar']).join(', ')}).`
          );
        } else {
          notify(
            res.error ||
              (lang === 'pl'
                ? 'Nie udało się uruchomić Minecraft.'
                : 'Failed to launch Minecraft.')
          );
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Launch error');
      } finally {
        unsubscribe?.();
        setLaunchProgress({ active: false, pct: 0, stage: '' });
      }
      return;
    }

    // In web browser preview (not Electron .exe), browsers cannot spawn local javaw.exe directly
    setLaunchProgress({ active: false, pct: 0, stage: '' });
    notify(
      lang === 'pl'
        ? 'Przeglądarka nie uruchamia lokalnego procesu Java — zainstaluj Devus Launcher (.exe z GitHub Releases), aby automatycznie utworzyć folder devus/profiles/ i odpalić Minecraft.'
        : 'Web browsers cannot spawn local javaw.exe directly — run the installed Devus Launcher (.exe from GitHub Releases) to auto-create devus/profiles/ and launch Minecraft.'
    );
  };

  const handleInstallVersion = async (ver: MinecraftVersionRecord) => {
    if (!ver.devusBuildReady) {
      notify(
        lang === 'pl'
          ? `Build Devus Client dla Minecraft ${ver.id} jest jeszcze w testach QA.`
          : `Devus Client build for Minecraft ${ver.id} is still in QA testing.`
      );
      return;
    }
    setInstallJob({
      versionId: ver.id,
      pct: 50,
      speedMbps: 0,
      etaSec: 0,
      cancelled: false,
    });
    await runVersionAction(ver.id, 'install');
    setInstallJob(null);
    notify(
      lang === 'pl'
        ? `Przygotowano profil Minecraft ${ver.id} + Fabric ${ver.recommendedFabric}. Prawdziwe pliki Mojang/Fabric pobiorą się automatycznie przy starcie z aplikacji .exe.`
        : `Registered Minecraft ${ver.id} + Fabric ${ver.recommendedFabric}. Real Mojang/Fabric files download automatically when launched from the .exe app.`
    );
  };


  const openProfileCreator = (profToEdit?: ClientProfile) => {
    if (profToEdit) {
      setEditingProfileId(profToEdit.id);
      setNewProfName(profToEdit.name);
      const rawFolder = profToEdit.gameDir.replace(/^~\/devus\/profiles\//, '');
      setNewProfFolderSlug(rawFolder);
      setNewProfKind(profToEdit.kind);
      const knownVer = versions.some((v) => v.id === profToEdit.minecraftVersion);
      setNewProfVersion(knownVer ? profToEdit.minecraftVersion : '__custom__');
      setCustomMcVersionInput(knownVer ? '' : profToEdit.minecraftVersion);
      setNewProfFabricLoader(profToEdit.fabricLoaderVersion || '0.16.10');
      setNewProfRam(profToEdit.ramMb || 4096);
      setNewProfJvmArgs(profToEdit.jvmArgs || '-XX:+UseG1GC');
    } else {
      setEditingProfileId(null);
      setNewProfName('');
      setNewProfFolderSlug('');
      setNewProfKind('Custom');
      setNewProfVersion('1.21.4');
      setCustomMcVersionInput('');
      setNewProfFabricLoader('0.16.10');
      setNewProfRam(4096);
      setNewProfJvmArgs(launcherSettings?.customJvmArgs || '-XX:+UseG1GC -XX:+ParallelRefProcEnabled');
      setNewProfStarterPack('core');
    }
    setNewProfileOpen(true);
  };

  const handleSaveCustomProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfName.trim()) return;
    const chosenMc =
      newProfVersion === '__custom__'
        ? customMcVersionInput.trim() || '1.21.4'
        : newProfVersion;
    const verMeta = versions.find((v) => v.id === chosenMc);
    const folderSlug =
      (newProfFolderSlug.trim() || newProfName.trim())
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom';

    const existing = editingProfileId ? profiles.find((p) => p.id === editingProfileId) : null;
    const starterMods = existing
      ? existing.mods
      : newProfStarterPack === 'copy' && activeProfile
      ? activeProfile.mods.map((m) => ({ ...m, mcVersion: chosenMc }))
      : newProfStarterPack === 'clean'
      ? DEFAULT_MODS.filter((m) => m.required).map((m) => ({ ...m, mcVersion: chosenMc }))
      : DEFAULT_MODS.filter((m) => m.required || m.slug === 'sodium' || m.slug === 'lithium').map((m) => ({
          ...m,
          mcVersion: chosenMc,
        }));

    await saveProfile({
      ...(existing || {}),
      id: existing?.id,
      name: newProfName.trim(),
      kind: newProfKind,
      minecraftVersion: chosenMc,
      fabricLoaderVersion: newProfFabricLoader.trim() || verMeta?.recommendedFabric || '0.16.10',
      gameDir: `~/devus/profiles/${folderSlug}`,
      ramMb: newProfRam,
      javaPath: existing?.javaPath || launcherSettings?.javaPath || '/usr/lib/jvm/temurin-21/bin/java',
      jvmArgs: newProfJvmArgs.trim() || '-XX:+UseG1GC',
      cloudSync: existing ? existing.cloudSync : true,
      mods: starterMods,
      activeModuleIds: existing?.activeModuleIds || activeProfile?.activeModuleIds || [],
      moduleOverrides: existing?.moduleOverrides || {},
    });

    setNewProfName('');
    setNewProfFolderSlug('');
    setEditingProfileId(null);
    setNewProfileOpen(false);
    notify(
      existing
        ? lang === 'pl'
          ? `Zapisano zmiany w profilu (${chosenMc}).`
          : `Saved profile changes (${chosenMc}).`
        : lang === 'pl'
        ? `Utworzono profil w ~/devus/profiles/${folderSlug}/ (${chosenMc}).`
        : `Created profile at ~/devus/profiles/${folderSlug}/ (${chosenMc}).`
    );
  };

  const getEffectiveTargetIds = (): string[] => {
    const valid = targetModProfileIds.filter((id) => profiles.some((p) => p.id === id));
    if (valid.length > 0) return valid;
    return activeProfile ? [activeProfile.id] : [];
  };

  const handleAddLocalJarMods = async () => {
    if (!activeProfile) return;
    const targetIds = getEffectiveTargetIds();
    const targetProfiles = profiles.filter((p) => targetIds.includes(p.id));
    if (targetProfiles.length === 0) return;

    if (window.devusDesktop?.pickAndAddModJars) {
      const picked = await window.devusDesktop.pickAndAddModJars({
        profileId: activeProfile.id,
        profileName: activeProfile.name,
        gameDir: activeProfile.gameDir,
      });
      if (picked.canceled || picked.mods.length === 0) return;
      await installCustomMods({
        profileIds: [activeProfile.id],
        mods: picked.mods,
      });
      notify(
        lang === 'pl'
          ? `Skopiowano ${picked.mods.length} plik(ów) .jar do folderu mods/ instancji ${activeProfile.name}.`
          : `Copied ${picked.mods.length} .jar file(s) into ${activeProfile.name} mods/ folder.`
      );
      return;
    }

    modFileInputRef.current?.click();
  };

  const handleWebModFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !activeProfile) return;
    const targetIds = getEffectiveTargetIds();
    const parsedMods: Array<{
      name: string;
      slug: string;
      fileName: string;
      version: string;
      description: string;
      sha256: string;
      sizeMb: number;
    }> = [];

    for (const file of files) {
      const buf = await file.arrayBuffer();
      let sha = 'local-jar';
      try {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        sha = Array.from(new Uint8Array(digest))
          .slice(0, 6)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch {
        // Ignore crypto fallback
      }
      const cleanBase = file.name.replace(/\.jar$/i, '');
      parsedMods.push({
        name: cleanBase,
        slug: cleanBase.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-mod',
        fileName: file.name,
        version: '1.0.0',
        description: `Dodany plik .jar: ${file.name}`,
        sha256: sha,
        sizeMb: Number((file.size / (1024 * 1024)).toFixed(2)) || 0.1,
      });
    }

    await installCustomMods({
      profileIds: targetIds,
      mods: parsedMods,
    });
    notify(
      lang === 'pl'
        ? `Dodano ${parsedMods.length} mod(ów) .jar do ${targetIds.length} instancji.`
        : `Added ${parsedMods.length} .jar mod(s) to ${targetIds.length} instance(s).`
    );
    e.target.value = '';
  };

  const handleInstallCustomOrModrinthUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customModInput.trim();
    if (!raw || !activeProfile) return;
    const targetIds = getEffectiveTargetIds();

    try {
      // Detect direct .jar URL vs Modrinth URL / slug
      if (/\.jar(\?.*)?$/i.test(raw) && /^https?:\/\//i.test(raw)) {
        const urlObj = new URL(raw);
        const fileName = decodeURIComponent(urlObj.pathname.split('/').pop() || 'custom-mod.jar');
        const cleanBase = (customModName.trim() || fileName.replace(/\.jar$/i, '')).slice(0, 64);
        await installCustomMods({
          profileIds: targetIds,
          mods: [
            {
              name: cleanBase,
              slug: cleanBase.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-mod',
              fileName,
              version: 'URL',
              description: `Pobierany automatycznie przy starcie z ${urlObj.hostname}`,
              downloadUrl: raw,
            },
          ],
        });
        notify(
          lang === 'pl'
            ? `Dodano mod ${cleanBase} (.jar URL) do ${targetIds.length} instancji.`
            : `Added ${cleanBase} (.jar URL) to ${targetIds.length} instance(s).`
        );
      } else {
        const res = await installModrinthMod({
          profileIds: targetIds,
          slug: raw,
          title: customModName.trim() || undefined,
        });
        const depNote =
          res.addedDependencies && res.addedDependencies.length > 0
            ? ` (+ ${res.addedDependencies.join(', ')})`
            : '';
        notify(
          lang === 'pl'
            ? `Zainstalowano z Modrinth do ${res.installedProfileCount || targetIds.length} instancji${depNote}.`
            : `Installed from Modrinth into ${res.installedProfileCount || targetIds.length} instance(s)${depNote}.`
        );
      }
      setCustomModInput('');
      setCustomModName('');
      setCustomUrlOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Nie udało się dodać moda.');
    }
  };

  const handleExportProfile = (prof: ClientProfile) => {
    const blob = new Blob([JSON.stringify(prof, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prof.name.toLowerCase().replace(/\s+/g, '-')}.devus-profile.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportProfile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ClientProfile>;
      if (!parsed.name || !parsed.minecraftVersion) {
        throw new Error('Invalid profile JSON');
      }
      await saveProfile({ ...parsed, id: undefined, name: `${parsed.name} (Import)` });
      notify(lang === 'pl' ? 'Zaimportowano profil.' : 'Profile imported.');
    } catch {
      notify(lang === 'pl' ? 'Nieprawidłowy plik profilu JSON.' : 'Invalid profile JSON file.');
    }
    e.target.value = '';
  };

  const navItems: Array<{ id: LauncherTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t('navHome'), icon: <Home className="w-4 h-4" /> },
    { id: 'play', label: t('navPlay'), icon: <Play className="w-4 h-4" /> },
    { id: 'versions', label: t('navVersions'), icon: <Layers className="w-4 h-4" /> },
    { id: 'mods', label: t('navMods'), icon: <Package className="w-4 h-4" /> },
    { id: 'cosmetics', label: t('navCosmetics'), icon: <Sparkles className="w-4 h-4" /> },
    { id: 'news', label: t('navNews'), icon: <Newspaper className="w-4 h-4" /> },
    { id: 'settings', label: t('navSettings'), icon: <Settings className="w-4 h-4" /> },
  ];

  const ownedSet = useMemo(
    () => new Set(cosmeticSync?.ownedCosmeticIds || activeAccount?.ownedCosmeticIds || []),
    [cosmeticSync?.ownedCosmeticIds, activeAccount?.ownedCosmeticIds]
  );

  const favSet = useMemo(
    () => new Set(cosmeticSync?.favoriteCosmeticIds || activeAccount?.favoriteCosmeticIds || []),
    [cosmeticSync?.favoriteCosmeticIds, activeAccount?.favoriteCosmeticIds]
  );

  const filteredCosmetics = useMemo(() => {
    return cosmetics.filter((c) => c.published && (cosCategory === 'all' || c.category === cosCategory));
  }, [cosmetics, cosCategory]);

  return (
    <div className="flex flex-1 min-h-0 bg-zinc-50 text-zinc-900 dark:bg-[#07070b] dark:text-zinc-100">
      {/* Left Launcher Sidebar */}
      <aside className="w-60 shrink-0 border-r border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0b0b12] flex flex-col justify-between p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 px-2.5 pb-3 mb-2 border-b border-zinc-200 dark:border-zinc-800/80">
            <img
              src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
              alt="Devus Launcher"
              className="w-8 h-8 object-contain drop-shadow-[0_0_12px_rgba(168,85,247,0.55)] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-extrabold tracking-wider text-zinc-900 dark:text-white truncate">
                DEVUS LAUNCHER
              </p>
              <p className="text-[10px] font-mono text-violet-400 truncate">PLAY DIFFERENT.</p>
            </div>
          </div>
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300 border border-violet-500/30'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900/70 hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Profile Footer */}
        <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">

          <div className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1 px-1">
            <div className="flex items-center justify-between">
              <span>{t('activeProfile')}</span>
              <span className="font-medium text-zinc-700 dark:text-zinc-200 truncate max-w-[110px]">
                {activeProfile?.name}
              </span>
            </div>
            <div className="flex items-center justify-between font-mono">
              <span>Fabric</span>
              <span>{activeProfile?.minecraftVersion}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        {toastMsg && (
          <div className="mb-5 flex items-center justify-between rounded-lg border border-violet-500/40 bg-violet-950/50 px-4 py-2.5 text-sm text-violet-100">
            <span>{toastMsg}</span>
            <button onClick={() => setToastMsg(null)} className="text-violet-300 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================= HOME TAB ================= */}
        {tab === 'home' && (
          <div className="max-w-6xl mx-auto space-y-8">
            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#0d0c14]">
              <img
                src="/src/assets/images/devus_launcher_hero_1797436964060.jpg"
                alt="Devus Client Obsidian Citadel"
                referrerPolicy="no-referrer"
                className="w-full h-72 object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07070b] via-[#07070b]/65 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-end p-6 lg:p-8">
                <p className="text-xs font-mono text-violet-300 tracking-wider">
                  DEVUS LAUNCHER 1.0.0 · FABRIC ECOSYSTEM · PLAY DIFFERENT.
                </p>
                <div className="mt-2 flex flex-col md:flex-row md:items-end justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <img
                      src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
                      alt="Devus Emblem"
                      className="w-14 h-14 object-contain drop-shadow-[0_0_20px_rgba(168,85,247,0.65)] shrink-0"
                    />
                    <div>
                      <h1 className="text-3xl lg:text-4xl font-bold text-white tracking-tight text-balance">
                        {activeProfile ? activeProfile.name : 'Devus Client Ultimate'}
                      </h1>
                      <p className="mt-1.5 text-sm text-zinc-300">
                        Minecraft {activeProfile?.minecraftVersion || '1.21.4'} · Fabric Loader{' '}
                        {activeProfile?.fabricLoaderVersion || '0.16.10'} ·{' '}
                        {Math.round((activeProfile?.ramMb || 4096) / 1024)} GB RAM
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <select
                      aria-label={t('activeProfile')}
                      value={activeProfile?.id || ''}
                      onChange={(e) => setActiveProfileId(e.target.value)}
                      className="rounded-lg border border-zinc-700 bg-zinc-900/95 px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-violet-500"
                    >
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.minecraftVersion})
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        openProfileCreator();
                        setTab('play');
                      }}
                      title={lang === 'pl' ? 'Utwórz własny profil gry' : 'Create custom profile'}
                      className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/95 hover:border-violet-500 px-3 py-2.5 text-xs font-medium text-zinc-200 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 text-violet-400" />
                      <span>{lang === 'pl' ? 'Nowy profil' : 'New Profile'}</span>
                    </button>
                    <button
                      onClick={() => handleLaunchGame()}
                      disabled={launchProgress.active}
                      className="flex items-center gap-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 px-6 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{launchProgress.active ? t('launching') : t('launchGame')}</span>
                    </button>
                    {window.devusDesktop?.openInstanceFolder && activeProfile && (
                      <button
                        onClick={() =>
                          window.devusDesktop?.openInstanceFolder?.({
                            profileId: activeProfile.id,
                            profileName: activeProfile.name,
                            gameDir: activeProfile.gameDir,
                          })
                        }
                        title={
                          lang === 'pl'
                            ? 'Otwórz folder devus/profiles/ (Minecraft, mods/, saves/)'
                            : 'Open devus/profiles/ folder (Minecraft, mods/, saves/)'
                        }
                        className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/95 hover:border-violet-500 px-3 py-2.5 text-xs font-medium text-zinc-200 whitespace-nowrap"
                      >
                        <FolderOpen className="w-4 h-4 text-violet-400" />
                        <span>{lang === 'pl' ? 'Folder profilu' : 'Profile Folder'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {launchProgress.active && (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-violet-200 font-mono">
                      <span>{launchProgress.stage}</span>
                      <span>{launchProgress.pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-violet-500 transition-all duration-300"
                        style={{ width: `${launchProgress.pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 4-Column Summary Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl' ? 'Aktywne Mody Fabric' : 'Active Fabric Mods'}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums truncate">
                  {activeProfile?.mods.filter((m) => m.enabled).length ?? 0} / {activeProfile?.mods.length ?? 0}{' '}
                  {lang === 'pl' ? 'włączonych' : 'enabled'}
                </p>
                <p className="mt-1 text-xs font-mono text-zinc-500 truncate">
                  Fabric {activeProfile?.fabricLoaderVersion || '0.16.10'} · IAS Ready
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl' ? 'Kosmetyki na koncie' : 'Account-Bound Cosmetics'}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {ownedSet.size} {lang === 'pl' ? 'odblokowanych' : 'unlocked'}
                </p>
                <p className="mt-1 text-xs font-mono text-violet-400 truncate">
                  {cosmeticSync ? `Sync rev #${cosmeticSync.syncRevision}` : 'Offline'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl' ? 'Zainstalowane wersje' : 'Installed Versions'}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {versions.filter((v) => v.installed).length} / {versions.length}
                </p>
                <p className="mt-1 text-xs font-mono text-zinc-500">
                  Mojang: {liveMojangLatest || '1.21.11'} · Fabric: {liveFabricLatest || '0.16.14'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] p-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl' ? 'GitHub Auto-Updater' : 'GitHub Auto-Updater'}
                </p>
                <p className="mt-1 text-lg font-semibold">
                  v{launcherSettings?.installedLauncherVersion || '1.0.0'} · {launcherSettings?.updateChannel || 'Stable'}
                </p>
                <p className="mt-1 text-xs font-mono text-emerald-500 truncate">
                  {githubUpdateInfo?.updateAvailable
                    ? `Update v${githubUpdateInfo.latestVersion} ready`
                    : launcherSettings?.githubRepo
                    ? `${launcherSettings.githubRepo} · Up to date`
                    : lang === 'pl'
                    ? 'Wpisz własne repo poniżej'
                    : 'Enter repo below'}
                </p>
              </div>
            </div>

            {/* GitHub Releases Auto-Updater Bar */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <GitBranch className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {githubUpdateInfo?.updateAvailable
                      ? lang === 'pl'
                        ? `Wykryto nowe wydanie na GitHub: v${githubUpdateInfo.latestVersion}`
                        : `New GitHub Release Detected: v${githubUpdateInfo.latestVersion}`
                      : lang === 'pl'
                      ? `Devus Launcher v${launcherSettings?.installedLauncherVersion || '1.0.0'} jest aktualny`
                      : `Devus Launcher v${launcherSettings?.installedLauncherVersion || '1.0.0'} is up to date`}
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Repo:{' '}
                    <span className="font-mono text-zinc-300">
                      {launcherSettings?.githubRepo || (lang === 'pl' ? 'nie wpisano (wpisz owner/repo obok)' : 'not set')}
                    </span>{' '}
                    · Tag: <span className="font-mono text-violet-300">{githubUpdateInfo?.releaseTag || 'launcher-v1.0.0'}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <input
                  value={launcherSettings?.githubRepo || ''}
                  onChange={(e) => updateLauncherSettings({ githubRepo: e.target.value })}
                  placeholder="owner/repo"
                  aria-label="GitHub repository (owner/repo)"
                  className="w-52 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-500"
                />
                <button
                  onClick={async () => {
                    const repo = (launcherSettings?.githubRepo || '').trim();
                    if (!repo) {
                      notify(
                        lang === 'pl'
                          ? 'Wpisz swoje repozytorium GitHub (owner/repo), aby sprawdzić aktualizacje.'
                          : 'Enter your GitHub repository (owner/repo) to check for releases.'
                      );
                      return;
                    }
                    const res = await checkGithubUpdate(repo);
                    if (res) {
                      notify(
                        res.updateAvailable
                          ? lang === 'pl'
                            ? `Znaleziono nową wersję v${res.latestVersion} na GitHub!`
                            : `Found new release v${res.latestVersion} on GitHub!`
                          : lang === 'pl'
                          ? `Devus Launcher (v${res.currentVersion}) jest aktualny.`
                          : `Devus Launcher (v${res.currentVersion}) is up to date.`
                      );
                    } else {
                      notify(lang === 'pl' ? 'Niepoprawny format repozytorium (użyj owner/repo).' : 'Invalid repository format (expected owner/repo).');
                    }
                  }}
                  disabled={checkingGithubUpdate}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-semibold text-zinc-200"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingGithubUpdate ? 'animate-spin' : ''}`} />
                  <span>{lang === 'pl' ? 'Sprawdź GitHub' : 'Check GitHub'}</span>
                </button>
                {githubUpdateInfo?.updateAvailable && (
                  <button
                    onClick={async () => {
                      await applyGithubUpdate();
                      notify(
                        lang === 'pl'
                          ? `Zaktualizowano Devus Launcher do v${githubUpdateInfo.latestVersion}!`
                          : `Updated Devus Launcher to v${githubUpdateInfo.latestVersion}!`
                      );
                    }}
                    disabled={applyingGithubUpdate}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{applyingGithubUpdate ? 'Updating...' : lang === 'pl' ? 'Aktualizuj teraz' : 'Install Update'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Desktop Application & Installer Strip */}
            <div className="rounded-xl border border-violet-500/30 bg-[#0e0e16] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <img
                  src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
                  alt="Devus Desktop App"
                  className="w-12 h-12 object-contain drop-shadow-[0_0_16px_rgba(168,85,247,0.55)] shrink-0 mt-0.5"
                />
                <div className="space-y-1">
                  <p className="text-xs font-mono text-violet-400">
                    STANDALONE DEVUS LAUNCHER APP · AUTO-UPDATES FROM GITHUB
                  </p>
                  <h2 className="text-lg font-bold text-white">
                    {lang === 'pl'
                      ? 'Zainstaluj Devus Launcher jako oddzielną aplikację na pulpit'
                      : 'Install Devus Launcher as a Standalone Desktop Application'}
                  </h2>
                  <p className="text-sm text-zinc-400">
                    {lang === 'pl'
                      ? 'Oddzielna aplikacja launchera z automatyczną aktualizacją z GitHub Releases oraz przyciskiem Play uruchamiającym Minecraft.'
                      : 'Dedicated launcher app with GitHub Releases auto-updating and direct Play launch into Minecraft.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <PWAInstallButton lang={lang} />
                {!standaloneLauncherMode && (
                  <a
                    href="/?mode=launcher"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-xs font-semibold text-zinc-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-violet-400" />
                    <span>{lang === 'pl' ? 'Tryb Launcher App' : 'Standalone Mode'}</span>
                  </a>
                )}
                <a
                  href="/api/v1/repo/export.zip"
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{lang === 'pl' ? 'Pobierz ZIP na GitHub' : 'Download GitHub ZIP'}</span>
                </a>
                <a
                  href="/api/v1/installer/download/windows"
                  className="flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-sm font-semibold text-zinc-100 transition-colors"
                >
                  <Download className="w-4 h-4 text-violet-400" />
                  <span>Windows</span>
                </a>
                <button
                  onClick={() => setTab('settings')}
                  className="px-3.5 py-2 rounded-lg border border-zinc-800 hover:border-zinc-600 text-xs font-medium text-zinc-300"
                >
                  {lang === 'pl' ? 'Wszystkie platformy' : 'All platforms'}
                </button>
              </div>
            </div>

            {/* Latest News Preview */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">
                  {lang === 'pl' ? 'Aktualności Devus Studio' : 'Devus Studio News'}
                </h2>
                <button
                  onClick={() => setTab('news')}
                  className="text-sm font-medium text-violet-400 hover:text-violet-300"
                >
                  {lang === 'pl' ? 'Zobacz wszystkie' : 'View all'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {news.slice(0, 3).map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] overflow-hidden flex flex-col"
                  >
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={lang === 'pl' ? item.titlePl : item.titleEn}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover"
                      />
                    )}
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {item.category} · {item.publishedAt}
                        </p>
                        <h3 className="mt-1 font-semibold text-base leading-snug">
                          {lang === 'pl' ? item.titlePl : item.titleEn}
                        </h3>
                        <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3">
                          {lang === 'pl' ? item.summaryPl : item.summaryEn}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ================= PLAY & PROFILES TAB ================= */}
        {tab === 'play' && (
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">
                  {lang === 'pl' ? 'Profile gry i uruchamianie' : 'Game Profiles & Launch'}
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl'
                    ? 'Oddzielne foldery gry, wersje Fabric, mody, RAM oraz konfiguracje HUD dla każdego profilu.'
                    : 'Isolated game directories, Fabric versions, mods, RAM, and HUD layouts per profile.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportProfile}
                  className="hidden"
                />
                <button
                  onClick={() => importInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm font-medium whitespace-nowrap"
                >
                  {t('importProfile')}
                </button>
                <button
                  onClick={() => {
                    if (newProfileOpen) {
                      setNewProfileOpen(false);
                      setEditingProfileId(null);
                    } else {
                      openProfileCreator();
                    }
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('createProfile')}</span>
                </button>
              </div>
            </div>

            {newProfileOpen && (
              <form
                onSubmit={handleSaveCustomProfile}
                className="rounded-xl border border-violet-500/40 bg-white dark:bg-[#0e0e16] p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {editingProfileId
                        ? lang === 'pl'
                          ? 'Edycja własnego profilu'
                          : 'Edit Custom Profile'
                        : lang === 'pl'
                        ? 'Kreator własnego profilu (instancja w devus/profiles/)'
                        : 'Custom Profile Creator (devus/profiles/ instance)'}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {lang === 'pl'
                        ? 'Ustaw dowolną nazwę folderu, wersję Minecraft, Fabric Loader, RAM oraz startowy zestaw modów.'
                        : 'Customize folder name, Minecraft version, Fabric Loader, RAM, and starter mod preset.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewProfileOpen(false);
                      setEditingProfileId(null);
                    }}
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      {lang === 'pl' ? 'Nazwa profilu' : 'Profile name'}
                    </label>
                    <input
                      required
                      value={newProfName}
                      onChange={(e) => setNewProfName(e.target.value)}
                      placeholder="np. Moja Paczka Survival"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      {lang === 'pl' ? 'Folder w ~/devus/profiles/' : 'Folder in ~/devus/profiles/'}
                    </label>
                    <input
                      value={newProfFolderSlug}
                      onChange={(e) => setNewProfFolderSlug(e.target.value)}
                      placeholder={
                        newProfName.trim()
                          ? newProfName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
                          : 'moja-paczka'
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-violet-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Typ</label>
                    <select
                      value={newProfKind}
                      onChange={(e) => setNewProfKind(e.target.value as ClientProfile['kind'])}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                    >
                      <option value="Custom">Custom</option>
                      <option value="PvP">PvP</option>
                      <option value="Survival">Survival</option>
                      <option value="Vanilla">Vanilla</option>
                      <option value="Performance">Performance</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Minecraft</label>
                    <select
                      value={newProfVersion}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewProfVersion(val);
                        const found = versions.find((v) => v.id === val);
                        if (found) setNewProfFabricLoader(found.recommendedFabric);
                      }}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} (Fabric {v.recommendedFabric})
                        </option>
                      ))}
                      <option value="__custom__">
                        {lang === 'pl' ? 'Wpisz inną wersję (np. 1.20.1)...' : 'Enter custom MC version...'}
                      </option>
                    </select>
                    {newProfVersion === '__custom__' && (
                      <input
                        required
                        value={customMcVersionInput}
                        onChange={(e) => setCustomMcVersionInput(e.target.value)}
                        placeholder="np. 1.20.1"
                        className="mt-2 w-full rounded-lg border border-violet-500/50 bg-zinc-900 px-3 py-1.5 text-xs font-mono text-white"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Fabric Loader</label>
                    <input
                      value={newProfFabricLoader}
                      onChange={(e) => setNewProfFabricLoader(e.target.value)}
                      placeholder="0.16.10"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">RAM (MB)</label>
                    <input
                      type="number"
                      min={1024}
                      max={32768}
                      step={512}
                      value={newProfRam}
                      onChange={(e) => setNewProfRam(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  {!editingProfileId ? (
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        {lang === 'pl' ? 'Startowe mody' : 'Starter mods'}
                      </label>
                      <select
                        value={newProfStarterPack}
                        onChange={(e) => setNewProfStarterPack(e.target.value as 'core' | 'clean' | 'copy')}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                      >
                        <option value="core">
                          {lang === 'pl' ? 'Devus Core + Sodium + Lithium' : 'Devus Core + Sodium + Lithium'}
                        </option>
                        <option value="clean">
                          {lang === 'pl' ? 'Czysty Fabric + Devus Mod' : 'Clean Fabric + Devus Mod'}
                        </option>
                        <option value="copy">
                          {lang === 'pl' ? 'Kopiuj z aktywnego profilu' : 'Copy from active profile'}
                        </option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">JVM Args</label>
                      <input
                        value={newProfJvmArgs}
                        onChange={(e) => setNewProfJvmArgs(e.target.value)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/80">
                  <span className="text-xs font-mono text-zinc-400">
                    Folder: ~/devus/profiles/
                    {(newProfFolderSlug.trim() || newProfName.trim())
                      .toLowerCase()
                      .replace(/[^a-z0-9_-]+/g, '-')
                      .replace(/^-+|-+$/g, '') || 'custom'}
                    /
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNewProfileOpen(false);
                        setEditingProfileId(null);
                      }}
                      className="px-3.5 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-300 hover:text-white"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
                    >
                      {editingProfileId ? t('save') : lang === 'pl' ? 'Utwórz profil' : 'Create Profile'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {profiles.map((prof) => {
                const isSelected = activeProfile?.id === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`rounded-xl border p-5 transition-colors bg-white dark:bg-[#0e0e16] ${
                      isSelected
                        ? 'border-violet-500/70'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {prof.kind} · {prof.mods.filter((m) => m.enabled).length}/{prof.mods.length}{' '}
                          {lang === 'pl' ? 'modów' : 'mods'} · {prof.cloudSync ? 'Cloud Sync ON' : 'Local Only'}
                        </p>
                        <h3 className="mt-1 text-lg font-semibold truncate">{prof.name}</h3>
                        <p className="mt-1 text-xs font-mono text-zinc-400">
                          MC {prof.minecraftVersion} · Fabric {prof.fabricLoaderVersion} ·{' '}
                          {Math.round(prof.ramMb / 1024)} GB RAM
                        </p>
                        <p className="mt-1 text-xs font-mono text-zinc-500 flex items-center gap-1.5 truncate">
                          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{prof.gameDir}</span>
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setActiveProfileId(prof.id);
                          handleLaunchGame(prof);
                        }}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold shrink-0"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>{lang === 'pl' ? 'Graj' : 'Play'}</span>
                      </button>
                    </div>

                    <div className="mt-4 pt-4 border-t border-zinc-200 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          onClick={() => setActiveProfileId(prof.id)}
                          className={`font-medium ${isSelected ? 'text-violet-400' : 'text-zinc-400 hover:text-zinc-200'}`}
                        >
                          {isSelected
                            ? lang === 'pl'
                              ? 'Aktywny'
                              : 'Active'
                            : lang === 'pl'
                            ? 'Wybierz'
                            : 'Select'}
                        </button>
                        <button
                          onClick={() => {
                            setActiveProfileId(prof.id);
                            setTargetModProfileIds([prof.id]);
                            setTab('mods');
                          }}
                          className="text-violet-300 hover:text-violet-200 font-medium flex items-center gap-1"
                        >
                          <Package className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'pl' ? `Mody (${prof.mods.length})` : `Mods (${prof.mods.length})`}
                          </span>
                        </button>
                        <button
                          onClick={() => openProfileCreator(prof)}
                          className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{lang === 'pl' ? 'Edytuj' : 'Edit'}</span>
                        </button>
                        <button
                          onClick={() =>
                            saveProfile({
                              ...prof,
                              id: undefined,
                              name: `${prof.name} Copy`,
                              gameDir: `${prof.gameDir}-copy`,
                            })
                          }
                          className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t('duplicate')}</span>
                        </button>
                        <button
                          onClick={() => handleExportProfile(prof)}
                          className="text-zinc-400 hover:text-zinc-200"
                        >
                          {t('exportProfile')}
                        </button>
                        {window.devusDesktop?.openInstanceFolder && (
                          <button
                            onClick={() =>
                              window.devusDesktop?.openInstanceFolder?.({
                                profileId: prof.id,
                                profileName: prof.name,
                                gameDir: prof.gameDir,
                              })
                            }
                            className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Folder</span>
                          </button>
                        )}
                      </div>

                      {profiles.length > 1 && (
                        <button
                          onClick={() => deleteProfile(prof.id)}
                          aria-label={`Delete ${prof.name}`}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= VERSIONS TAB ================= */}
        {tab === 'versions' && (
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">
                  {lang === 'pl' ? 'Instalator Minecraft & Fabric' : 'Minecraft & Fabric Installer'}
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {lang === 'pl'
                    ? 'Oficjalne manifesty Mojang + Fabric Loader. Wersje 26.3+ wymagają zatwierdzonego buildu Devus Client.'
                    : 'Official Mojang manifests + Fabric Loader. Unverified builds remain locked until QA completion.'}
                </p>
              </div>
              <div className="text-xs font-mono text-zinc-400">
                Mojang Live: {liveMojangLatest || '1.21.11'} · Fabric Meta: {liveFabricLatest || '0.16.14'}
              </div>
            </div>

            {installJob && (
              <div className="rounded-xl border border-violet-500/40 bg-[#120e1e] p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-violet-200">
                    {lang === 'pl' ? `Instalowanie Minecraft ${installJob.versionId} + Fabric...` : `Installing Minecraft ${installJob.versionId} + Fabric...`}
                  </span>
                  <div className="flex items-center gap-4 font-mono text-xs text-zinc-300">
                    <span>{installJob.speedMbps} MB/s</span>
                    <span>ETA {installJob.etaSec}s</span>
                    <span>{installJob.pct}%</span>
                    <button
                      onClick={() => {
                        installCancelRef.current = true;
                      }}
                      className="text-rose-400 hover:text-rose-300 font-sans font-medium"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div className="h-full bg-violet-500 transition-all" style={{ width: `${installJob.pct}%` }} />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-4">Minecraft</th>
                    <th className="py-3 px-4">Fabric Loader</th>
                    <th className="py-3 px-4">Java</th>
                    <th className="py-3 px-4">SHA-256</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">{lang === 'pl' ? 'Akcje' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
                  {versions.map((ver) => (
                    <tr key={ver.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                      <td className="py-3 px-4 font-semibold font-mono">
                        {ver.id}{' '}
                        <span className="text-xs font-sans font-normal text-zinc-500">· {ver.releasedAt}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-400">{ver.recommendedFabric}</td>
                      <td className="py-3 px-4 font-mono text-zinc-400">Java {ver.recommendedJava}</td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-500">
                        {ver.sha256.slice(0, 12)}... ({ver.sizeMb} MB)
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {!ver.devusBuildReady ? (
                          <span className="text-amber-400">{t('unreleasedBuild')}</span>
                        ) : ver.installed ? (
                          <span className="text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {t('installed')} {ver.integrityVerified ? '(SHA OK)' : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="text-zinc-400">{t('available')}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {ver.installed ? (
                            <>
                              <button
                                onClick={async () => {
                                  await runVersionAction(ver.id, 'repair');
                                  notify(`Naprawiono i zweryfikowano pliki Minecraft ${ver.id}.`);
                                }}
                                className="px-2.5 py-1.5 rounded-md border border-zinc-700 hover:border-violet-500 text-xs font-medium flex items-center gap-1"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                                <span>{t('repairInstall')}</span>
                              </button>
                              <button
                                onClick={() => runVersionAction(ver.id, 'uninstall')}
                                className="px-2.5 py-1.5 rounded-md border border-zinc-800 hover:border-rose-500/60 text-xs text-rose-400"
                              >
                                {t('uninstall')}
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => handleInstallVersion(ver)}
                              disabled={!ver.devusBuildReady || Boolean(installJob)}
                              className="px-3 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{t('installVersion')}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================= MODS TAB ================= */}
        {tab === 'mods' && activeProfile && (
          <div className="max-w-6xl mx-auto space-y-8">
            <input
              ref={modFileInputRef}
              type="file"
              accept=".jar"
              multiple
              onChange={handleWebModFilesSelected}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">
                  {lang === 'pl' ? 'Mody dla każdej instancji & Modrinth' : 'Per-Instance & Modrinth Mod Manager'}
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {activeProfile.name} (MC {activeProfile.minecraftVersion}) · {activeProfile.gameDir} ·{' '}
                  {activeProfile.mods.length} {lang === 'pl' ? 'modów' : 'mods'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={lang === 'pl' ? 'Wybierz instancję' : 'Select instance'}
                  value={activeProfile.id}
                  onChange={(e) => {
                    const id = e.target.value;
                    setActiveProfileId(id);
                    setTargetModProfileIds([id]);
                  }}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (MC {p.minecraftVersion} · {p.mods.length} modów)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddLocalJarMods}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'pl' ? 'Dodaj plik .jar' : 'Add .jar File'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomUrlOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-semibold text-zinc-200"
                >
                  <LinkIcon className="w-3.5 h-3.5 text-violet-400" />
                  <span>{lang === 'pl' ? 'Dodaj z linku / ID' : 'Add via URL / Slug'}</span>
                </button>
                {window.devusDesktop?.openInstanceFolder && (
                  <button
                    type="button"
                    onClick={() =>
                      window.devusDesktop?.openInstanceFolder?.({
                        profileId: activeProfile.id,
                        profileName: activeProfile.name,
                        gameDir: activeProfile.gameDir,
                      })
                    }
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-semibold text-zinc-200"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-violet-400" />
                    <span>mods/</span>
                  </button>
                )}
              </div>
            </div>

            {/* Target Instances Multi-Selector */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-300 mr-1">
                  {lang === 'pl' ? 'Instaluj nowe mody do instancji:' : 'Target instances for new mods:'}
                </span>
                {profiles.map((p) => {
                  const checked = getEffectiveTargetIds().includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setTargetModProfileIds((prev) => {
                          const cur = prev.length > 0 ? prev : [activeProfile.id];
                          if (cur.includes(p.id)) {
                            const next = cur.filter((id) => id !== p.id);
                            return next.length > 0 ? next : [p.id];
                          }
                          return [...cur, p.id];
                        });
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                        checked
                          ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {p.name} ({p.minecraftVersion})
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  const allIds = profiles.map((p) => p.id);
                  const allSelected = allIds.every((id) => getEffectiveTargetIds().includes(id));
                  setTargetModProfileIds(allSelected ? [activeProfile.id] : allIds);
                }}
                className="text-xs font-semibold text-violet-400 hover:text-violet-300 whitespace-nowrap"
              >
                {profiles.every((p) => getEffectiveTargetIds().includes(p.id))
                  ? lang === 'pl'
                    ? 'Tylko aktywna instancja'
                    : 'Active instance only'
                  : lang === 'pl'
                  ? 'Zaznacz wszystkie instancje'
                  : 'Select all instances'}
              </button>
            </div>

            {customUrlOpen && (
              <form
                onSubmit={handleInstallCustomOrModrinthUrl}
                className="rounded-xl border border-violet-500/40 bg-[#0e0e16] p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
              >
                <div className="md:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">
                    {lang === 'pl'
                      ? 'Link Modrinth, slug moda (np. sodium) lub bezpośredni link .jar'
                      : 'Modrinth URL, mod slug (e.g. sodium), or direct .jar URL'}
                  </label>
                  <input
                    required
                    value={customModInput}
                    onChange={(e) => setCustomModInput(e.target.value)}
                    placeholder="https://modrinth.com/mod/sodium lub link .jar"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    {lang === 'pl' ? 'Nazwa (opcjonalnie)' : 'Display name (optional)'}
                  </label>
                  <input
                    value={customModName}
                    onChange={(e) => setCustomModName(e.target.value)}
                    placeholder="np. Mój Mod"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  {lang === 'pl' ? 'Dodaj do wybranych instancji' : 'Add to Selected Instances'}
                </button>
              </form>
            )}

            {/* Installed Profile Mods */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  {lang === 'pl'
                    ? `Mody zainstalowane w instancji: ${activeProfile.name}`
                    : `Mods installed in ${activeProfile.name}`}
                </h2>
                <span className="text-xs font-mono text-zinc-500">{activeProfile.gameDir}/mods/</span>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e16]">
                {activeProfile.mods.map((mod) => (
                  <div key={mod.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {mod.iconUrl ? (
                        <img
                          src={mod.iconUrl}
                          alt={mod.name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover border border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg border border-zinc-800 bg-zinc-900 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-violet-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm">{mod.name}</span>
                          <span className="text-xs font-mono text-zinc-500">
                            v{mod.version} · {mod.sizeMb} MB · SHA {mod.sha256}
                          </span>
                          {mod.source === 'modrinth' && (
                            <span className="text-[11px] font-mono text-emerald-400">· Modrinth</span>
                          )}
                          {mod.source === 'custom' && (
                            <span className="text-[11px] font-mono text-violet-400">
                              · {mod.fileName || 'Custom .jar'}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                          {lang === 'pl' ? mod.descriptionPl : mod.descriptionEn}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        disabled={mod.required}
                        onClick={() => {
                          const nextMods = activeProfile.mods.map((m) =>
                            m.id === mod.id ? { ...m, enabled: !m.enabled } : m
                          );
                          saveProfile({ ...activeProfile, mods: nextMods });
                        }}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          mod.enabled
                            ? 'bg-violet-600/20 text-violet-300 border border-violet-500/40'
                            : 'bg-zinc-900 text-zinc-400 border border-zinc-700'
                        } ${mod.required ? 'opacity-60 cursor-not-allowed' : 'hover:border-violet-400'}`}
                      >
                        {mod.required ? 'REQUIRED' : mod.enabled ? 'ENABLED' : 'DISABLED'}
                      </button>
                      {!mod.required && (
                        <button
                          onClick={async () => {
                            const nextMods = activeProfile.mods.filter((m) => m.id !== mod.id);
                            await saveProfile({ ...activeProfile, mods: nextMods });
                            if (mod.fileName && window.devusDesktop?.removeModJarFile) {
                              await window.devusDesktop.removeModJarFile({
                                profileId: activeProfile.id,
                                profileName: activeProfile.name,
                                gameDir: activeProfile.gameDir,
                                fileName: mod.fileName,
                              });
                            }
                            notify(lang === 'pl' ? `Usunięto mod ${mod.name}.` : `Removed ${mod.name}.`);
                          }}
                          aria-label={`Remove ${mod.name}`}
                          className="p-1.5 rounded-lg border border-zinc-800 hover:border-rose-500/60 text-zinc-400 hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Real Modrinth Fabric Browser */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {lang === 'pl' ? 'Przeglądarka Modrinth (Fabric)' : 'Modrinth Browser (Fabric)'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {lang === 'pl'
                      ? `Pobieranie kompatybilnych wersji .jar oraz wymaganych bibliotek prosto z Modrinth dla Minecraft ${activeProfile.minecraftVersion}.`
                      : `Fetches compatible Fabric .jar builds and required dependencies straight from Modrinth for Minecraft ${activeProfile.minecraftVersion}.`}
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runModrinthSearch(modrinthQuery);
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <select
                    aria-label="Sortuj wyniki Modrinth"
                    value={modrinthSort}
                    onChange={(e) => {
                      const nextSort = e.target.value as typeof modrinthSort;
                      setModrinthSort(nextSort);
                      runModrinthSearch(modrinthQuery, nextSort);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200"
                  >
                    <option value="downloads">{lang === 'pl' ? 'Najpopularniejsze' : 'Most downloaded'}</option>
                    <option value="relevance">{lang === 'pl' ? 'Trafność' : 'Relevance'}</option>
                    <option value="updated">{lang === 'pl' ? 'Ostatnio zaktualizowane' : 'Recently updated'}</option>
                    <option value="newest">{lang === 'pl' ? 'Najnowsze' : 'Newest'}</option>
                  </select>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={modrinthQuery}
                      onChange={(e) => setModrinthQuery(e.target.value)}
                      placeholder={lang === 'pl' ? 'Szukaj na Modrinth (np. sodium, iris)...' : 'Search Modrinth...'}
                      className="pl-8 pr-3 py-2 w-64 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white placeholder:text-zinc-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={modrinthLoading}
                    className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
                  >
                    {modrinthLoading ? (lang === 'pl' ? 'Szukam...' : 'Searching...') : lang === 'pl' ? 'Szukaj' : 'Search'}
                  </button>
                </form>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[
                  ['Popularne', ''],
                  ['Sodium', 'sodium'],
                  ['Lithium', 'lithium'],
                  ['Iris Shaders', 'iris'],
                  ['Mod Menu', 'modmenu'],
                  ['Continuity', 'continuity'],
                  ['AppleSkin', 'appleskin'],
                  ['Entity Culling', 'entityculling'],
                  ['Zoomify', 'zoomify'],
                  ['ImmediatelyFast', 'immediatelyfast'],
                  ['Simple Voice Chat', 'simple-voice-chat'],
                ].map(([label, q]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setModrinthQuery(q);
                      runModrinthSearch(q);
                    }}
                    className="px-3 py-1 rounded-md border border-zinc-800 bg-zinc-900/70 hover:border-violet-500/50 text-xs text-zinc-300 hover:text-white transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>

              {modrinthError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200">
                  {modrinthError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {modrinthResults.map((hit) => {
                  const targetIds = getEffectiveTargetIds();
                  const targetProfiles = profiles.filter((p) => targetIds.includes(p.id));
                  const alreadyInstalledInAllTargets =
                    targetProfiles.length > 0 &&
                    targetProfiles.every((p) =>
                      p.mods.some((m) => m.slug === hit.slug || m.modrinthProjectId === hit.projectId)
                    );
                  const isInstalling = installingModId === hit.projectId;
                  const dlLabel =
                    hit.downloads >= 1_000_000
                      ? `${(hit.downloads / 1_000_000).toFixed(1)}M`
                      : hit.downloads >= 1_000
                      ? `${Math.round(hit.downloads / 1_000)}k`
                      : String(hit.downloads);

                  return (
                    <div
                      key={hit.projectId}
                      className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        {hit.iconUrl ? (
                          <img
                            src={hit.iconUrl}
                            alt={hit.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4 text-violet-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-sm text-white truncate">{hit.title}</h3>
                          <p className="text-[11px] font-mono text-zinc-400 truncate">
                            by {hit.author} · {dlLabel} downloads
                          </p>
                          <p className="mt-1.5 text-xs text-zinc-400 line-clamp-2">{hit.description}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                        <a
                          href={`https://modrinth.com/mod/${hit.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-zinc-400 hover:text-violet-300 flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Modrinth</span>
                        </a>
                        <button
                          type="button"
                          disabled={alreadyInstalledInAllTargets || isInstalling}
                          onClick={async () => {
                            try {
                              setInstallingModId(hit.projectId);
                              const res = await installModrinthMod({
                                profileIds: targetIds,
                                projectId: hit.projectId,
                                slug: hit.slug,
                                title: hit.title,
                                description: hit.description,
                                iconUrl: hit.iconUrl,
                                author: hit.author,
                              });
                              const depSuffix =
                                res.addedDependencies && res.addedDependencies.length > 0
                                  ? ` (+ ${res.addedDependencies.join(', ')})`
                                  : '';
                              notify(
                                lang === 'pl'
                                  ? `Dodano ${hit.title} z Modrinth do ${
                                      targetProfiles.length === 1
                                        ? targetProfiles[0].name
                                        : `${targetProfiles.length} instancji`
                                    }${depSuffix}.`
                                  : `Added ${hit.title} from Modrinth to ${
                                      targetProfiles.length === 1
                                        ? targetProfiles[0].name
                                        : `${targetProfiles.length} instances`
                                    }${depSuffix}.`
                              );
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Failed to install Modrinth mod');
                            } finally {
                              setInstallingModId(null);
                            }
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            alreadyInstalledInAllTargets
                              ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                              : 'bg-violet-600 hover:bg-violet-500 text-white'
                          }`}
                        >
                          {alreadyInstalledInAllTargets ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{lang === 'pl' ? 'Dodany' : 'Added'}</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>
                                {isInstalling
                                  ? lang === 'pl'
                                    ? 'Instaluję...'
                                    : 'Adding...'
                                  : targetProfiles.length > 1
                                  ? lang === 'pl'
                                    ? `Dodaj (${targetProfiles.length})`
                                    : `Add (${targetProfiles.length})`
                                  : lang === 'pl'
                                  ? 'Dodaj do profilu'
                                  : 'Add to Profile'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= COSMETICS ARMORY TAB (MICROSOFT ACCOUNT BOUND) ================= */}
        {tab === 'cosmetics' && (
          <div className="max-w-7xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">
                  {lang === 'pl' ? 'Kosmetyki Konta Microsoft' : 'Microsoft Account Cosmetics'}
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('cosmeticsBoundNote')}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={async () => {
                    setSyncingDevice(true);
                    await simulateNewDeviceSync();
                    setSyncingDevice(false);
                    notify(
                      lang === 'pl'
                        ? 'Zasymulowano reinstalację / nowe urządzenie: wszystkie kosmetyki pobrane automatycznie z Devus API dla UUID konta Microsoft.'
                        : 'Simulated new device / reinstall: all cosmetics re-synced automatically from Devus API for your Microsoft UUID.'
                    );
                  }}
                  disabled={!activeAccount || syncingDevice}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-violet-500/40 bg-violet-950/30 hover:bg-violet-900/40 text-xs font-semibold text-violet-200 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingDevice ? 'animate-spin' : ''}`} />
                  <span>
                    {lang === 'pl' ? 'Symuluj nowe urządzenie / reinstalację' : 'Simulate New Device / Reinstall Sync'}
                  </span>
                </button>
                {activeAccount &&
                  ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(activeAccount.role) && (
                    <button
                      onClick={() => setActiveApp('studio')}
                      className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      {lang === 'pl' ? 'Otwórz Cosmetics Studio' : 'Open Cosmetics Studio'}
                    </button>
                  )}
              </div>
            </div>

            {/* UUID Binding Proof Banner */}
            {activeAccount && cosmeticSync && (
              <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
                <div className="space-y-0.5">
                  <div className="text-zinc-400">
                    MS Account: <span className="text-zinc-100">{activeAccount.gamertag}</span> · MC UUID:{' '}
                    <span className="text-violet-300">{activeAccount.minecraftUuid}</span>
                  </div>
                  <div className="text-zinc-500">
                    Device: <span className="text-zinc-300">{deviceId}</span> · Sync Revision:{' '}
                    <span className="text-emerald-400">#{cosmeticSync.syncRevision}</span> · Proof:{' '}
                    <span className="text-zinc-300">{cosmeticSync.entitlementProof || 'verified'}</span>
                  </div>
                </div>
                {lastSyncBanner && <span className="text-emerald-400">Listener Active · {lastSyncBanner}</span>}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* 3D Preview Column */}
              <div className="lg:col-span-5 space-y-3">
                <MinecraftCharacter3D
                  skinPreset={activeAccount?.skinPreset || 'obsidian'}
                  skinAccentHex={activeAccount?.skinAccentHex}
                  equipped={equippedObjects}
                  pose={cosPose}
                  height={440}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                    {(['showcase', 'idle', 'walk', 'jump'] as CharacterPose[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => setCosPose(p)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                          cosPose === p ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">3D Drag & Scroll</span>
                </div>
              </div>

              {/* Cosmetics Grid Column */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800 w-fit">
                  {(['all', 'capes', 'hats', 'wings', 'auras', 'particles'] as const).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCosCategory(cat)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                        cosCategory === cat ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredCosmetics.map((item: CosmeticItem) => {
                    const owned = ownedSet.has(item.id);
                    const equipped = activeAccount?.equippedCosmetics[item.category] === item.id;
                    const fav = favSet.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-4 bg-[#0e0e16] flex flex-col justify-between gap-3 ${
                          equipped ? 'border-violet-500' : 'border-zinc-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono text-zinc-400">
                              {item.category} · {item.rarity}
                            </span>
                            <button
                              onClick={() => equipCosmetic(item.category, item.id, 'favorite')}
                              aria-label={`Favorite ${item.name}`}
                              className={fav ? 'text-pink-400' : 'text-zinc-600 hover:text-zinc-300'}
                            >
                              <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center gap-3">
                            <span
                              className="w-8 h-8 rounded-lg border border-white/10 shrink-0"
                              style={{
                                background: `linear-gradient(135deg, ${item.primaryColor}, ${item.secondaryColor}, ${item.accentColor})`,
                              }}
                            />
                            <div className="min-w-0">
                              <h3 className="font-semibold text-sm truncate">{item.name}</h3>
                              <p className="text-xs text-zinc-400 line-clamp-2">
                                {lang === 'pl' ? item.descriptionPl : item.descriptionEn}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                          <span className="text-xs font-mono text-zinc-500">
                            {owned
                              ? lang === 'pl'
                                ? 'Przypisany do konta MS'
                                : 'Bound to MS Account'
                              : item.rarity === 'Exclusive'
                              ? 'Studio Grant Only'
                              : 'Available to bind'}
                          </span>
                          {owned ? (
                            <button
                              onClick={() =>
                                equipCosmetic(item.category, equipped ? undefined : item.id, equipped ? 'unequip' : 'equip')
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                                equipped
                                  ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                                  : 'bg-violet-600 hover:bg-violet-500 text-white'
                              }`}
                            >
                              {equipped ? (lang === 'pl' ? 'Zdejmij' : 'Unequip') : lang === 'pl' ? 'Załóż' : 'Equip'}
                            </button>
                          ) : item.rarity !== 'Exclusive' ? (
                            <button
                              onClick={() => unlockCosmetic(item.id)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-violet-600 text-xs font-semibold text-white transition-colors"
                            >
                              {lang === 'pl' ? 'Przypisz do konta' : 'Claim to Account'}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= NEWS & RELEASES TAB ================= */}
        {tab === 'news' && (
          <div className="max-w-5xl mx-auto space-y-8">
            <div>
              <h1 className="text-2xl font-bold">{t('navNews')}</h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {lang === 'pl'
                  ? 'Komunikaty Devus Studio oraz historia wydań GitHub Releases.'
                  : 'Devus Studio announcements and verified GitHub Releases changelog.'}
              </p>
            </div>
            <div className="space-y-4">
              {news.map((n) => (
                <article
                  key={n.id}
                  className="rounded-xl border border-zinc-800 bg-[#0e0e16] overflow-hidden grid grid-cols-1 md:grid-cols-3"
                >
                  {n.imageUrl && (
                    <img
                      src={n.imageUrl}
                      alt={lang === 'pl' ? n.titlePl : n.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-44 md:h-full object-cover"
                    />
                  )}
                  <div className="p-5 md:col-span-2 flex flex-col justify-center space-y-2">
                    <p className="text-xs text-zinc-400">
                      {n.category} · {n.publishedAt} · {n.author}
                    </p>
                    <h2 className="text-lg font-semibold">{lang === 'pl' ? n.titlePl : n.titleEn}</h2>
                    <p className="text-sm text-zinc-400">{lang === 'pl' ? n.summaryPl : n.summaryEn}</p>
                  </div>
                </article>
              ))}
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold">GitHub Releases Manifest</h2>
              <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[#0e0e16]">
                {releases.map((rel) => (
                  <div key={rel.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">
                        Devus {rel.component} v{rel.version}{' '}
                        <span className="text-xs font-mono text-violet-400">· {rel.channel}</span>
                        {rel.rolledBack && <span className="text-xs text-rose-400"> · ROLLED BACK</span>}
                      </p>
                      <p className="mt-1 text-xs text-zinc-400">
                        {lang === 'pl' ? rel.changelogPl : rel.changelogEn}
                      </p>
                      <p className="mt-1 text-xs font-mono text-zinc-500">
                        Tag: {rel.githubTag} · SHA-256: {rel.sha256.slice(0, 16)}... · {rel.platforms.join(', ')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= SETTINGS TAB ================= */}
        {tab === 'settings' && launcherSettings && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{t('navSettings')}</h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {t('javaSettings')} · {t('ramAllocation')} · GitHub Releases
                </p>
              </div>
              <button
                onClick={() => setShowRepoModal(true)}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-medium"
              >
                {t('repoArch')}
              </button>
            </div>

            {/* Active Account & Role Access */}
            <section className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-base text-white">
                    {lang === 'pl' ? 'Konto Minecraft / Microsoft & Uprawnienia' : 'Minecraft / Microsoft Account & Role'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {lang === 'pl'
                      ? 'Zakładki Cosmetics Studio oraz Devus Admin są widoczne wyłącznie dla kont z rolą Admin.'
                      : 'Cosmetics Studio and Devus Admin tabs are visible only to Admin accounts.'}
                  </p>
                </div>
                {activeAccount && (
                  <span className="px-2.5 py-1 rounded-md border border-violet-500/40 bg-violet-950/30 text-xs font-mono text-violet-200">
                    {activeAccount.minecraftNick} · {activeAccount.role}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {accountsPublic.map((acc) => {
                  const isCurrent = activeAccount?.id === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={isCurrent || acc.blocked}
                      onClick={async () => {
                        try {
                          await loginWithMicrosoft({ accountId: acc.id });
                          notify(
                            lang === 'pl'
                              ? `Przełączono na konto ${acc.minecraftNick} (${acc.role}).`
                              : `Switched to ${acc.minecraftNick} (${acc.role}).`
                          );
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Account switch failed');
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        isCurrent
                          ? 'border-violet-500 bg-violet-600/20 text-white'
                          : 'border-zinc-700 bg-zinc-900 hover:border-violet-500 text-zinc-300 disabled:opacity-40'
                      }`}
                    >
                      {acc.minecraftNick} ({acc.role})
                    </button>
                  );
                })}
              </div>
            </section>

            {/* RAM & Java */}
            <section className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-4">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-violet-400" />
                <span>{t('javaSettings')} & {t('ramAllocation')}</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Java Executable Path</label>
                  <input
                    value={launcherSettings.javaPath}
                    onChange={(e) => updateLauncherSettings({ javaPath: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">JVM Preset</label>
                  <select
                    value={launcherSettings.jvmPreset}
                    onChange={(e) =>
                      updateLauncherSettings({ jvmPreset: e.target.value as typeof launcherSettings.jvmPreset })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="G1GC-LowLatency">G1GC Low Latency (Recommended)</option>
                    <option value="Aikar">Aikar Flags</option>
                    <option value="ZGC-Gen">Generational ZGC (Java 21+)</option>
                    <option value="Custom">Custom Arguments</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span>{t('ramAllocation')}</span>
                  <span className="font-mono text-violet-300 font-semibold">
                    {Math.round(launcherSettings.defaultRamMb / 1024)} GB ({launcherSettings.defaultRamMb} MB)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[2048, 3072, 4096, 6144, 8192, 10240, 12288, 16384].map((mb) => (
                    <button
                      key={mb}
                      onClick={() => updateLauncherSettings({ defaultRamMb: mb })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono border ${
                        launcherSettings.defaultRamMb === mb
                          ? 'bg-violet-600 border-violet-500 text-white'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {mb / 1024} GB
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Custom JVM Arguments</label>
                <input
                  value={launcherSettings.customJvmArgs}
                  onChange={(e) => updateLauncherSettings({ customJvmArgs: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-200"
                />
              </div>
            </section>

            {/* Launcher Preferences */}
            <section className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-4">
              <h2 className="font-semibold text-base">
                {lang === 'pl' ? 'Język, Motyw i Aktualizacje' : 'Language, Theme & Updates'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Language / Język</label>
                  <select
                    value={launcherSettings.language}
                    onChange={(e) => updateLauncherSettings({ language: e.target.value as 'pl' | 'en' })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="pl">Polski</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Theme / Motyw</label>
                  <select
                    value={launcherSettings.theme}
                    onChange={(e) =>
                      updateLauncherSettings({ theme: e.target.value as typeof launcherSettings.theme })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="devus-obsidian">Devus Obsidian (Dark Neon)</option>
                    <option value="devus-amethyst">Devus Amethyst</option>
                    <option value="devus-light">Clean Light</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">GitHub Update Channel</label>
                  <select
                    value={launcherSettings.updateChannel}
                    onChange={(e) =>
                      updateLauncherSettings({ updateChannel: e.target.value as typeof launcherSettings.updateChannel })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="Stable">Stable</option>
                    <option value="Beta">Beta</option>
                    <option value="Dev">Dev</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    {lang === 'pl' ? 'Repozytorium GitHub do Auto-Aktualizacji (owner/repo)' : 'GitHub Auto-Update Repository (owner/repo)'}
                  </label>
                  <input
                    value={launcherSettings.githubRepo || ''}
                    onChange={(e) => updateLauncherSettings({ githubRepo: e.target.value })}
                    placeholder="owner/repo"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-500"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    onClick={async () => {
                      const repo = (launcherSettings.githubRepo || '').trim();
                      if (!repo) {
                        notify(lang === 'pl' ? 'Wpisz najpierw repozytorium owner/repo.' : 'Enter your owner/repo first.');
                        return;
                      }
                      const res = await checkGithubUpdate(repo);
                      if (res) {
                        notify(
                          res.updateAvailable
                            ? `Dostępna aktualizacja v${res.latestVersion}!`
                            : `Wersja v${res.currentVersion} jest aktualna.`
                        );
                      } else {
                        notify(lang === 'pl' ? 'Niepoprawny format repozytorium (owner/repo).' : 'Invalid repo format (owner/repo).');
                      }
                    }}
                    disabled={checkingGithubUpdate}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-violet-600 text-white text-xs font-semibold transition-colors"
                  >
                    {checkingGithubUpdate
                      ? lang === 'pl' ? 'Sprawdzanie...' : 'Checking...'
                      : lang === 'pl' ? 'Sprawdź nowy Release na GitHub' : 'Check GitHub Releases Now'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {(
                  [
                    ['autoDetectJava', lang === 'pl' ? 'Automatyczne wykrywanie Java' : 'Auto-detect Java'],
                    ['autoDownloadJava', lang === 'pl' ? 'Pobieraj wymaganą Java' : 'Auto-download required Java'],
                    ['autoUpdates', lang === 'pl' ? 'Automatyczne aktualizacje GitHub' : 'Automatic GitHub updates'],
                    ['autoIntegrityCheck', lang === 'pl' ? 'Weryfikacja sum SHA-256 przy starcie' : 'Verify SHA-256 on launch'],
                    ['minimizeOnLaunch', lang === 'pl' ? 'Minimalizuj launcher po starcie' : 'Minimize launcher on launch'],
                    ['debugMode', lang === 'pl' ? 'Tryb debugowania logów' : 'Debug log mode'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(launcherSettings[key])}
                      onChange={(e) => updateLauncherSettings({ [key]: e.target.checked })}
                      className="accent-violet-600 w-4 h-4"
                    />
                  </label>
                ))}
              </div>
            </section>

            {/* Desktop Installer Download Center */}
            <section className="rounded-xl border border-violet-500/35 bg-[#0e0e16] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-base flex items-center gap-2 text-white">
                    <MonitorDown className="w-4 h-4 text-violet-400" />
                    <span>
                      {lang === 'pl'
                        ? 'Instalator Aplikacji Desktopowej (Launcher + Client + Studio + Admin)'
                        : 'Desktop Application Installer (Launcher + Client + Studio + Admin)'}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    {lang === 'pl'
                      ? 'Zainstaluj cały ekosystem na pulpicie lub zbuduj natywne pakiety .exe / .msi / .AppImage / .deb / .dmg z katalogu desktop/electron.'
                      : 'Install the full ecosystem to your desktop or build native .exe / .msi / .AppImage / .deb / .dmg packages from desktop/electron.'}
                  </p>
                </div>
                <PWAInstallButton lang={lang} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">Windows 10 / 11</p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {lang === 'pl'
                        ? 'Tworzy skrót na Pulpicie i w Menu Start oraz uruchamia Devus jako samodzielne okno.'
                        : 'Creates Desktop & Start Menu shortcuts and launches Devus as a standalone window.'}
                    </p>
                    <p className="mt-2 text-[11px] font-mono text-zinc-500">Native build: .exe (NSIS) · .msi</p>
                  </div>
                  <a
                    href="/api/v1/installer/download/windows"
                    className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Devus-Setup-Windows.ps1</span>
                  </a>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">Linux (x64 / arm64)</p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {lang === 'pl'
                        ? 'Dodaje wpis ~/.local/share/applications/devus-client.desktop do menu aplikacji.'
                        : 'Installs ~/.local/share/applications/devus-client.desktop entry.'}
                    </p>
                    <p className="mt-2 text-[11px] font-mono text-zinc-500">Native build: .AppImage · .deb</p>
                  </div>
                  <a
                    href="/api/v1/installer/download/linux"
                    className="flex items-center justify-center gap-2 w-full py-2 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-zinc-100 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>devus-setup-linux.sh</span>
                  </a>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">macOS (Apple Silicon & Intel)</p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {lang === 'pl'
                        ? 'Uruchamia Devus Client w dedykowanym oknie aplikacji bez paska przeglądarki.'
                        : 'Launches Devus Client in a dedicated app window on macOS.'}
                    </p>
                    <p className="mt-2 text-[11px] font-mono text-zinc-500">Native build: .dmg</p>
                  </div>
                  <a
                    href="/api/v1/installer/download/macos"
                    className="flex items-center justify-center gap-2 w-full py-2 rounded-lg border border-zinc-700 hover:border-violet-500 bg-zinc-900 text-zinc-100 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Devus-Setup-macOS.command</span>
                  </a>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
                  <span className="flex items-center gap-1.5 font-mono text-violet-300">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Electron Installer Build Kit (desktop/electron) & GitHub Actions CI/CD</span>
                  </span>
                  <div className="flex items-center gap-3">
                    <a
                      href="/api/v1/repo/export.zip"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{lang === 'pl' ? 'Pobierz wszystkie pliki (.zip na GitHub)' : 'Download Repo Files (.zip)'}</span>
                    </a>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          'cd desktop/electron && npm install && npm run dist:win'
                        );
                        notify(lang === 'pl' ? 'Skopiowano komendę builda Electron.' : 'Copied Electron build command.');
                      }}
                      className="flex items-center gap-1 text-zinc-300 hover:text-white"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{lang === 'pl' ? 'Kopiuj' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
                <pre className="text-[11px] font-mono text-zinc-400 overflow-x-auto">
{`desktop/electron/       # Electron + electron-builder (npm run dist:win | dist:linux | dist:mac)
desktop/fabric/         # DevusCosmeticsSyncListener.java (UUID cosmetics sync on MC launch)
.github/workflows/      # devus-release.yml (CI/CD auto-builds .exe, .msi, .AppImage, .deb, .dmg -> GitHub Releases)`}
                </pre>
              </div>
            </section>
          </div>
        )}

      </main>

      {/* Monorepo Architecture Modal */}
      {showRepoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-2xl w-full rounded-xl border border-zinc-800 bg-[#0b0b12] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Devus Ecosystem Monorepo Architecture</h2>
              <button onClick={() => setShowRepoModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="rounded-lg bg-zinc-950 border border-zinc-800 p-4 text-xs font-mono text-zinc-300 overflow-x-auto leading-relaxed">
{`Devus/
├── launcher/          # JavaFX · Microsoft OAuth · Xbox/XSTS · Fabric Installer · Profiles
├── client/            # Fabric Mod · Custom MainMenu · 80+ Modules · HUD · Cosmetics · RPC
├── cosmetics-studio/  # 3D Character Preview · Texture Editor · Animations · Collections
├── admin/             # Central Console · RBAC · GitHub Releases · Audit Logs
├── backend/           # Devus API v1 (/api/v1/auth, cosmetics, profiles, updates, admin)
├── shared/            # Versioned Contracts · Compatibility Matrix (1.0.0) · UUID Ledger
└── .github/workflows/ # Windows (EXE/MSI) · Linux (AppImage/DEB) · macOS (DMG)`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
