const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCAL_URL = 'http://127.0.0.1:3000';
const DEFAULT_GITHUB_REPO = process.env.DEVUS_GITHUB_REPO || '';

let embeddedHttpServer = null;

function findBundledAppDist() {
  const candidates = [
    path.join(process.resourcesPath || '', 'app-dist'),
    path.join(__dirname, 'app-dist'),
  ];
  for (const dir of candidates) {
    if (
      dir &&
      fs.existsSync(path.join(dir, 'server.cjs')) &&
      fs.existsSync(path.join(dir, 'dist', 'index.html'))
    ) {
      return dir;
    }
  }
  return null;
}

async function resolveLauncherTarget() {
  if (process.env.DEVUS_APP_URL) {
    const clean = process.env.DEVUS_APP_URL.replace(/\/+$/, '');
    return { baseUrl: clean, launcherUrl: `${clean}/?mode=launcher` };
  }

  const bundledDir = findBundledAppDist();
  if (bundledDir) {
    process.env.DEVUS_EMBEDDED = '1';
    process.env.NODE_ENV = 'production';
    const dataDir = path.join(app.getPath('userData'), 'data');
    process.env.DEVUS_DATA_DIR = dataDir;
    const { startServer } = require(path.join(bundledDir, 'server.cjs'));
    const { port, httpServer } = await startServer({
      port: 0,
      host: '127.0.0.1',
      distDir: path.join(bundledDir, 'dist'),
      dataDir,
    });
    embeddedHttpServer = httpServer;
    const baseUrl = `http://127.0.0.1:${port}`;
    return { baseUrl, launcherUrl: `${baseUrl}/?mode=launcher` };
  }

  try {
    const resp = await fetch(`${LOCAL_URL}/api/v1/health`, { signal: AbortSignal.timeout(450) });
    if (resp.ok) {
      return { baseUrl: LOCAL_URL, launcherUrl: `${LOCAL_URL}/?mode=launcher` };
    }
  } catch {
    // Local dev server not running
  }

  return { baseUrl: '', launcherUrl: '' };
}

function renderFallbackErrorHtml(message, targetUrl) {
  const safeMsg = String(message || 'Nie udało się uruchomić interfejsu Devus Launcher.')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeTarget = String(targetUrl || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <title>Devus Launcher</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #07070b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .card { max-width: 520px; background: #0e0e16; border: 1px solid #27272a; border-radius: 16px; padding: 28px; box-shadow: 0 20px 60px rgba(0,0,0,0.55); }
    h1 { margin: 0 0 10px; font-size: 20px; color: #c4b5fd; }
    p { margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: #a1a1aa; }
    code { display: block; padding: 10px 12px; background: #07070b; border: 1px solid #27272a; border-radius: 8px; font-size: 12px; color: #f4f4f5; word-break: break-all; margin-bottom: 16px; }
    button { background: #7c3aed; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; font-weight: 600; cursor: pointer; }
    button:hover { background: #6d28d9; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Devus Launcher — Błąd ładowania</h1>
    <p>${safeMsg}</p>
    ${safeTarget ? `<code>${safeTarget}</code>` : ''}
    <button onclick="location.reload()">Spróbuj ponownie</button>
  </div>
</body>
</html>`;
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
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 1080,
      minHeight: 700,
      backgroundColor: '#07070b',
      title: 'Devus Launcher — PLAY DIFFERENT.',
      icon: path.join(__dirname, 'icon.png'),
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    const showTimer = setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        mainWindow.show();
      }
    }, 1500);

    mainWindow.once('ready-to-show', () => {
      clearTimeout(showTimer);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
      }
    });

    let baseUrl = '';
    let launcherUrl = '';
    try {
      const target = await resolveLauncherTarget();
      baseUrl = target.baseUrl;
      launcherUrl = target.launcherUrl;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await mainWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(renderFallbackErrorHtml(msg, ''))}`
      );
      mainWindow.show();
      return;
    }

    if (!launcherUrl) {
      await mainWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          renderFallbackErrorHtml(
            'Brak wbudowanych zasobów desktop/electron/app-dist i lokalny serwer dev nie działa na porcie 3000.',
            ''
          )
        )}`
      );
      mainWindow.show();
      return;
    }

    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      const html = renderFallbackErrorHtml(
        `Nie udało się załadować interfejsu (${errorCode}: ${errorDescription}).`,
        validatedURL
      );
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    });

    mainWindow.loadURL(launcherUrl);

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (
        url.startsWith('https://login.microsoftonline.com') ||
        url.startsWith('https://login.live.com') ||
        (baseUrl && url.startsWith(baseUrl))
      ) {
        return { action: 'allow' };
      }
      if (url.startsWith('https://github.com') || url.startsWith('https://modrinth.com')) {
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
  app.on('will-quit', () => {
    if (embeddedHttpServer) {
      try {
        embeddedHttpServer.close();
      } catch {
        // Ignore shutdown error
      }
      embeddedHttpServer = null;
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
