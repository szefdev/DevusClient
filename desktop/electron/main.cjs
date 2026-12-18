const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { execFileSync, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const LOCAL_URL = 'http://127.0.0.1:3000';
const DEFAULT_GITHUB_REPO = process.env.DEVUS_GITHUB_REPO || '';

let embeddedHttpServer = null;
let mainWindow = null;
let activeApiBaseUrl = '';

async function reportDevusPresence(playing, info) {
  if (!activeApiBaseUrl) return;
  try {
    await fetch(`${activeApiBaseUrl}/api/v1/presence/devus-client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playing: Boolean(playing),
        minecraftNick: info?.nick || 'Player',
        minecraftUuid: info?.uuid || '',
        profileName: info?.profileName || 'Devus Client',
        mcVersion: info?.mcVersion || '1.21.4',
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Ignore local presence sync network failure
  }
}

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
    process.env.DEVUS_APP_VERSION = app.getVersion();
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

function resolveInstanceDir(rawDir, profileId, profileName) {
  const baseLabel = profileName || String(profileId || 'default').replace(/^prof-/, '');
  const safeSlug =
    String(baseLabel || 'default')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'default';
  const trimmed = typeof rawDir === 'string' ? rawDir.trim() : '';
  if (
    !trimmed ||
    trimmed === '~/.devus/minecraft' ||
    trimmed === '~/devus/profiles' ||
    trimmed.startsWith('~/.devus/instances/')
  ) {
    return path.join(os.homedir(), 'devus', 'profiles', safeSlug);
  }
  if (trimmed.startsWith('~/')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

function emitLaunchProgress(pct, stage) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('devus:launch-progress', { pct, stage });
  }
}

function getMojangOsName() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'osx';
  return 'linux';
}

function isMojangRuleAllowed(rules) {
  if (!Array.isArray(rules) || rules.length === 0) return true;
  const currentOs = getMojangOsName();
  let allowed = false;
  for (const rule of rules) {
    if (rule.features && Object.keys(rule.features).length > 0) {
      continue;
    }
    const osMatch = !rule.os || !rule.os.name || rule.os.name === currentOs;
    const archMatch =
      !rule.os ||
      !rule.os.arch ||
      (rule.os.arch === 'x86'
        ? process.arch === 'ia32'
        : rule.os.arch === 'arm64' || rule.os.arch === 'aarch64'
        ? process.arch === 'arm64'
        : process.arch === 'x64');
    if (osMatch && archMatch) {
      allowed = rule.action === 'allow';
    }
  }
  return allowed;
}

function compareSemver(a, b) {
  const pa = String(a || '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

function getMavenCoordKey(coord, fallbackPath) {
  const raw = String(coord || '').split('@')[0].trim();
  const parts = raw.split(':');
  if (parts.length >= 2 && parts[0] && parts[1]) {
    const group = parts[0].toLowerCase();
    const artifact = parts[1].toLowerCase();
    const classifier = parts[3] ? `:${parts[3].toLowerCase()}` : '';
    return `${group}:${artifact}${classifier}`;
  }
  return String(fallbackPath || raw).replace(/\\/g, '/').toLowerCase();
}

function mavenToPath(coord) {
  const clean = String(coord || '').trim();
  const [withoutExt, extPart] = clean.split('@');
  const ext = extPart || 'jar';
  const parts = withoutExt.split(':');
  const group = parts[0].replace(/\./g, '/');
  const artifact = parts[1];
  const version = parts[2];
  const classifier = parts[3] ? `-${parts[3]}` : '';
  return `${group}/${artifact}/${version}/${artifact}-${version}${classifier}.${ext}`;
}

async function fetchJson(url, headers = {}) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Devus-Launcher/1.0 (devus.studio)', ...headers },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${url}`);
  }
  return resp.json();
}

async function downloadFile(url, destPath, expectedSha1) {
  if (fs.existsSync(destPath)) {
    if (!expectedSha1) return;
    const data = fs.readFileSync(destPath);
    const hash = crypto.createHash('sha1').update(data).digest('hex');
    if (hash.toLowerCase() === expectedSha1.toLowerCase()) return;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Devus-Launcher/1.0 (devus.studio)' },
    redirect: 'follow',
  });
  if (!resp.ok) {
    throw new Error(`Download failed (${resp.status}) for ${url}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  const tmp = `${destPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, destPath);
}

async function runBatch(items, concurrency, worker) {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

function extractArchive(archivePath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  try {
    execFileSync('tar', ['-xf', archivePath, '-C', destDir], { stdio: 'ignore' });
    return;
  } catch {
    if (process.platform === 'win32') {
      const escapedArchive = archivePath.replace(/'/g, "''");
      const escapedDest = destDir.replace(/'/g, "''");
      execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${escapedArchive}', '${escapedDest}', $true)`,
        ],
        { stdio: 'ignore' }
      );
      return;
    }
    throw new Error(`Cannot extract archive: ${archivePath}`);
  }
}

function getJavaMajorVersion(javaExe) {
  try {
    const probeExe =
      process.platform === 'win32' && /javaw\.exe$/i.test(javaExe)
        ? javaExe.replace(/javaw\.exe$/i, 'java.exe')
        : javaExe;
    const out = execFileSync(probeExe, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    return parseJavaMajor(out);
  } catch (err) {
    const stderr = err && err.stderr ? String(err.stderr) : '';
    const stdout = err && err.stdout ? String(err.stdout) : '';
    return parseJavaMajor(stderr + '\n' + stdout);
  }
}

function parseJavaMajor(output) {
  const m = String(output).match(/version\s+"(\d+)(?:\.(\d+))?/);
  if (!m) return 0;
  const first = Number(m[1]);
  if (first === 1 && m[2]) return Number(m[2]);
  return first;
}

function findRecursiveJavaBin(rootDir, exeName) {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  const direct = path.join(rootDir, 'bin', exeName);
  if (fs.existsSync(direct)) return direct;
  try {
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) {
        const sub = path.join(rootDir, e.name);
        const found =
          fs.existsSync(path.join(sub, 'bin', exeName))
            ? path.join(sub, 'bin', exeName)
            : fs.existsSync(path.join(sub, 'Contents', 'Home', 'bin', exeName))
            ? path.join(sub, 'Contents', 'Home', 'bin', exeName)
            : null;
        if (found) return found;
      }
    }
  } catch {
    // Ignore permission errors
  }
  return null;
}

async function ensureJavaRuntime(customPath, requiredMajor = 21) {
  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'java.exe' : 'java';
  const cliName = isWin ? 'java.exe' : 'java';
  const safeMajor = Math.max(17, Number(requiredMajor) || 21);
  const managedRoot = path.join(os.homedir(), 'devus', 'runtime', `jre-${safeMajor}`);

  const candidates = [];
  if (customPath && typeof customPath === 'string' && fs.existsSync(customPath)) {
    const normalizedCustom =
      isWin && /javaw\.exe$/i.test(customPath) && fs.existsSync(customPath.replace(/javaw\.exe$/i, 'java.exe'))
        ? customPath.replace(/javaw\.exe$/i, 'java.exe')
        : customPath;
    candidates.push(normalizedCustom);
  }

  const managed = findRecursiveJavaBin(managedRoot, exeName);
  if (managed) candidates.push(managed);

  if (isWin) {
    const localApp = process.env.LOCALAPPDATA || '';
    const programFiles86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const mcDirs = [
      path.join(localApp, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime', 'java-runtime-delta', 'windows-x64', 'java-runtime-delta', 'bin', exeName),
      path.join(localApp, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime', 'java-runtime-gamma', 'windows-x64', 'java-runtime-gamma', 'bin', exeName),
      path.join(programFiles86, 'Minecraft Launcher', 'runtime', 'java-runtime-delta', 'windows-x64', 'java-runtime-delta', 'bin', exeName),
      path.join(programFiles86, 'Minecraft Launcher', 'runtime', 'java-runtime-gamma', 'windows-x64', 'java-runtime-gamma', 'bin', exeName),
    ];
    candidates.push(...mcDirs);
    for (const base of [
      path.join(programFiles, 'Eclipse Adoptium'),
      path.join(programFiles, 'Java'),
      path.join(programFiles, 'Microsoft'),
      path.join(os.homedir(), '.jdks'),
    ]) {
      const f = findRecursiveJavaBin(base, exeName);
      if (f) candidates.push(f);
    }
  } else if (process.platform === 'darwin') {
    const f = findRecursiveJavaBin('/Library/Java/JavaVirtualMachines', exeName);
    if (f) candidates.push(f);
  } else {
    const f = findRecursiveJavaBin('/usr/lib/jvm', exeName);
    if (f) candidates.push(f);
  }

  candidates.push(cliName);

  // Prefer exact Java major match first (e.g. Java 21 for 1.21.x, Java 25 for 26.x)
  let compatibleFallback = null;
  for (const cand of candidates) {
    const major = getJavaMajorVersion(cand);
    if (major === safeMajor) {
      return cand;
    }
    if (major >= safeMajor && !compatibleFallback) {
      compatibleFallback = cand;
    }
  }
  if (compatibleFallback) {
    return compatibleFallback;
  }

  emitLaunchProgress(18, `Pobieranie Java ${safeMajor} (Eclipse Temurin JRE)...`);
  const adoptOs = isWin ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
  const adoptArch = process.arch === 'arm64' ? 'aarch64' : 'x64';
  const ext = isWin ? 'zip' : 'tar.gz';
  const archivePath = path.join(os.homedir(), 'devus', 'runtime', `temurin-jre-${safeMajor}.${ext}`);
  const jreUrl = `https://api.adoptium.net/v3/binary/latest/${safeMajor}/ga/${adoptOs}/${adoptArch}/jre/hotspot/normal/eclipse`;
  await downloadFile(jreUrl, archivePath);
  emitLaunchProgress(22, `Rozpakowywanie środowiska Java ${safeMajor}...`);
  extractArchive(archivePath, managedRoot);
  try {
    fs.unlinkSync(archivePath);
  } catch {
    // Ignore cleanup error
  }
  const installed = findRecursiveJavaBin(managedRoot, exeName);
  if (!installed) {
    throw new Error(`Nie udało się odnaleźć pliku java po pobraniu JRE ${safeMajor}.`);
  }
  if (!isWin) {
    try {
      fs.chmodSync(installed, 0o755);
    } catch {
      // Ignore chmod error
    }
  }
  return installed;
}

function buildJarBuffer(entries) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c >>> 0;
  }
  const crc32 = (buf) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name.replace(/\\/g, '/'), 'utf8');
    const content = Buffer.isBuffer(item.data) ? item.data : Buffer.from(item.data, 'utf8');
    const crc = crc32(content);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(content.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, content);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0x0800, 8);
    cdHeader.writeUInt16LE(0, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(crc, 16);
    cdHeader.writeUInt32LE(content.length, 20);
    cdHeader.writeUInt32LE(content.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(offset, 42);
    cdParts.push(cdHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + content.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

function stageDevusClientMod(gameDir, mcVer, payload) {
  const modsDir = path.join(gameDir, 'mods');
  const configDir = path.join(gameDir, 'config');
  fs.mkdirSync(modsDir, { recursive: true });
  fs.mkdirSync(configDir, { recursive: true });

  const entries = [
    {
      name: 'fabric.mod.json',
      data: JSON.stringify(
        {
          schemaVersion: 1,
          id: 'devus-client',
          version: '1.0.0',
          name: 'Devus Client',
          description: 'Devus Client Ultimate Mod — HUD, Devus Nick Badge & In-Game Account Switcher integration.',
          authors: ['Devus Studio', 'PolskiSzefDev'],
          contact: { homepage: 'https://devus.studio' },
          license: 'MIT',
          environment: 'client',
          icon: 'assets/devus-client/icon.png',
        },
        null,
        2
      ),
    },
    {
      name: 'assets/minecraft/texts/splashes.txt',
      data: 'PLAY DIFFERENT.\nDevus Client Ultimate!\nPolskiSzefDev Edition\nFabric + Devus Mod!\nIn-Game Account Switcher Ready!\n',
    },
  ];

  const badgeCandidates = [
    path.join(__dirname, 'devus-badge.png'),
    path.join(process.resourcesPath || '', 'devus-badge.png'),
    path.resolve(__dirname, '../../public/assets/aistudio/inbound8241588983679970163_63eb603a.png'),
  ];
  let badgeInjected = false;
  for (const bc of badgeCandidates) {
    if (bc && fs.existsSync(bc)) {
      const buf = fs.readFileSync(bc);
      entries.push({ name: 'assets/devus-client/textures/gui/devus_badge.png', data: buf });
      entries.push({ name: 'assets/devus-client/icon.png', data: buf });
      badgeInjected = true;
      break;
    }
  }

  if (!badgeInjected) {
    const iconCandidates = [
      path.join(__dirname, 'icon.png'),
      path.join(process.resourcesPath || '', 'icon.png'),
    ];
    for (const ic of iconCandidates) {
      if (ic && fs.existsSync(ic)) {
        entries.push({ name: 'assets/devus-client/icon.png', data: fs.readFileSync(ic) });
        break;
      }
    }
  }

  const modJarPath = path.join(modsDir, 'devus-client-1.0.0.jar');
  fs.writeFileSync(modJarPath, buildJarBuffer(entries));

  fs.writeFileSync(
    path.join(configDir, 'devus-client.json'),
    JSON.stringify(
      {
        clientVersion: '1.0.0',
        minecraftVersion: mcVer,
        accountNick: payload?.minecraftNick || 'Player',
        accountUuid: payload?.minecraftUuid || '',
        nickBadge: {
          enabled: true,
          texture: 'devus-client:textures/gui/devus_badge.png',
          showInNametag: true,
          showInTabList: true,
          showInChat: true,
          presenceEndpoint: activeApiBaseUrl
            ? `${activeApiBaseUrl}/api/v1/presence/devus-client`
            : '/api/v1/presence/devus-client',
        },
        serverJoinAnimation: payload?.serverJoinAnimation || 'obsidian-warp',
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf8'
  );
}

function readFabricModMetaFromJar(jarPath) {
  try {
    const buf = fs.readFileSync(jarPath);
    let offset = 0;
    while (offset + 30 <= buf.length) {
      if (buf.readUInt32LE(offset) !== 0x04034b50) break;
      const flags = buf.readUInt16LE(offset + 6);
      const method = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const entryName = buf.toString('utf8', nameStart, nameStart + nameLen);
      const dataStart = nameStart + nameLen + extraLen;
      if ((flags & 0x08) !== 0) break;
      if (entryName === 'fabric.mod.json' && compSize > 0 && dataStart + compSize <= buf.length) {
        const rawData = buf.subarray(dataStart, dataStart + compSize);
        const text =
          method === 0
            ? rawData.toString('utf8')
            : method === 8
            ? zlib.inflateRawSync(rawData).toString('utf8')
            : '';
        if (text) return JSON.parse(text);
      }
      offset = dataStart + compSize;
    }
  } catch {
    // Ignore malformed or data-descriptor jar
  }
  return null;
}

async function installModrinthFabricMod(slugOrId, mcVer, modsDir, visited = new Set(), depth = 0) {
  const key = String(slugOrId || '').trim();
  if (!key || visited.has(key) || depth > 1) return [];
  visited.add(key);

  try {
    const gv = encodeURIComponent(JSON.stringify([mcVer]));
    const ld = encodeURIComponent(JSON.stringify(['fabric']));
    const versions = await fetchJson(
      `https://api.modrinth.com/v2/project/${encodeURIComponent(key)}/version?game_versions=${gv}&loaders=${ld}`
    );
    if (!Array.isArray(versions) || versions.length === 0) return [];
    const chosen = versions[0];
    const files = chosen.files || [];
    const primary = files.find((f) => f.primary) || files[0];
    if (!primary || !primary.url || !primary.filename) return [];
    const dest = path.join(modsDir, primary.filename);
    await downloadFile(primary.url, dest, primary.hashes?.sha1);
    const installed = [primary.filename];

    if (depth === 0 && Array.isArray(chosen.dependencies)) {
      const reqDeps = chosen.dependencies
        .filter((d) => d && d.dependency_type === 'required' && d.project_id)
        .slice(0, 3);
      for (const dep of reqDeps) {
        const depFiles = await installModrinthFabricMod(dep.project_id, mcVer, modsDir, visited, depth + 1);
        installed.push(...depFiles);
      }
    }
    return installed;
  } catch {
    return [];
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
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
      activeApiBaseUrl = baseUrl;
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

    try {
      await mainWindow.webContents.session.clearCache();
      await mainWindow.webContents.session.clearStorageData({
        storages: ['serviceworkers', 'cachestorage'],
      });
    } catch {
      // Ignore cache clear failure
    }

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

  ipcMain.handle('devus:open-instance-folder', async (_evt, payload) => {
    const dir = resolveInstanceDir(payload?.gameDir, payload?.profileId, payload?.profileName);
    fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
    await shell.openPath(dir);
    return { opened: true, path: dir };
  });

  ipcMain.handle('devus:pick-mod-jars', async (_evt, payload) => {
    const dir = resolveInstanceDir(payload?.gameDir, payload?.profileId, payload?.profileName);
    const modsDir = path.join(dir, 'mods');
    fs.mkdirSync(modsDir, { recursive: true });

    const picked = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Wybierz pliki modów (.jar) do instancji',
      filters: [{ name: 'Minecraft Mods (.jar)', extensions: ['jar'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (picked.canceled || !picked.filePaths || picked.filePaths.length === 0) {
      return { canceled: true, mods: [] };
    }

    const added = [];
    for (const srcPath of picked.filePaths) {
      const baseName = path.basename(srcPath).replace(/[^a-zA-Z0-9._+-]/g, '-');
      const destPath = path.join(modsDir, baseName);
      fs.copyFileSync(srcPath, destPath);
      const buf = fs.readFileSync(destPath);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
      const sizeMb = Number((buf.length / (1024 * 1024)).toFixed(2)) || 0.1;
      const meta = readFabricModMetaFromJar(destPath);
      added.push({
        name: (meta && typeof meta.name === 'string' && meta.name.trim()) || baseName.replace(/\.jar$/i, ''),
        slug:
          (meta && typeof meta.id === 'string' && meta.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')) ||
          baseName.replace(/\.jar$/i, '').toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        fileName: baseName,
        version: (meta && typeof meta.version === 'string' && meta.version.trim()) || '1.0.0',
        description:
          (meta && typeof meta.description === 'string' && meta.description.trim()) ||
          `Lokalny mod .jar dodany do instancji (${baseName}).`,
        sha256,
        sizeMb,
      });
    }
    return { canceled: false, mods: added, modsDir };
  });

  ipcMain.handle('devus:remove-mod-jar', async (_evt, payload) => {
    const dir = resolveInstanceDir(payload?.gameDir, payload?.profileId, payload?.profileName);
    const fileName = payload?.fileName ? path.basename(String(payload.fileName)) : '';
    if (!fileName) return { removed: false };
    const modsDir = path.join(dir, 'mods');
    for (const candidate of [path.join(modsDir, fileName), path.join(modsDir, `${fileName}.disabled`)]) {
      if (fs.existsSync(candidate)) {
        try {
          fs.unlinkSync(candidate);
        } catch {
          // Ignore file delete error
        }
      }
    }
    return { removed: true };
  });

  ipcMain.handle('devus:launch-minecraft', async (_evt, payload) => {
    try {
      const safeRam = Math.max(1024, Math.min(32768, Number(payload?.ramMb || 4096)));
      const requestedMc = String(payload?.minecraftVersion || '1.21.4').replace(/[^0-9.a-zA-Z_-]/g, '');
      const requestedFabric = String(payload?.fabricLoaderVersion || '0.16.10').replace(/[^0-9.a-zA-Z_-]/g, '');
      const nick = String(payload?.minecraftNick || 'Player').replace(/[^a-zA-Z0-9_]/g, '') || 'Player';
      const uuid = String(payload?.minecraftUuid || '00000000000000000000000000000000').replace(/[^a-fA-F0-9-]/g, '');
      const gameDir = resolveInstanceDir(payload?.gameDir, payload?.profileId, payload?.profileName);
      const profileFolderLabel = `devus/profiles/${path.basename(gameDir)}`;

      fs.mkdirSync(gameDir, { recursive: true });
      fs.mkdirSync(path.join(gameDir, 'saves'), { recursive: true });
      fs.mkdirSync(path.join(gameDir, 'resourcepacks'), { recursive: true });
      fs.mkdirSync(path.join(gameDir, 'logs'), { recursive: true });

      emitLaunchProgress(6, `Pobieranie manifestu Minecraft (${requestedMc}) do ${profileFolderLabel}/...`);
      const manifest = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
      let mcEntry = manifest.versions.find((v) => v.id === requestedMc);
      if (!mcEntry) {
        mcEntry = manifest.versions.find((v) => v.id === manifest.latest?.release) || manifest.versions[0];
      }
      const mcVer = mcEntry.id;

      const versionDir = path.join(gameDir, 'versions', mcVer);
      const nativesDir = path.join(versionDir, 'natives');
      const librariesDir = path.join(gameDir, 'libraries');
      const assetsDir = path.join(gameDir, 'assets');
      const modsDir = path.join(gameDir, 'mods');
      fs.mkdirSync(versionDir, { recursive: true });
      fs.mkdirSync(nativesDir, { recursive: true });
      fs.mkdirSync(librariesDir, { recursive: true });
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.mkdirSync(modsDir, { recursive: true });

      const mcMetaPath = path.join(versionDir, `${mcVer}.json`);
      const mcMeta = await fetchJson(mcEntry.url);
      fs.writeFileSync(mcMetaPath, JSON.stringify(mcMeta, null, 2), 'utf8');

      const requiredJava = Number(mcMeta.javaVersion?.majorVersion || 21);
      emitLaunchProgress(14, `Sprawdzanie środowiska Java ${requiredJava} dla Minecraft ${mcVer}...`);
      const javaBin = await ensureJavaRuntime(payload?.javaPath, requiredJava);

      emitLaunchProgress(24, `Pobieranie klienta Minecraft ${mcVer}...`);
      const clientJarPath = path.join(versionDir, `${mcVer}.jar`);
      await downloadFile(mcMeta.downloads.client.url, clientJarPath, mcMeta.downloads.client.sha1);

      emitLaunchProgress(34, 'Pobieranie bibliotek Minecraft & natives...');
      // Keyed by Maven group:artifact[:classifier] so Fabric libraries cleanly override Mojang versions (e.g. ASM 9.6 -> 9.7.1)
      const classpathMap = new Map();
      const libTasks = [];
      const nativeArchives = [];
      const mojangOs = getMojangOsName();

      for (const lib of mcMeta.libraries || []) {
        if (!isMojangRuleAllowed(lib.rules)) continue;
        if (lib.downloads?.artifact?.url && lib.downloads?.artifact?.path) {
          const dest = path.join(librariesDir, lib.downloads.artifact.path);
          const coordKey = getMavenCoordKey(lib.name, lib.downloads.artifact.path);
          classpathMap.set(coordKey, dest);
          libTasks.push({ url: lib.downloads.artifact.url, dest, sha1: lib.downloads.artifact.sha1 });
        }
        const nativeKey = lib.natives?.[mojangOs];
        if (nativeKey && lib.downloads?.classifiers?.[nativeKey]) {
          const clf = lib.downloads.classifiers[nativeKey];
          const dest = path.join(librariesDir, clf.path);
          nativeArchives.push({ url: clf.url, dest, sha1: clf.sha1 });
        }
      }

      await runBatch(libTasks, 12, (t) => downloadFile(t.url, t.dest, t.sha1));
      await runBatch(nativeArchives, 6, async (t) => {
        await downloadFile(t.url, t.dest, t.sha1);
        extractArchive(t.dest, nativesDir);
      });

      emitLaunchProgress(48, 'Sprawdzanie zasobów (assets) Minecraft...');
      const assetIdxId = mcMeta.assetIndex.id;
      const assetIdxPath = path.join(assetsDir, 'indexes', `${assetIdxId}.json`);
      const assetIndex = await fetchJson(mcMeta.assetIndex.url);
      fs.mkdirSync(path.dirname(assetIdxPath), { recursive: true });
      fs.writeFileSync(assetIdxPath, JSON.stringify(assetIndex), 'utf8');

      const assetObjects = Object.values(assetIndex.objects || {});
      const missingAssets = [];
      for (const obj of assetObjects) {
        const prefix = obj.hash.slice(0, 2);
        const dest = path.join(assetsDir, 'objects', prefix, obj.hash);
        if (!fs.existsSync(dest)) {
          missingAssets.push({
            url: `https://resources.download.minecraft.net/${prefix}/${obj.hash}`,
            dest,
            sha1: obj.hash,
          });
        }
      }
      if (missingAssets.length > 0) {
        let done = 0;
        await runBatch(missingAssets, 20, async (t) => {
          await downloadFile(t.url, t.dest, t.sha1);
          done++;
          if (done % 150 === 0 || done === missingAssets.length) {
            const pct = 48 + Math.round((done / missingAssets.length) * 18);
            emitLaunchProgress(pct, `Pobieranie zasobów gry (${done}/${missingAssets.length})...`);
          }
        });
      }

      emitLaunchProgress(70, `Instalowanie Fabric Loader dla Minecraft ${mcVer}...`);
      let fabricVer = requestedFabric;
      try {
        const loaders = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVer)}`);
        if (Array.isArray(loaders) && loaders.length > 0) {
          const preferred = loaders.find((l) => l.loader?.stable) || loaders[0];
          const latestVer = preferred?.loader?.version;
          const requestedExists = loaders.some((l) => l.loader?.version === requestedFabric);
          if (latestVer && (!requestedExists || compareSemver(latestVer, requestedFabric) > 0)) {
            fabricVer = latestVer;
          }
        }
      } catch {
        // Ignore loader list lookup failure and try requestedFabric directly
      }

      let fabricProfile = null;
      try {
        fabricProfile = await fetchJson(
          `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVer)}/${encodeURIComponent(fabricVer)}/profile/json`
        );
      } catch {
        const loaders = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVer)}`);
        if (!Array.isArray(loaders) || loaders.length === 0) {
          throw new Error(`Brak Fabric Loader dla wersji Minecraft ${mcVer}.`);
        }
        const preferred = loaders.find((l) => l.loader?.stable) || loaders[0];
        fabricVer = preferred.loader.version;
        fabricProfile = await fetchJson(
          `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVer)}/${encodeURIComponent(fabricVer)}/profile/json`
        );
      }

      const fabricLibTasks = [];
      for (const flib of fabricProfile.libraries || []) {
        const rel = mavenToPath(flib.name);
        const base = (flib.url || 'https://maven.fabricmc.net/').replace(/\/+$/, '');
        const dest = path.join(librariesDir, rel);
        const coordKey = getMavenCoordKey(flib.name, rel);
        classpathMap.set(coordKey, dest);
        fabricLibTasks.push({ url: `${base}/${rel}`, dest, sha1: flib.sha1 });
      }
      await runBatch(fabricLibTasks, 8, (t) => downloadFile(t.url, t.dest, t.sha1));
      classpathMap.set('__minecraft_client__', clientJarPath);

      emitLaunchProgress(82, 'Instalowanie moda Devus Client, Fabric API, ModMenu i IAS w instancji...');
      stageDevusClientMod(gameDir, mcVer, payload);
      const installedMods = ['devus-client-1.0.0.jar'];
      const visitedModrinth = new Set();

      const requiredSlugs = new Set(['fabric-api', 'in-game-account-switcher', 'modmenu']);
      if (Array.isArray(payload?.mods)) {
        for (const m of payload.mods) {
          if (!m) continue;
          const safeFile = m.fileName ? path.basename(String(m.fileName)) : '';
          if (m.enabled === false) {
            if (safeFile) {
              const activePath = path.join(modsDir, safeFile);
              const disabledPath = path.join(modsDir, `${safeFile}.disabled`);
              if (fs.existsSync(activePath)) {
                try {
                  fs.renameSync(activePath, disabledPath);
                } catch {
                  // Ignore rename failure
                }
              }
            }
            continue;
          }

          if (safeFile) {
            const activePath = path.join(modsDir, safeFile);
            const disabledPath = path.join(modsDir, `${safeFile}.disabled`);
            if (fs.existsSync(disabledPath) && !fs.existsSync(activePath)) {
              try {
                fs.renameSync(disabledPath, activePath);
              } catch {
                // Ignore rename failure
              }
            }
          }

          if (m.downloadUrl && typeof m.downloadUrl === 'string' && m.downloadUrl.startsWith('http')) {
            const targetName = safeFile || `${String(m.slug || 'custom-mod').replace(/[^a-zA-Z0-9._+-]/g, '-')}.jar`;
            try {
              await downloadFile(m.downloadUrl, path.join(modsDir, targetName));
              installedMods.push(targetName);
              continue;
            } catch {
              // Fall back to Modrinth slug lookup below if present
            }
          }

          const lookupKey =
            typeof m.modrinthProjectId === 'string' && m.modrinthProjectId.trim()
              ? m.modrinthProjectId.trim()
              : typeof m.slug === 'string'
              ? m.slug.trim()
              : '';
          if (lookupKey && lookupKey !== 'devus-client-core') {
            requiredSlugs.add(lookupKey);
          }
        }
      }
      for (const slug of requiredSlugs) {
        const fnames = await installModrinthFabricMod(slug, mcVer, modsDir, visitedModrinth, 0);
        for (const fn of fnames) {
          if (!installedMods.includes(fn)) installedMods.push(fn);
        }
      }

      emitLaunchProgress(94, `Uruchamianie Minecraft ${mcVer} z modem Devus Client...`);
      const cpSeparator = process.platform === 'win32' ? ';' : ':';
      const classpath = Array.from(new Set(classpathMap.values())).join(cpSeparator);
      const mainClass = fabricProfile.mainClass || 'net.fabricmc.loader.impl.launch.knot.KnotClient';
      const fabricJvmArgs = Array.isArray(fabricProfile.arguments?.jvm)
        ? fabricProfile.arguments.jvm.filter(
            (arg) => typeof arg === 'string' && arg.trim() && !arg.startsWith('-Xmx') && !arg.startsWith('-Xms')
          )
        : [];

      const args = [
        `-Xmx${safeRam}M`,
        '-Xms512M',
        `-Djava.library.path=${nativesDir}`,
        '-Dminecraft.launcher.brand=Devus-Launcher',
        '-Dminecraft.launcher.version=1.0.0',
        ...fabricJvmArgs,
        '-cp',
        classpath,
        mainClass,
        '--username',
        nick,
        '--version',
        `${mcVer}-fabric-${fabricVer}`,
        '--gameDir',
        gameDir,
        '--assetsDir',
        assetsDir,
        '--assetIndex',
        assetIdxId,
        '--uuid',
        uuid,
        '--accessToken',
        '0',
        '--userType',
        'msa',
        '--versionType',
        'Devus Client',
      ];
      if (payload?.quickPlayServer && typeof payload.quickPlayServer === 'string' && payload.quickPlayServer.trim()) {
        args.push('--quickPlayMultiplayer', payload.quickPlayServer.trim());
      }

      const child = spawn(javaBin, args, {
        cwd: gameDir,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      });

      let earlyStderr = '';
      if (child.stderr) {
        child.stderr.on('data', (chunk) => {
          if (earlyStderr.length < 2000) earlyStderr += chunk.toString('utf8');
        });
      }

      const launchOutcome = await new Promise((resolve) => {
        let settled = false;
        const done = (val) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        };
        child.once('error', (err) => {
          done({ launched: false, error: err.message });
        });
        child.once('exit', (code) => {
          reportDevusPresence(false, {
            nick,
            uuid,
            profileName: payload?.profileName,
            mcVersion: mcVer,
          });
          if (code !== 0) {
            done({
              launched: false,
              error: `Minecraft zakończył się kodem ${code}${earlyStderr ? `: ${earlyStderr.trim().slice(0, 300)}` : ''}`,
            });
          } else {
            done({ launched: true, pid: child.pid });
          }
        });
        setTimeout(() => {
          if (child.stderr) child.stderr.destroy();
          child.unref();
          done({
            launched: true,
            pid: child.pid,
            resolvedMcVer: mcVer,
            fabricVer,
            gameDir,
            modsInstalled: installedMods,
          });
        }, 1200);
      });

      if (launchOutcome.launched) {
        reportDevusPresence(true, {
          nick,
          uuid,
          profileName: payload?.profileName,
          mcVersion: mcVer,
        });
        emitLaunchProgress(100, `Minecraft ${mcVer} uruchomiony z ${profileFolderLabel}/!`);
        if (payload?.minimizeOnLaunch && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.minimize();
        }
      }
      return launchOutcome;
    } catch (err) {
      return {
        launched: false,
        error: err instanceof Error ? err.message : 'Błąd uruchamiania Minecraft',
      };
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
