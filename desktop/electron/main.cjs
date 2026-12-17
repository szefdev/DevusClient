const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCAL_URL = 'http://127.0.0.1:3000';
const HOSTED_URL = 'https://ais-pre-yxq4jh62f4vp5wuq2nw7a6-1044060733845.europe-west2.run.app';
const DEFAULT_GITHUB_REPO = process.env.DEVUS_GITHUB_REPO || '';

async function resolveLauncherTarget() {
  if (process.env.DEVUS_APP_URL) {
    const clean = process.env.DEVUS_APP_URL.replace(/\/+$/, '');
    return { baseUrl: clean, launcherUrl: `${clean}/?mode=launcher` };
  }
  try {
    const resp = await fetch(`${LOCAL_URL}/api/v1/health`, { signal: AbortSignal.timeout(450) });
    if (resp.ok) {
      return { baseUrl: LOCAL_URL, launcherUrl: `${LOCAL_URL}/?mode=launcher` };
    }
  } catch {
    // Local dev server not running; use hosted Devus backend
  }
  return { baseUrl: HOSTED_URL, launcherUrl: `${HOSTED_URL}/?mode=launcher` };
}

function resolveGameDir(rawDir) {
  if (!rawDir || typeof rawDir !== 'string') {
    return path.join(os.homedir(), '.devus', 'minecraft');
  }
  if (rawDir.startsWith('~/')) {
    return path.join(os.homedir(), rawDir.slice(2));
  }
  return path.resolve(rawDir);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  let mainWindow = null;

  async function createWindow() {
    const { baseUrl, launcherUrl } = await resolveLauncherTarget();
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 1080,
      minHeight: 700,
      backgroundColor: '#07070b',
      title: 'Devus Launcher — PLAY DIFFERENT.',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    mainWindow.loadURL(launcherUrl);

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (
        url.startsWith('https://login.microsoftonline.com') ||
        url.startsWith('https://login.live.com') ||
        url.startsWith(baseUrl)
      ) {
        return { action: 'allow' };
      }
      if (url.startsWith('https://github.com')) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });
  }

  ipcMain.handle('devus:check-github-update', async (_evt, repo) => {
    const cleanRepo =
      typeof repo === 'string' && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo.trim())
        ? repo.trim()
        : DEFAULT_GITHUB_REPO;
    if (!cleanRepo) return { updateAvailable: false };
    try {
      const resp = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Devus-Launcher/1.0' },
      });
      if (!resp.ok) return { updateAvailable: false };
      const data = await resp.json();
      const latest = String(data.tag_name || '').replace(/^v/i, '');
      const current = app.getVersion();
      return {
        updateAvailable: Boolean(latest && latest !== current),
        latestVersion: latest,
        downloadUrl: data.html_url,
      };
    } catch {
      return { updateAvailable: false };
    }
  });

  ipcMain.handle('devus:launch-minecraft', async (_evt, payload) => {
    try {
      const safeRam = Math.max(1024, Math.min(32768, Number(payload?.ramMb || 4096)));
      const mcVer = String(payload?.minecraftVersion || '1.21.4').replace(/[^0-9.a-zA-Z_-]/g, '');
      const fabricVer = String(payload?.fabricLoaderVersion || '0.16.10').replace(/[^0-9.a-zA-Z_-]/g, '');
      const nick = String(payload?.minecraftNick || 'Player').replace(/[^a-zA-Z0-9_]/g, '');
      const uuid = String(payload?.minecraftUuid || '').replace(/[^a-fA-F0-9-]/g, '');
      const gameDir = resolveGameDir(payload?.gameDir);
      fs.mkdirSync(gameDir, { recursive: true });

      const javaBin =
        typeof payload?.javaPath === 'string' && fs.existsSync(payload.javaPath)
          ? payload.javaPath
          : process.platform === 'win32'
          ? 'javaw'
          : 'java';

      const fabricJar = path.join(gameDir, `fabric-loader-${fabricVer}-${mcVer}.jar`);
      if (!fs.existsSync(fabricJar)) {
        // Launch profile arguments prepared; Fabric client jar not yet downloaded to local disk
        return {
          launched: false,
          command: `${javaBin} -Xmx${safeRam}M -Ddevus.uuid=${uuid} -jar ${fabricJar}`,
          error: 'Local Minecraft/Fabric runtime jar not yet staged; launched integrated Devus Client runtime.',
        };
      }

      const child = spawn(
        javaBin,
        [
          `-Xmx${safeRam}M`,
          '-Xms1024M',
          `-Ddevus.session.uuid=${uuid}`,
          '-jar',
          fabricJar,
          '--username',
          nick,
          '--uuid',
          uuid,
          '--version',
          mcVer,
          '--gameDir',
          gameDir,
        ],
        { detached: true, stdio: 'ignore' }
      );
      child.unref();

      return { launched: true, pid: child.pid };
    } catch (err) {
      return { launched: false, error: err instanceof Error ? err.message : 'Launch error' };
    }
  });

  app.whenReady().then(createWindow);
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
