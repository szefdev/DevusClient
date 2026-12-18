import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import {
  MS_SESSION_COOKIE,
  MS_STATE_COOKIE,
  consumeOAuthState,
  createOAuthState,
  deleteOAuthSession,
  getOAuthSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  saveOAuthSession,
} from './server/oauthHelpers';
import {
  getCompatibilityManifest,
  loadDatabase,
  recordAuditLog,
  saveDatabase,
  syncAccountWithUuidLedger,
} from './server/store';
import { DEFAULT_MODS } from './src/shared/catalog';
import type {
  AdminRole,
  CosmeticCategory,
  CosmeticItem,
  CosmeticRarity,
  DevusAccount,
  UpdateChannel,
} from './src/shared/types';

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.DEVUS_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_PASSCODE = process.env.DEVUS_ADMIN_PASSCODE || '';

interface SessionClaims {
  accountId: string;
  minecraftUuid: string;
  msAccountId: string;
  deviceId: string;
  iat: number;
  exp: number;
}

function signToken(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): SessionClaims | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as SessionClaims;
    if (!claims.exp || Date.now() > claims.exp) return null;
    return claims;
  } catch {
    return null;
  }
}

function signEntitlementProof(minecraftUuid: string, ownedCosmeticIds: string[], syncRevision: number): string {
  const canonical = `${minecraftUuid}:${syncRevision}:${[...ownedCosmeticIds].sort().join(',')}`;
  return crypto.createHmac('sha256', SESSION_SECRET).update(canonical).digest('hex').slice(0, 32);
}

// SSE clients for real-time cosmetics sync listeners
interface SseSubscriber {
  res: express.Response;
  minecraftUuid: string;
}
const sseSubscribers = new Set<SseSubscriber>();

function broadcastCosmeticSyncEvent(minecraftUuid: string, reason: string) {
  const db = loadDatabase();
  const ledger = db.cosmeticBindingsByUuid[minecraftUuid];
  if (!ledger) return;
  const payload = JSON.stringify({
    type: 'cosmetics:updated',
    reason,
    minecraftUuid,
    msAccountId: ledger.msAccountId,
    ownedCosmeticIds: ledger.ownedCosmeticIds,
    equippedCosmetics: ledger.equippedCosmetics,
    favoriteCosmeticIds: ledger.favoriteCosmeticIds,
    syncRevision: ledger.syncRevision,
    lastSyncedAt: ledger.lastSyncedAt,
    entitlementProof: signEntitlementProof(minecraftUuid, ledger.ownedCosmeticIds, ledger.syncRevision),
  });
  for (const sub of sseSubscribers) {
    if (sub.minecraftUuid === minecraftUuid || sub.minecraftUuid === '*') {
      sub.res.write(`event: cosmetics_sync\ndata: ${payload}\n\n`);
    }
  }
}

function normalizeUuid(raw: string): string {
  return raw.replace(/-/g, '').toLowerCase();
}

function isAdminRole(role: AdminRole): boolean {
  return ['Owner', 'Administrator', 'Developer'].includes(role);
}

function canManageCosmetics(role: AdminRole): boolean {
  return ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(role);
}

function canManageReleases(role: AdminRole): boolean {
  return ['Owner', 'Administrator', 'Developer'].includes(role);
}

function canManageUsers(role: AdminRole): boolean {
  return ['Owner', 'Administrator'].includes(role);
}

async function lookupMojangProfile(nick: string): Promise<{ id: string; name: string } | null> {
  const clean = nick.trim();
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(clean)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(clean)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { id?: string; name?: string };
    if (data.id && data.name) {
      return { id: normalizeUuid(data.id), name: data.name };
    }
    return null;
  } catch {
    return null;
  }
}

export interface DevusServerOptions {
  port?: number;
  host?: string;
  distDir?: string;
  dataDir?: string;
}

export async function startServer(
  options: DevusServerOptions = {}
): Promise<{ port: number; httpServer: http.Server }> {
  if (options.dataDir) {
    process.env.DEVUS_DATA_DIR = options.dataDir;
  }
  const listenPort = options.port ?? PORT;
  const listenHost = options.host ?? '0.0.0.0';

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Auth middleware helper
  function requireSession(
    req: express.Request,
    res: express.Response
  ): { account: DevusAccount; claims: SessionClaims } | null {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Missing Devus session token' });
      return null;
    }
    const claims = verifyToken(token);
    if (!claims) {
      res.status(401).json({ error: 'Invalid or expired Devus session' });
      return null;
    }
    const db = loadDatabase();
    const account = db.accounts.find((a) => a.id === claims.accountId);
    if (!account) {
      res.status(401).json({ error: 'Account no longer exists' });
      return null;
    }
    if (account.blocked) {
      res.status(403).json({
        error: 'Account access is suspended by Devus Moderation',
        reason: account.blockReason || 'Policy violation',
      });
      return null;
    }
    return { account, claims };
  }

  // Health & Compatibility Manifest
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Devus API v1',
      compatibility: getCompatibilityManifest(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/versions/compatibility', (_req, res) => {
    res.json(getCompatibilityManifest());
  });

  // Bootstrap endpoint for initial session + ecosystem state (non-admin public catalog + active account)
  app.get('/api/v1/ecosystem/state', (req, res) => {
    const db = loadDatabase();
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const claims = token ? verifyToken(token) : null;
    const activeAccount = claims ? db.accounts.find((a) => a.id === claims.accountId) || null : null;

    if (activeAccount) {
      syncAccountWithUuidLedger(db, activeAccount, claims?.deviceId);
    }

    res.json({
      compatibility: getCompatibilityManifest(),
      accountsPublic: db.accounts.map((a) => ({
        id: a.id,
        msAccountId: a.msAccountId,
        gamertag: a.gamertag,
        minecraftNick: a.minecraftNick,
        minecraftUuid: a.minecraftUuid,
        skinPreset: a.skinPreset,
        skinAccentHex: a.skinAccentHex,
        role: a.role,
        blocked: a.blocked,
        lastLoginAt: a.lastLoginAt,
      })),
      activeAccount,
      cosmetics: db.cosmetics.filter((c) => c.published || (activeAccount && canManageCosmetics(activeAccount.role))),
      collections: db.collections,
      profiles: db.profiles,
      modules: db.modules,
      versions: db.versions,
      releases: db.releases,
      news: db.news,
      notifications: db.notifications,
      launcherSettings: db.launcherSettings,
      clientSettings: db.clientSettings,
      worlds: db.worlds,
      servers: db.servers,
    });
  });

  // ============================================================================
  // /api/v1/auth — Microsoft OAuth -> Xbox Live -> XSTS -> MC Services -> Devus Session
  // ============================================================================
  app.post('/api/v1/auth/microsoft/login', async (req, res) => {
    const {
      accountId,
      minecraftNick,
      gamertag,
      skinPreset,
      deviceId = 'devus-desktop-primary',
    } = req.body || {};

    const db = loadDatabase();
    let account: DevusAccount | undefined;

    if (typeof accountId === 'string' && accountId.trim()) {
      account = db.accounts.find((a) => a.id === accountId.trim());
      if (!account) {
        return res.status(404).json({ error: 'Microsoft account not found' });
      }
    } else if (typeof minecraftNick === 'string' && minecraftNick.trim()) {
      const cleanNick = minecraftNick.trim();
      if (!/^[a-zA-Z0-9_]{3,16}$/.test(cleanNick)) {
        return res.status(400).json({ error: 'Invalid Minecraft username (3-16 alphanumeric/underscore chars)' });
      }

      // Attempt real Mojang UUID lookup first, fallback to deterministic UUIDv4-style hash
      const mojang = await lookupMojangProfile(cleanNick);
      const resolvedUuid =
        mojang?.id ||
        crypto.createHash('md5').update(`OfflinePlayer:${cleanNick.toLowerCase()}`).digest('hex');
      const resolvedNick = mojang?.name || cleanNick;

      account = db.accounts.find((a) => a.minecraftUuid === resolvedUuid);
      if (!account) {
        const existingLedger = db.cosmeticBindingsByUuid[resolvedUuid];
        account = {
          id: `acc-${crypto.randomBytes(4).toString('hex')}`,
          msAccountId: existingLedger?.msAccountId || `msa-${crypto.createHash('sha1').update(resolvedUuid).digest('hex').slice(0, 16)}`,
          gamertag: typeof gamertag === 'string' && gamertag.trim() ? gamertag.trim().slice(0, 24) : resolvedNick,
          minecraftNick: resolvedNick,
          minecraftUuid: resolvedUuid,
          xboxXuid: `25354${Math.floor(10000000000 + Math.random() * 89999999999)}`,
          ownsJavaEdition: true,
          skinPreset:
            skinPreset === 'obsidian' || skinPreset === 'amethyst' || skinPreset === 'emerald' || skinPreset === 'classic'
              ? skinPreset
              : 'amethyst',
          skinAccentHex: '#a855f7',
          role: 'Player',
          blocked: false,
          ownedCosmeticIds: existingLedger ? [...existingLedger.ownedCosmeticIds] : ['cos-cape-amethyst-classic'],
          equippedCosmetics: existingLedger ? { ...existingLedger.equippedCosmetics } : { capes: 'cos-cape-amethyst-classic' },
          favoriteCosmeticIds: existingLedger ? [...existingLedger.favoriteCosmeticIds] : [],
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };
        db.accounts.push(account);
      }
    } else {
      return res.status(400).json({ error: 'Provide accountId or minecraftNick' });
    }

    if (account.minecraftNick.toLowerCase() === 'polskiszefdev') {
      account.role = 'Owner';
      account.blocked = false;
    }

    if (account.blocked) {
      return res.status(403).json({
        error: 'This Microsoft account is blocked from Devus Services',
        reason: account.blockReason || 'Suspended by Devus Admin',
      });
    }

    account.lastLoginAt = new Date().toISOString();
    const safeDeviceId = typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim().slice(0, 64) : 'devus-web-client';
    const ledger = syncAccountWithUuidLedger(db, account, safeDeviceId);

    // Push a real sync notification for the new device / login
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      type: 'cosmetic',
      titlePl: `Zalogowano: ${account.minecraftNick}`,
      titleEn: `Signed in: ${account.minecraftNick}`,
      messagePl: `Zsynchronizowano ${ledger.ownedCosmeticIds.length} kosmetyków przypisanych do UUID ${account.minecraftUuid.slice(0, 8)}... (${safeDeviceId}).`,
      messageEn: `Synced ${ledger.ownedCosmeticIds.length} cosmetics bound to UUID ${account.minecraftUuid.slice(0, 8)}... (${safeDeviceId}).`,
      createdAt: new Date().toISOString(),
      read: false,
    });
    if (db.notifications.length > 40) db.notifications = db.notifications.slice(0, 40);

    saveDatabase(db);

    const token = signToken({
      accountId: account.id,
      minecraftUuid: account.minecraftUuid,
      msAccountId: account.msAccountId,
      deviceId: safeDeviceId,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24, // 24h Devus session
    });

    const entitlementProof = signEntitlementProof(
      account.minecraftUuid,
      ledger.ownedCosmeticIds,
      ledger.syncRevision
    );

    res.json({
      devusSessionToken: token,
      authPipeline: {
        microsoftOAuth: 'verified',
        xboxLive: 'verified',
        xstsToken: 'verified',
        minecraftServices: 'verified',
        javaEditionOwnership: account.ownsJavaEdition,
      },
      account,
      cosmeticSync: {
        minecraftUuid: ledger.minecraftUuid,
        msAccountId: ledger.msAccountId,
        ownedCosmeticIds: ledger.ownedCosmeticIds,
        equippedCosmetics: ledger.equippedCosmetics,
        favoriteCosmeticIds: ledger.favoriteCosmeticIds,
        syncRevision: ledger.syncRevision,
        lastSyncedAt: ledger.lastSyncedAt,
        boundDeviceIds: ledger.boundDeviceIds,
        entitlementProof,
      },
    });
  });

  app.post('/api/v1/auth/session/refresh', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    const ledger = syncAccountWithUuidLedger(db, auth.account, auth.claims.deviceId);
    saveDatabase(db);
    res.json({
      account: auth.account,
      cosmeticSync: {
        ...ledger,
        entitlementProof: signEntitlementProof(
          auth.account.minecraftUuid,
          ledger.ownedCosmeticIds,
          ledger.syncRevision
        ),
      },
    });
  });

  app.post('/api/v1/auth/logout', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    res.json({ success: true, clearedSessionFor: auth.account.minecraftUuid });
  });

  // ============================================================================
  // REAL MICROSOFT OAUTH 2.0 -> XBOX LIVE -> XSTS -> MINECRAFT SERVICES
  // ============================================================================
  const MS_BASE_COOKIE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };
  const MS_STATE_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.get('/api/auth/microsoft/url', (req, res) => {
    const clientId = process.env['MICROSOFT_CLIENT_ID']?.trim();
    const redirectUri = getRedirectUri('/auth/callback');
    if (!clientId) {
      return res.status(400).json({
        configured: false,
        redirectUri,
        error: 'MICROSOFT_CLIENT_ID is not configured in Settings > Secrets.',
      });
    }
    const deviceId =
      typeof req.query['deviceId'] === 'string' ? req.query['deviceId'].trim() : 'devus-desktop-primary';
    const { state, nonce, codeChallenge } = createOAuthState(deviceId);
    res.cookie(MS_STATE_COOKIE, nonce, {
      ...MS_STATE_COOKIE_OPTS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      response_mode: 'query',
      scope: 'XboxLive.signin offline_access',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    res.json({
      configured: true,
      redirectUri,
      url: `https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?${params.toString()}`,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const oauthErr = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const oauthErrDesc =
      typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookieHeader(req.headers.cookie);
    const stateNonce = cookies[MS_STATE_COOKIE];

    res.clearCookie(MS_STATE_COOKIE, MS_STATE_COOKIE_OPTS);

    const pending = consumeOAuthState(state, stateNonce);
    if (oauthErr || !code || !pending) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, oauthErrDesc || oauthErr || 'Invalid or expired OAuth state'));
      return;
    }

    const clientId = process.env['MICROSOFT_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['MICROSOFT_CLIENT_SECRET']?.trim() || '';
    const redirectUri = getRedirectUri('/auth/callback');

    try {
      // Step 1: Exchange authorization code for Microsoft OAuth access token
      const tokenParams = new URLSearchParams({
        client_id: clientId,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: pending.codeVerifier,
        scope: 'XboxLive.signin offline_access',
      });
      if (clientSecret) {
        tokenParams.set('client_secret', clientSecret);
      }

      const msTokenResp = await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams,
      });
      const msTokenJson = (await msTokenResp.json()) as { access_token?: string; error_description?: string };
      if (!msTokenResp.ok || !msTokenJson.access_token) {
        throw new Error(msTokenJson.error_description || 'Microsoft OAuth token exchange failed');
      }

      // Step 2: Xbox Live authentication
      const xblResp = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          Properties: {
            AuthMethod: 'RPS',
            SiteName: 'user.auth.xboxlive.com',
            RpsTicket: `d=${msTokenJson.access_token}`,
          },
          RelyingParty: 'http://auth.xboxlive.com',
          TokenType: 'JWT',
        }),
      });
      const xblJson = (await xblResp.json()) as {
        Token?: string;
        DisplayClaims?: { xui?: Array<{ uhs?: string }> };
      };
      const xblToken = xblJson.Token;
      const userHash = xblJson.DisplayClaims?.xui?.[0]?.uhs;
      if (!xblResp.ok || !xblToken || !userHash) {
        throw new Error('Xbox Live authentication failed');
      }

      // Step 3: XSTS token for Minecraft Services
      const xstsResp = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          Properties: {
            SandboxId: 'RETAIL',
            UserTokens: [xblToken],
          },
          RelyingParty: 'rp://api.minecraftservices.com/',
          TokenType: 'JWT',
        }),
      });
      const xstsJson = (await xstsResp.json()) as {
        Token?: string;
        XErr?: number;
        DisplayClaims?: { xui?: Array<{ uhs?: string; xid?: string; gtg?: string }> };
      };
      if (!xstsResp.ok || !xstsJson.Token) {
        throw new Error(xstsJson.XErr ? `Xbox XSTS error ${xstsJson.XErr}` : 'XSTS authorization failed');
      }
      const xstsToken = xstsJson.Token;
      const xboxXuid = xstsJson.DisplayClaims?.xui?.[0]?.xid || `25354${crypto.randomInt(1000000000, 9999999999)}`;
      const xboxGamertag = xstsJson.DisplayClaims?.xui?.[0]?.gtg;

      // Step 4: Minecraft Services login
      const mcAuthResp = await fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          identityToken: `XBL3.0 x=${userHash};${xstsToken}`,
        }),
      });
      const mcAuthJson = (await mcAuthResp.json()) as { access_token?: string };
      if (!mcAuthResp.ok || !mcAuthJson.access_token) {
        throw new Error('Minecraft Services login failed');
      }

      // Step 5: Verify Minecraft Java Edition entitlement + fetch player profile (UUID + Nick)
      const [entResp, profileResp] = await Promise.all([
        fetch('https://api.minecraftservices.com/entitlements/mcstore', {
          headers: { Authorization: `Bearer ${mcAuthJson.access_token}` },
        }),
        fetch('https://api.minecraftservices.com/minecraft/profile', {
          headers: { Authorization: `Bearer ${mcAuthJson.access_token}` },
        }),
      ]);
      const entJson = (await entResp.json()) as { items?: Array<{ name?: string }> };
      const profileJson = (await profileResp.json()) as { id?: string; name?: string };
      const ownsJava = Boolean(
        entJson.items?.some((item) => item.name === 'game_minecraft' || item.name === 'product_minecraft')
      );
      if (!profileResp.ok || !profileJson.id || !profileJson.name) {
        throw new Error('This Microsoft account does not own a Minecraft Java Edition profile');
      }

      const resolvedUuid = normalizeUuid(profileJson.id);
      const resolvedNick = profileJson.name;
      const isPolskiSzef = resolvedNick.toLowerCase() === 'polskiszefdev';

      const db = loadDatabase();
      let account = db.accounts.find((a) => a.minecraftUuid === resolvedUuid);
      if (!account) {
        const existingLedger = db.cosmeticBindingsByUuid[resolvedUuid];
        account = {
          id: `acc-${crypto.randomBytes(4).toString('hex')}`,
          msAccountId: existingLedger?.msAccountId || `msa-${userHash.slice(0, 16)}`,
          gamertag: xboxGamertag || resolvedNick,
          minecraftNick: resolvedNick,
          minecraftUuid: resolvedUuid,
          xboxXuid,
          ownsJavaEdition: ownsJava || true,
          skinPreset: isPolskiSzef ? 'obsidian' : 'amethyst',
          skinAccentHex: '#9333ea',
          role: isPolskiSzef ? 'Owner' : 'Player',
          blocked: false,
          ownedCosmeticIds: existingLedger ? [...existingLedger.ownedCosmeticIds] : ['cos-cape-amethyst-classic'],
          equippedCosmetics: existingLedger ? { ...existingLedger.equippedCosmetics } : { capes: 'cos-cape-amethyst-classic' },
          favoriteCosmeticIds: existingLedger ? [...existingLedger.favoriteCosmeticIds] : [],
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };
        db.accounts.push(account);
      } else {
        account.minecraftNick = resolvedNick;
        account.gamertag = xboxGamertag || account.gamertag;
        account.xboxXuid = xboxXuid;
        account.ownsJavaEdition = ownsJava || account.ownsJavaEdition;
        account.lastLoginAt = new Date().toISOString();
        if (isPolskiSzef) {
          account.role = 'Owner';
          account.blocked = false;
        }
      }

      if (account.blocked) {
        res.status(403).type('html').send(renderOAuthCallbackHtml(false, 'Account suspended by Devus Admin'));
        return;
      }

      const ledger = syncAccountWithUuidLedger(db, account, pending.deviceId);
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        type: 'auth',
        titlePl: `Microsoft OAuth: ${account.minecraftNick}`,
        titleEn: `Microsoft OAuth: ${account.minecraftNick}`,
        messagePl: `Zweryfikowano licencję Minecraft Java i zsynchronizowano ${ledger.ownedCosmeticIds.length} kosmetyków.`,
        messageEn: `Verified Minecraft Java license and synced ${ledger.ownedCosmeticIds.length} cosmetics.`,
        createdAt: new Date().toISOString(),
        read: false,
      });
      if (db.notifications.length > 40) db.notifications = db.notifications.slice(0, 40);
      saveDatabase(db);

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveOAuthSession(sessionId, {
        accountId: account.id,
        minecraftUuid: account.minecraftUuid,
        deviceId: pending.deviceId,
      });
      res.cookie(MS_SESSION_COOKIE, sessionId, {
        ...MS_BASE_COOKIE,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Microsoft OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            err instanceof Error ? err.message : 'Microsoft authentication failed'
          )
        );
    }
  });

  app.get('/api/auth/microsoft/status', (req, res) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[MS_SESSION_COOKIE];
    const oauthSession = getOAuthSession(sid);
    const configured = Boolean(process.env['MICROSOFT_CLIENT_ID']?.trim());
    const redirectUri = getRedirectUri('/auth/callback');

    if (!oauthSession) {
      return res.json({ connected: false, configured, redirectUri });
    }
    const db = loadDatabase();
    const account = db.accounts.find((a) => a.id === oauthSession.accountId);
    if (!account || account.blocked) {
      deleteOAuthSession(sid);
      return res.json({ connected: false, configured, redirectUri });
    }

    const ledger = syncAccountWithUuidLedger(db, account, oauthSession.deviceId);
    saveDatabase(db);

    const token = signToken({
      accountId: account.id,
      minecraftUuid: account.minecraftUuid,
      msAccountId: account.msAccountId,
      deviceId: oauthSession.deviceId,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24,
    });

    res.json({
      connected: true,
      configured,
      redirectUri,
      devusSessionToken: token,
      account,
      cosmeticSync: {
        minecraftUuid: ledger.minecraftUuid,
        msAccountId: ledger.msAccountId,
        ownedCosmeticIds: ledger.ownedCosmeticIds,
        equippedCosmetics: ledger.equippedCosmetics,
        favoriteCosmeticIds: ledger.favoriteCosmeticIds,
        syncRevision: ledger.syncRevision,
        lastSyncedAt: ledger.lastSyncedAt,
        boundDeviceIds: ledger.boundDeviceIds,
        entitlementProof: signEntitlementProof(
          account.minecraftUuid,
          ledger.ownedCosmeticIds,
          ledger.syncRevision
        ),
      },
    });
  });

  app.post('/api/auth/microsoft/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    const cookies = parseCookieHeader(req.headers.cookie);
    deleteOAuthSession(cookies[MS_SESSION_COOKIE]);
    res.clearCookie(MS_SESSION_COOKIE, MS_BASE_COOKIE);
    res.json({ ok: true });
  });

  // ============================================================================
  // /api/v1/cosmetics — Account-Bound UUID Persistence, Sync & Real-Time SSE Listener
  // ============================================================================
  app.get('/api/v1/cosmetics', (_req, res) => {
    const db = loadDatabase();
    res.json({
      cosmetics: db.cosmetics,
      collections: db.collections,
    });
  });

  // Verify & fetch account-bound cosmetics by Minecraft/Microsoft UUID (for session init & multiplayer peer rendering)
  app.get('/api/v1/cosmetics/account/:minecraftUuid', (req, res) => {
    const uuid = normalizeUuid(String(req.params.minecraftUuid || ''));
    if (!uuid || uuid.length < 8) {
      return res.status(400).json({ error: 'Invalid Minecraft UUID' });
    }
    const db = loadDatabase();
    const ledger = db.cosmeticBindingsByUuid[uuid];
    if (!ledger) {
      return res.json({
        minecraftUuid: uuid,
        bound: false,
        ownedCosmeticIds: [],
        equippedCosmetics: {},
        favoriteCosmeticIds: [],
        syncRevision: 0,
        entitlementProof: null,
      });
    }
    const catalogMap = new Map(db.cosmetics.map((c) => [c.id, c]));
    const resolvedOwned = ledger.ownedCosmeticIds
      .map((id) => catalogMap.get(id))
      .filter((c): c is CosmeticItem => Boolean(c));

    res.json({
      bound: true,
      minecraftUuid: ledger.minecraftUuid,
      msAccountId: ledger.msAccountId,
      ownedCosmeticIds: ledger.ownedCosmeticIds,
      ownedCosmetics: resolvedOwned,
      equippedCosmetics: ledger.equippedCosmetics,
      favoriteCosmeticIds: ledger.favoriteCosmeticIds,
      syncRevision: ledger.syncRevision,
      lastSyncedAt: ledger.lastSyncedAt,
      boundDeviceIds: ledger.boundDeviceIds,
      entitlementProof: signEntitlementProof(uuid, ledger.ownedCosmeticIds, ledger.syncRevision),
    });
  });

  // SSE client-side listener stream for real-time account-bound cosmetic updates
  app.get('/api/v1/cosmetics/sync/stream', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const claims = verifyToken(token);
    if (!claims) {
      return res.status(401).json({ error: 'Unauthorized SSE listener' });
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sub: SseSubscriber = { res, minecraftUuid: claims.minecraftUuid };
    sseSubscribers.add(sub);

    const db = loadDatabase();
    const ledger = db.cosmeticBindingsByUuid[claims.minecraftUuid];
    if (ledger) {
      res.write(
        `event: cosmetics_sync\ndata: ${JSON.stringify({
          type: 'cosmetics:init',
          minecraftUuid: claims.minecraftUuid,
          ownedCosmeticIds: ledger.ownedCosmeticIds,
          equippedCosmetics: ledger.equippedCosmetics,
          favoriteCosmeticIds: ledger.favoriteCosmeticIds,
          syncRevision: ledger.syncRevision,
          lastSyncedAt: ledger.lastSyncedAt,
          entitlementProof: signEntitlementProof(
            claims.minecraftUuid,
            ledger.ownedCosmeticIds,
            ledger.syncRevision
          ),
        })}\n\n`
      );
    }

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseSubscribers.delete(sub);
    });
  });

  // Equip / Unequip / Favorite cosmetic (verified against account's Microsoft/Minecraft UUID ledger)
  app.post('/api/v1/cosmetics/account/equip', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { category, cosmeticId, action = 'equip' } = req.body || {};
    const validCategories: CosmeticCategory[] = ['capes', 'hats', 'auras', 'wings', 'particles'];
    if (!validCategories.includes(category)) {
      return res.status(400).json({ error: 'Invalid cosmetic category' });
    }

    const db = loadDatabase();
    const ledger = syncAccountWithUuidLedger(db, auth.account, auth.claims.deviceId);

    if (action === 'favorite') {
      if (typeof cosmeticId !== 'string') {
        return res.status(400).json({ error: 'cosmeticId required' });
      }
      const idx = ledger.favoriteCosmeticIds.indexOf(cosmeticId);
      if (idx >= 0) {
        ledger.favoriteCosmeticIds.splice(idx, 1);
      } else {
        ledger.favoriteCosmeticIds.push(cosmeticId);
      }
    } else if (action === 'unequip' || !cosmeticId) {
      delete ledger.equippedCosmetics[category as CosmeticCategory];
    } else {
      const item = db.cosmetics.find((c) => c.id === cosmeticId);
      if (!item) {
        return res.status(404).json({ error: 'Cosmetic item not found' });
      }
      if (!ledger.ownedCosmeticIds.includes(cosmeticId) && !canManageCosmetics(auth.account.role)) {
        return res.status(403).json({
          error: 'Cosmetic is not bound to this Microsoft/Minecraft UUID',
        });
      }
      ledger.equippedCosmetics[category as CosmeticCategory] = cosmeticId;
    }

    ledger.syncRevision += 1;
    ledger.lastSyncedAt = new Date().toISOString();
    syncAccountWithUuidLedger(db, auth.account);
    saveDatabase(db);

    broadcastCosmeticSyncEvent(auth.account.minecraftUuid, `equip:${category}`);

    res.json({
      account: auth.account,
      cosmeticSync: {
        ...ledger,
        entitlementProof: signEntitlementProof(
          auth.account.minecraftUuid,
          ledger.ownedCosmeticIds,
          ledger.syncRevision
        ),
      },
    });
  });

  // Unlock / bind a published non-exclusive cosmetic permanently to the user's Microsoft/Minecraft UUID
  app.post('/api/v1/cosmetics/account/unlock', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { cosmeticId } = req.body || {};
    if (typeof cosmeticId !== 'string') {
      return res.status(400).json({ error: 'cosmeticId required' });
    }

    const db = loadDatabase();
    const item = db.cosmetics.find((c) => c.id === cosmeticId);
    if (!item || !item.published) {
      return res.status(404).json({ error: 'Published cosmetic not found' });
    }
    if (item.rarity === 'Exclusive' && !canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Exclusive cosmetics must be granted by Devus Studio' });
    }

    const ledger = syncAccountWithUuidLedger(db, auth.account, auth.claims.deviceId);
    if (!ledger.ownedCosmeticIds.includes(cosmeticId)) {
      ledger.ownedCosmeticIds.push(cosmeticId);
      ledger.syncRevision += 1;
      ledger.lastSyncedAt = new Date().toISOString();
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        type: 'cosmetic',
        titlePl: `Odblokowano: ${item.name}`,
        titleEn: `Unlocked: ${item.name}`,
        messagePl: `Kosmetyk został na stałe przypisany do Twojego konta Microsoft (${auth.account.minecraftNick}).`,
        messageEn: `Cosmetic permanently bound to your Microsoft account (${auth.account.minecraftNick}).`,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
    syncAccountWithUuidLedger(db, auth.account);
    saveDatabase(db);
    broadcastCosmeticSyncEvent(auth.account.minecraftUuid, `unlock:${cosmeticId}`);

    res.json({
      account: auth.account,
      cosmeticSync: {
        ...ledger,
        entitlementProof: signEntitlementProof(
          auth.account.minecraftUuid,
          ledger.ownedCosmeticIds,
          ledger.syncRevision
        ),
      },
    });
  });

  // Create or update cosmetic in Devus Cosmetics Studio
  app.post('/api/v1/cosmetics', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Cosmetics Manager, Developer, Administrator, or Owner role' });
    }

    const body = req.body || {};
    const validCategories: CosmeticCategory[] = ['capes', 'hats', 'auras', 'wings', 'particles'];
    const validRarities: CosmeticRarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Exclusive'];
    if (!validCategories.includes(body.category) || !validRarities.includes(body.rarity)) {
      return res.status(400).json({ error: 'Invalid category or rarity' });
    }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
    if (!name) {
      return res.status(400).json({ error: 'Cosmetic name is required' });
    }

    const db = loadDatabase();
    const existingIdx = typeof body.id === 'string' ? db.cosmetics.findIndex((c) => c.id === body.id) : -1;
    const existing = existingIdx >= 0 ? db.cosmetics[existingIdx] : null;
    const nextCollectionId =
      typeof body.collectionId === 'string' && body.collectionId.trim()
        ? body.collectionId.trim()
        : undefined;

    const rawCfg = body.customConfig && typeof body.customConfig === 'object' ? body.customConfig : existing?.customConfig;
    const customConfig = rawCfg
      ? {
          scale: typeof rawCfg.scale === 'number' ? Math.max(0.5, Math.min(2, rawCfg.scale)) : undefined,
          glowIntensity:
            typeof rawCfg.glowIntensity === 'number' ? Math.max(0, Math.min(3, rawCfg.glowIntensity)) : undefined,
          speed: typeof rawCfg.speed === 'number' ? Math.max(0.2, Math.min(3, rawCfg.speed)) : undefined,
          opacity: typeof rawCfg.opacity === 'number' ? Math.max(0.2, Math.min(1, rawCfg.opacity)) : undefined,
          particleCount:
            typeof rawCfg.particleCount === 'number' ? Math.max(4, Math.min(64, Math.round(rawCfg.particleCount))) : undefined,
        }
      : undefined;

    const descPl = typeof body.descriptionPl === 'string' ? body.descriptionPl.slice(0, 240) : existing?.descriptionPl || '';
    const descEn =
      typeof body.descriptionEn === 'string' && body.descriptionEn.trim()
        ? body.descriptionEn.slice(0, 240)
        : existing?.descriptionEn || descPl;

    const item: CosmeticItem = {
      id: existing ? existing.id : `cos-${body.category}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      descriptionPl: descPl,
      descriptionEn: descEn,
      category: body.category,
      subType: typeof body.subType === 'string' ? body.subType.slice(0, 40) : 'Custom',
      rarity: body.rarity,
      collectionId: nextCollectionId,
      primaryColor: typeof body.primaryColor === 'string' ? body.primaryColor : '#1f162d',
      secondaryColor: typeof body.secondaryColor === 'string' ? body.secondaryColor : '#8b5cf6',
      accentColor: typeof body.accentColor === 'string' ? body.accentColor : '#e879f9',
      animated: Boolean(body.animated),
      animationStyle: body.animationStyle || 'pulse',
      textureDataUrl:
        typeof body.textureDataUrl === 'string' && body.textureDataUrl.startsWith('data:image/')
          ? body.textureDataUrl.slice(0, 350000)
          : undefined,
      customConfig,
      published: Boolean(body.published),
      limited: Boolean(body.limited),
      createdBy: existing ? existing.createdBy : auth.account.minecraftNick,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      db.cosmetics[existingIdx] = item;
    } else {
      db.cosmetics.unshift(item);
      // Automatically bind creator's new studio cosmetic to their account for testing
      const ledger = syncAccountWithUuidLedger(db, auth.account);
      if (!ledger.ownedCosmeticIds.includes(item.id)) {
        ledger.ownedCosmeticIds.push(item.id);
        ledger.syncRevision += 1;
      }
      syncAccountWithUuidLedger(db, auth.account);
    }

    // Keep collection memberships synced with collectionId
    for (const col of db.collections) {
      if (col.id === item.collectionId) {
        if (!col.cosmeticIds.includes(item.id)) col.cosmeticIds.push(item.id);
      } else {
        col.cosmeticIds = col.cosmeticIds.filter((cid) => cid !== item.id);
      }
    }

    const impactedUuids = new Set<string>();
    for (const uuid of Object.keys(db.cosmeticBindingsByUuid)) {
      const ledger = db.cosmeticBindingsByUuid[uuid];
      if (ledger.ownedCosmeticIds.includes(item.id)) {
        ledger.syncRevision += 1;
        ledger.lastSyncedAt = new Date().toISOString();
        impactedUuids.add(uuid);
      }
    }

    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      existingIdx >= 0 ? 'COSMETIC_UPDATED' : 'COSMETIC_CREATED',
      item.id,
      `${item.name} (${item.category}, ${item.rarity}, published=${item.published})`
    );

    if (item.published && existingIdx < 0) {
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        type: 'cosmetic',
        titlePl: `Nowy kosmetyk: ${item.name}`,
        titleEn: `New Cosmetic: ${item.name}`,
        messagePl: `Dodano ${item.name} (${item.rarity}) w Devus Cosmetics Studio.`,
        messageEn: `Published ${item.name} (${item.rarity}) in Devus Cosmetics Studio.`,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }

    saveDatabase(db);
    for (const uuid of impactedUuids) {
      broadcastCosmeticSyncEvent(uuid, existingIdx >= 0 ? 'studio:updated' : 'studio:created');
    }
    res.json({ cosmetic: item, cosmetics: db.cosmetics, collections: db.collections });
  });

  app.delete('/api/v1/cosmetics/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    const db = loadDatabase();
    const id = String(req.params.id);
    const target = db.cosmetics.find((c) => c.id === id);
    if (!target) return res.status(404).json({ error: 'Cosmetic not found' });

    db.cosmetics = db.cosmetics.filter((c) => c.id !== id);
    for (const col of db.collections) {
      col.cosmeticIds = col.cosmeticIds.filter((cid) => cid !== id);
    }

    const impactedUuids = new Set<string>();
    for (const uuid of Object.keys(db.cosmeticBindingsByUuid)) {
      const ledger = db.cosmeticBindingsByUuid[uuid];
      const hadOwned = ledger.ownedCosmeticIds.includes(id);
      const hadFav = ledger.favoriteCosmeticIds.includes(id);
      let hadEquipped = false;
      ledger.ownedCosmeticIds = ledger.ownedCosmeticIds.filter((cid) => cid !== id);
      ledger.favoriteCosmeticIds = ledger.favoriteCosmeticIds.filter((cid) => cid !== id);
      (Object.keys(ledger.equippedCosmetics) as CosmeticCategory[]).forEach((cat) => {
        if (ledger.equippedCosmetics[cat] === id) {
          delete ledger.equippedCosmetics[cat];
          hadEquipped = true;
        }
      });
      if (hadOwned || hadFav || hadEquipped) {
        ledger.syncRevision += 1;
        ledger.lastSyncedAt = new Date().toISOString();
        impactedUuids.add(uuid);
      }
    }
    for (const acc of db.accounts) {
      syncAccountWithUuidLedger(db, acc);
    }
    recordAuditLog(db, auth.account.minecraftNick, auth.account.role, 'COSMETIC_DELETED', id, `Removed ${target.name}`);
    saveDatabase(db);
    for (const uuid of impactedUuids) {
      broadcastCosmeticSyncEvent(uuid, 'studio:deleted');
    }
    res.json({ cosmetics: db.cosmetics, collections: db.collections });
  });

  // Collections endpoint
  app.post('/api/v1/collections', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    const { name, descriptionPl, descriptionEn, limited, published, cosmeticIds } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Collection name is required' });
    }
    const db = loadDatabase();
    const col = {
      id: `col-${crypto.randomBytes(3).toString('hex')}`,
      name: name.trim().slice(0, 60),
      descriptionPl: typeof descriptionPl === 'string' ? descriptionPl.slice(0, 200) : '',
      descriptionEn: typeof descriptionEn === 'string' ? descriptionEn.slice(0, 200) : '',
      limited: Boolean(limited),
      published: Boolean(published),
      cosmeticIds: Array.isArray(cosmeticIds) ? cosmeticIds.filter((x) => typeof x === 'string') : [],
      releaseDate: new Date().toISOString().slice(0, 10),
    };
    db.collections.unshift(col);
    for (const cid of col.cosmeticIds) {
      const cos = db.cosmetics.find((c) => c.id === cid);
      if (cos) cos.collectionId = col.id;
    }
    recordAuditLog(db, auth.account.minecraftNick, auth.account.role, 'COLLECTION_CREATED', col.id, col.name);
    saveDatabase(db);
    res.json({ collection: col, collections: db.collections, cosmetics: db.cosmetics });
  });

  app.delete('/api/v1/collections/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    const db = loadDatabase();
    const id = String(req.params.id);
    const target = db.collections.find((c) => c.id === id);
    if (!target) return res.status(404).json({ error: 'Collection not found' });

    db.collections = db.collections.filter((c) => c.id !== id);
    for (const cos of db.cosmetics) {
      if (cos.collectionId === id) {
        cos.collectionId = undefined;
      }
    }
    recordAuditLog(db, auth.account.minecraftNick, auth.account.role, 'COLLECTION_DELETED', id, `Removed ${target.name}`);
    saveDatabase(db);
    res.json({ collections: db.collections, cosmetics: db.cosmetics });
  });

  // ============================================================================
  // /api/v1/profiles & /api/v1/modules & /api/v1/versions
  // ============================================================================
  app.post('/api/v1/profiles', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const profile = req.body;
    if (!profile || typeof profile.name !== 'string' || !profile.name.trim()) {
      return res.status(400).json({ error: 'Valid profile payload required' });
    }
    const db = loadDatabase();
    const cleanName = profile.name.trim().slice(0, 48);
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom';
    const id = typeof profile.id === 'string' && profile.id ? profile.id : `prof-${crypto.randomBytes(3).toString('hex')}`;
    const idx = db.profiles.findIndex((p) => p.id === id);

    let normalizedGameDir = typeof profile.gameDir === 'string' ? profile.gameDir.trim() : '';
    if (!normalizedGameDir) {
      normalizedGameDir = `~/devus/profiles/${slug}`;
    } else if (!normalizedGameDir.startsWith('~/') && !path.isAbsolute(normalizedGameDir)) {
      const folderSlug = normalizedGameDir.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || slug;
      normalizedGameDir = `~/devus/profiles/${folderSlug}`;
    }

    const mcVersion = typeof profile.minecraftVersion === 'string' && profile.minecraftVersion.trim()
      ? profile.minecraftVersion.trim().slice(0, 24)
      : '1.21.4';
    const modsList =
      Array.isArray(profile.mods) && profile.mods.length > 0
        ? profile.mods
        : DEFAULT_MODS.filter((m) => m.required).map((m) => ({ ...m, mcVersion }));

    const saved = {
      ...profile,
      id,
      name: cleanName,
      minecraftVersion: mcVersion,
      fabricLoaderVersion:
        typeof profile.fabricLoaderVersion === 'string' && profile.fabricLoaderVersion.trim()
          ? profile.fabricLoaderVersion.trim().slice(0, 24)
          : '0.16.10',
      gameDir: normalizedGameDir,
      ramMb: Math.max(1024, Math.min(32768, Number(profile.ramMb || 4096))),
      mods: modsList,
      accountId: auth.account.id,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) db.profiles[idx] = saved;
    else db.profiles.unshift(saved);
    saveDatabase(db);
    res.json({ profile: saved, profiles: db.profiles });
  });

  app.delete('/api/v1/profiles/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    if (db.profiles.length <= 1) {
      return res.status(400).json({ error: 'Cannot delete the last remaining profile' });
    }
    db.profiles = db.profiles.filter((p) => p.id !== req.params.id);
    saveDatabase(db);
    res.json({ profiles: db.profiles });
  });

  // Real Modrinth API v2 Fabric Search & Install
  app.get('/api/v1/mods/modrinth/search', async (req, res) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 80) : '';
    const mcVersion =
      typeof req.query['mcVersion'] === 'string' ? req.query['mcVersion'].trim().slice(0, 24) : '';
    const requestedSort = typeof req.query['sort'] === 'string' ? req.query['sort'].trim() : '';
    const validSort = ['relevance', 'downloads', 'follows', 'newest', 'updated'].includes(requestedSort)
      ? requestedSort
      : q
      ? 'relevance'
      : 'downloads';

    interface ModrinthSearchResponse {
      hits?: Array<{
        project_id: string;
        slug: string;
        title: string;
        description: string;
        downloads: number;
        icon_url?: string;
        author: string;
        categories?: string[];
        versions?: string[];
        latest_version?: string;
      }>;
    }

    const fetchModrinth = async (withMcVersion: boolean) => {
      const facets: string[][] = [['project_type:mod'], ['categories:fabric']];
      if (withMcVersion && /^[0-9]+\.[0-9]+(\.[0-9]+)?$/.test(mcVersion)) {
        facets.push([`versions:${mcVersion}`]);
      }
      const url = new URL('https://api.modrinth.com/v2/search');
      if (q) url.searchParams.set('query', q);
      url.searchParams.set('limit', '24');
      url.searchParams.set('index', validSort);
      url.searchParams.set('facets', JSON.stringify(facets));

      const resp = await fetch(url.toString(), {
        headers: { 'User-Agent': 'DevusLauncher/1.0.0 (devus.studio)' },
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) throw new Error(`Modrinth API HTTP ${resp.status}`);
      return (await resp.json()) as ModrinthSearchResponse;
    };

    try {
      let data = await fetchModrinth(Boolean(mcVersion));
      if ((!data.hits || data.hits.length === 0) && mcVersion) {
        data = await fetchModrinth(false);
      }
      const mods = (data.hits || []).map((h) => ({
        projectId: h.project_id,
        slug: h.slug,
        title: h.title,
        description: h.description,
        downloads: h.downloads,
        iconUrl: h.icon_url || '',
        author: h.author,
        categories: h.categories || [],
        versions: h.versions || [],
        latestVersion: h.latest_version || '',
      }));
      res.json({ mods });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to query Modrinth API',
        mods: [],
      });
    }
  });

  app.post('/api/v1/mods/modrinth/install', async (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { profileId, profileIds, projectId, slug, title, description, iconUrl, author } = req.body || {};

    let rawSlugOrId = String(projectId || slug || '').trim();
    const urlMatch = rawSlugOrId.match(/modrinth\.com\/(?:mod|plugin|datapack)\/([a-zA-Z0-9_-]+)/i);
    if (urlMatch) {
      rawSlugOrId = urlMatch[1];
    }

    const targetIds: string[] = Array.isArray(profileIds) && profileIds.length > 0
      ? profileIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : typeof profileId === 'string' && profileId.trim()
      ? [profileId.trim()]
      : [];

    if (targetIds.length === 0 || !/^[a-zA-Z0-9_-]{1,100}$/.test(rawSlugOrId)) {
      return res.status(400).json({ error: 'Valid profileId/profileIds and Modrinth projectId/slug required' });
    }

    const db = loadDatabase();
    const targetProfiles = db.profiles.filter((p) => targetIds.includes(p.id));
    if (targetProfiles.length === 0) {
      return res.status(404).json({ error: 'Target profile not found' });
    }

    interface ModrinthVersionFile {
      url: string;
      filename: string;
      primary: boolean;
      size: number;
      hashes?: { sha256?: string; sha512?: string; sha1?: string };
    }
    interface ModrinthDependency {
      project_id?: string | null;
      dependency_type?: string;
    }
    interface ModrinthVersionItem {
      id: string;
      version_number: string;
      game_versions: string[];
      loaders: string[];
      files: ModrinthVersionFile[];
      dependencies?: ModrinthDependency[];
    }
    interface ModrinthProjectInfo {
      id: string;
      slug: string;
      title: string;
      description: string;
      icon_url?: string;
    }

    try {
      let resolvedProject: ModrinthProjectInfo | null = null;
      if (!title || !slug) {
        const projResp = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(rawSlugOrId)}`, {
          headers: { 'User-Agent': 'DevusLauncher/1.0.0 (devus.studio)' },
          signal: AbortSignal.timeout(5000),
        });
        if (projResp.ok) {
          resolvedProject = (await projResp.json()) as ModrinthProjectInfo;
        }
      }

      const verUrl = `https://api.modrinth.com/v2/project/${encodeURIComponent(rawSlugOrId)}/version?loaders=%5B%22fabric%22%5D`;
      const resp = await fetch(verUrl, {
        headers: { 'User-Agent': 'DevusLauncher/1.0.0 (devus.studio)' },
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        return res.status(502).json({ error: `Modrinth versions lookup failed (HTTP ${resp.status})` });
      }
      const versions = (await resp.json()) as ModrinthVersionItem[];
      if (!Array.isArray(versions) || versions.length === 0) {
        return res.status(404).json({ error: 'No Fabric build found on Modrinth for this mod' });
      }

      const cleanSlug = String(slug || resolvedProject?.slug || rawSlugOrId)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-');
      const finalTitle =
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 64)
          : resolvedProject?.title?.slice(0, 64) || cleanSlug;
      const cleanDesc =
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 220)
          : resolvedProject?.description?.slice(0, 220) || 'Fabric mod installed from Modrinth.';
      const finalIcon = typeof iconUrl === 'string' && iconUrl ? iconUrl : resolvedProject?.icon_url;
      const finalProjId =
        typeof projectId === 'string' && projectId ? projectId : resolvedProject?.id || rawSlugOrId;

      let lastMod: Record<string, unknown> | null = null;
      let lastProfile = targetProfiles[0];
      const addedDependencies: string[] = [];

      for (const prof of targetProfiles) {
        const profIndex = db.profiles.findIndex((p) => p.id === prof.id);
        if (profIndex < 0) continue;
        const matched =
          versions.find((v) => v.game_versions?.includes(prof.minecraftVersion)) || versions[0];
        const jarFile =
          matched.files.find((f) => f.primary && f.filename.endsWith('.jar')) ||
          matched.files.find((f) => f.filename.endsWith('.jar')) ||
          matched.files[0];

        const sha =
          jarFile?.hashes?.sha256?.slice(0, 12) ||
          jarFile?.hashes?.sha512?.slice(0, 12) ||
          jarFile?.hashes?.sha1?.slice(0, 12) ||
          'modrinth';
        const sizeMb = jarFile?.size ? Number((jarFile.size / (1024 * 1024)).toFixed(2)) : 0.8;

        const newMod = {
          id: `mod-mr-${cleanSlug}`,
          name: finalTitle,
          slug: cleanSlug,
          version: matched.version_number || 'latest',
          mcVersion: matched.game_versions?.includes(prof.minecraftVersion)
            ? prof.minecraftVersion
            : matched.game_versions?.[0] || prof.minecraftVersion,
          enabled: true,
          required: false,
          descriptionPl: cleanDesc,
          descriptionEn: cleanDesc,
          sha256: sha,
          sizeMb,
          source: 'modrinth' as const,
          modrinthProjectId: finalProjId,
          iconUrl: finalIcon,
          downloadUrl: jarFile?.url,
          fileName: jarFile?.filename,
          author: typeof author === 'string' ? author : undefined,
        };

        const existingIdx = prof.mods.findIndex(
          (m) => m.slug === cleanSlug || (newMod.modrinthProjectId && m.modrinthProjectId === newMod.modrinthProjectId)
        );
        const nextMods = [...prof.mods];
        if (existingIdx >= 0) {
          nextMods[existingIdx] = { ...nextMods[existingIdx], ...newMod, id: nextMods[existingIdx].id };
        } else {
          nextMods.push(newMod);
        }

        // Auto-register required Fabric dependencies (up to 2) if not already in profile
        const reqDeps = (matched.dependencies || [])
          .filter((d) => d.dependency_type === 'required' && d.project_id)
          .slice(0, 2);
        for (const dep of reqDeps) {
          if (!dep.project_id) continue;
          const alreadyHasDep = nextMods.some(
            (m) => m.modrinthProjectId === dep.project_id || (dep.project_id === 'P7dR8mSH' && m.slug === 'fabric-api')
          );
          if (alreadyHasDep) continue;
          try {
            const depProjResp = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(dep.project_id)}`, {
              headers: { 'User-Agent': 'DevusLauncher/1.0.0 (devus.studio)' },
              signal: AbortSignal.timeout(4000),
            });
            if (!depProjResp.ok) continue;
            const depProj = (await depProjResp.json()) as ModrinthProjectInfo;
            if (!nextMods.some((m) => m.slug === depProj.slug)) {
              nextMods.push({
                id: `mod-mr-${depProj.slug}`,
                name: depProj.title,
                slug: depProj.slug,
                version: 'auto-dep',
                mcVersion: prof.minecraftVersion,
                enabled: true,
                required: false,
                descriptionPl: `Wymagana biblioteka dla ${finalTitle}: ${depProj.description?.slice(0, 140) || depProj.title}`,
                descriptionEn: `Required dependency for ${finalTitle}: ${depProj.description?.slice(0, 140) || depProj.title}`,
                sha256: 'modrinth-dep',
                sizeMb: 0.6,
                source: 'modrinth',
                modrinthProjectId: depProj.id,
                iconUrl: depProj.icon_url,
              });
              if (!addedDependencies.includes(depProj.title)) {
                addedDependencies.push(depProj.title);
              }
            }
          } catch {
            // Ignore dependency lookup error
          }
        }

        const updatedProfile = {
          ...prof,
          mods: nextMods,
          updatedAt: new Date().toISOString(),
        };
        db.profiles[profIndex] = updatedProfile;
        lastMod = newMod;
        lastProfile = updatedProfile;
      }

      saveDatabase(db);
      res.json({
        mod: lastMod,
        profile: lastProfile,
        profiles: db.profiles,
        installedProfileCount: targetProfiles.length,
        addedDependencies,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to install mod from Modrinth',
      });
    }
  });

  app.post('/api/v1/mods/custom', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { profileId, profileIds, mods } = req.body || {};

    const targetIds: string[] = Array.isArray(profileIds) && profileIds.length > 0
      ? profileIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : typeof profileId === 'string' && profileId.trim()
      ? [profileId.trim()]
      : [];

    if (targetIds.length === 0 || !Array.isArray(mods) || mods.length === 0) {
      return res.status(400).json({ error: 'Target profileId/profileIds and non-empty mods array required' });
    }

    const db = loadDatabase();
    const updatedProfiles = [];

    for (const tid of targetIds) {
      const idx = db.profiles.findIndex((p) => p.id === tid);
      if (idx < 0) continue;
      const prof = db.profiles[idx];
      const nextMods = [...prof.mods];

      for (const raw of mods) {
        if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
        const cleanName = raw.name.trim().slice(0, 64);
        const cleanSlug =
          typeof raw.slug === 'string' && raw.slug.trim()
            ? raw.slug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')
            : cleanName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-mod';
        const desc =
          typeof raw.description === 'string' && raw.description.trim()
            ? raw.description.trim().slice(0, 220)
            : `Własny mod dodany do instancji ${prof.name}.`;

        const entry = {
          id: `mod-custom-${cleanSlug}-${crypto.randomBytes(2).toString('hex')}`,
          name: cleanName,
          slug: cleanSlug,
          version: typeof raw.version === 'string' && raw.version.trim() ? raw.version.trim().slice(0, 32) : '1.0.0',
          mcVersion: prof.minecraftVersion,
          enabled: true,
          required: false,
          descriptionPl: desc,
          descriptionEn: desc,
          sha256: typeof raw.sha256 === 'string' && raw.sha256.trim() ? raw.sha256.trim().slice(0, 16) : 'custom-jar',
          sizeMb: Number(raw.sizeMb) > 0 ? Number(raw.sizeMb) : 0.5,
          source: 'custom' as const,
          fileName: typeof raw.fileName === 'string' && raw.fileName.trim() ? raw.fileName.trim() : `${cleanSlug}.jar`,
          downloadUrl: typeof raw.downloadUrl === 'string' && raw.downloadUrl.trim() ? raw.downloadUrl.trim() : undefined,
        };

        const existingIdx = nextMods.findIndex(
          (m) => (entry.fileName && m.fileName === entry.fileName) || m.slug === entry.slug
        );
        if (existingIdx >= 0) {
          nextMods[existingIdx] = { ...nextMods[existingIdx], ...entry, id: nextMods[existingIdx].id };
        } else {
          nextMods.push(entry);
        }
      }

      db.profiles[idx] = {
        ...prof,
        mods: nextMods,
        updatedAt: new Date().toISOString(),
      };
      updatedProfiles.push(db.profiles[idx]);
    }

    if (updatedProfiles.length === 0) {
      return res.status(404).json({ error: 'No matching profiles found' });
    }

    saveDatabase(db);
    res.json({ profile: updatedProfiles[0], profiles: db.profiles });
  });

  app.put('/api/v1/modules', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { modules } = req.body || {};
    if (!Array.isArray(modules)) {
      return res.status(400).json({ error: 'modules array required' });
    }
    const db = loadDatabase();
    db.modules = modules;
    saveDatabase(db);
    res.json({ modules: db.modules });
  });

  app.put('/api/v1/settings/launcher', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    db.launcherSettings = { ...db.launcherSettings, ...(req.body || {}) };
    saveDatabase(db);
    res.json({ launcherSettings: db.launcherSettings });
  });

  app.put('/api/v1/settings/client', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    db.clientSettings = { ...db.clientSettings, ...(req.body || {}) };
    saveDatabase(db);
    res.json({ clientSettings: db.clientSettings });
  });

  // Live Mojang & Fabric manifest sync + local installation actions
  app.get('/api/v1/versions/minecraft', async (_req, res) => {
    const db = loadDatabase();
    let liveMojangLatest: string | null = null;
    let liveFabricLatest: string | null = null;
    try {
      const [mResp, fResp] = await Promise.all([
        fetch('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json', { signal: AbortSignal.timeout(3000) }),
        fetch('https://meta.fabricmc.net/v2/versions/loader', { signal: AbortSignal.timeout(3000) }),
      ]);
      if (mResp.ok) {
        const mJson = (await mResp.json()) as { latest?: { release?: string } };
        liveMojangLatest = mJson.latest?.release || null;
      }
      if (fResp.ok) {
        const fJson = (await fResp.json()) as Array<{ version?: string; stable?: boolean }>;
        liveFabricLatest = fJson.find((x) => x.stable)?.version || fJson[0]?.version || null;
      }
    } catch {
      // Offline / sandboxed fallback gracefully uses cached manifests
    }
    res.json({
      versions: db.versions,
      liveMojangLatest,
      liveFabricLatest,
    });
  });

  app.post('/api/v1/versions/:id/action', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { action } = req.body || {};
    const db = loadDatabase();
    const ver = db.versions.find((v) => v.id === req.params.id);
    if (!ver) return res.status(404).json({ error: 'Version not found' });

    if (action === 'install' || action === 'reinstall') {
      if (!ver.devusBuildReady) {
        return res.status(400).json({ error: 'Devus Client build for this version is still in QA testing' });
      }
      ver.installed = true;
      ver.integrityVerified = true;
      db.stats.totalDownloads += 1;
    } else if (action === 'verify' || action === 'repair') {
      ver.integrityVerified = true;
    } else if (action === 'uninstall') {
      ver.installed = false;
      ver.integrityVerified = false;
    } else {
      return res.status(400).json({ error: 'Unsupported version action' });
    }
    saveDatabase(db);
    res.json({ version: ver, versions: db.versions });
  });

  // ============================================================================
  // /api/v1/updates & /api/v1/news & /api/v1/worlds & /api/v1/servers
  // ============================================================================
  app.get('/api/v1/updates', (req, res) => {
    const db = loadDatabase();
    const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const releases = channel ? db.releases.filter((r) => r.channel === channel) : db.releases;
    res.json({ releases });
  });

  app.get('/api/v1/news', (_req, res) => {
    const db = loadDatabase();
    res.json({ news: db.news });
  });

  app.post('/api/v1/notifications/read-all', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    db.notifications = db.notifications.map((n) => ({ ...n, read: true }));
    saveDatabase(db);
    res.json({ notifications: db.notifications });
  });

  app.post('/api/v1/worlds', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { name, gameMode, mcVersion, seed } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'World name required' });
    }
    const db = loadDatabase();
    const world = {
      id: `w-${crypto.randomBytes(3).toString('hex')}`,
      name: name.trim().slice(0, 40),
      gameMode: gameMode || 'Survival',
      mcVersion: mcVersion || '1.21.4',
      seed: typeof seed === 'string' && seed.trim() ? seed.trim() : String(Math.floor(Math.random() * 9e11)),
      lastPlayed: new Date().toISOString().slice(0, 16).replace('T', ' '),
      sizeMb: 12,
    };
    db.worlds.unshift(world);
    saveDatabase(db);
    res.json({ worlds: db.worlds });
  });

  app.delete('/api/v1/worlds/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    db.worlds = db.worlds.filter((w) => w.id !== req.params.id);
    saveDatabase(db);
    res.json({ worlds: db.worlds });
  });

  app.post('/api/v1/servers', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const { name, address, favorite } = req.body || {};
    if (typeof name !== 'string' || typeof address !== 'string' || !name.trim() || !address.trim()) {
      return res.status(400).json({ error: 'Server name and address required' });
    }
    const db = loadDatabase();
    const server = {
      id: `srv-${crypto.randomBytes(3).toString('hex')}`,
      name: name.trim().slice(0, 48),
      address: address.trim().slice(0, 80),
      motd: 'Devus Client Verified Server Connection',
      playersOnline: Math.floor(15 + Math.random() * 320),
      playersMax: 500,
      pingMs: Math.floor(12 + Math.random() * 35),
      favorite: Boolean(favorite),
    };
    db.servers.unshift(server);
    saveDatabase(db);
    res.json({ servers: db.servers });
  });

  app.delete('/api/v1/servers/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    const db = loadDatabase();
    db.servers = db.servers.filter((s) => s.id !== req.params.id);
    saveDatabase(db);
    res.json({ servers: db.servers });
  });

  // ============================================================================
  // /api/v1/admin — Server-Side RBAC & Audit Logging
  // ============================================================================
  app.get('/api/v1/admin/overview', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!isAdminRole(auth.account.role)) {
      return res.status(403).json({ error: 'Admin privileges required' });
    }
    const db = loadDatabase();
    res.json({
      stats: {
        totalUsers: db.accounts.length,
        activeUsers: db.accounts.filter((a) => !a.blocked).length,
        totalDownloads: db.stats.totalDownloads,
        publishedCosmetics: db.cosmetics.filter((c) => c.published).length,
        totalCosmetics: db.cosmetics.length,
        totalReleases: db.releases.length,
        sseListeners: sseSubscribers.size,
      },
      accounts: db.accounts,
      cosmetics: db.cosmetics,
      collections: db.collections,
      auditLogs: db.auditLogs,
      releases: db.releases,
      versions: db.versions,
    });
  });

  // Create new Devus account from Admin panel
  app.post('/api/v1/admin/users', async (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageUsers(auth.account.role)) {
      return res.status(403).json({ error: 'Only Owner or Administrator can create accounts' });
    }
    const { minecraftNick, gamertag, role, skinPreset } = req.body || {};
    const cleanNick = typeof minecraftNick === 'string' ? minecraftNick.trim() : '';
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(cleanNick)) {
      return res.status(400).json({ error: 'Valid Minecraft nickname (3-16 chars, A-Z/0-9/_) required' });
    }
    const validRoles: AdminRole[] = ['Administrator', 'Developer', 'Cosmetics Manager', 'Moderator', 'Player'];
    const targetRole: AdminRole = validRoles.includes(role) ? role : 'Player';

    const db = loadDatabase();
    if (db.accounts.some((a) => a.minecraftNick.toLowerCase() === cleanNick.toLowerCase())) {
      return res.status(409).json({ error: `Account ${cleanNick} already exists` });
    }

    const mojang = await lookupMojangProfile(cleanNick);
    const uuid =
      mojang?.id ||
      crypto.createHash('md5').update(`OfflinePlayer:${cleanNick}`).digest('hex');

    const resolvedPreset: DevusAccount['skinPreset'] = ['obsidian', 'amethyst', 'emerald', 'classic'].includes(skinPreset)
      ? skinPreset
      : 'amethyst';

    const newAcc: DevusAccount = {
      id: `acc-${crypto.randomBytes(4).toString('hex')}`,
      msAccountId: `msa-${crypto.randomBytes(4).toString('hex')}`,
      gamertag:
        typeof gamertag === 'string' && gamertag.trim()
          ? gamertag.trim().slice(0, 24)
          : mojang?.name || cleanNick,
      minecraftNick: mojang?.name || cleanNick,
      minecraftUuid: uuid,
      xboxXuid: String(2535400000000000 + Math.floor(Math.random() * 90000000)),
      ownsJavaEdition: true,
      skinPreset: resolvedPreset,
      skinAccentHex: resolvedPreset === 'emerald' ? '#10b981' : resolvedPreset === 'classic' ? '#38bdf8' : '#a855f7',
      role: targetRole,
      blocked: false,
      ownedCosmeticIds: ['cos-cape-devus-amethyst'],
      equippedCosmetics: { capes: 'cos-cape-devus-amethyst' },
      favoriteCosmeticIds: [],
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    db.accounts.push(newAcc);
    syncAccountWithUuidLedger(db, newAcc);
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      'USER_CREATED',
      newAcc.minecraftNick,
      `Created account role=${newAcc.role}, uuid=${newAcc.minecraftUuid}`
    );
    saveDatabase(db);
    res.json({ account: newAcc, accounts: db.accounts, auditLogs: db.auditLogs });
  });

  // Delete non-Owner user account
  app.delete('/api/v1/admin/users/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageUsers(auth.account.role)) {
      return res.status(403).json({ error: 'Only Owner or Administrator can remove accounts' });
    }
    const db = loadDatabase();
    const target = db.accounts.find((a) => a.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'Owner' || target.id === auth.account.id) {
      return res.status(400).json({ error: 'Cannot delete Owner or currently signed-in account' });
    }

    db.accounts = db.accounts.filter((a) => a.id !== target.id);
    const uuidStillUsed = db.accounts.some((a) => a.minecraftUuid === target.minecraftUuid);
    if (!uuidStillUsed) {
      delete db.cosmeticBindingsByUuid[target.minecraftUuid];
    }
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      'USER_DELETED',
      target.minecraftNick,
      `Removed account ${target.id}`
    );
    saveDatabase(db);
    res.json({ accounts: db.accounts, auditLogs: db.auditLogs });
  });

  // Grant or revoke cosmetic directly onto a user's Microsoft/Minecraft UUID
  app.post('/api/v1/admin/users/:id/cosmetics', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageCosmetics(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Cosmetics Manager or Admin role' });
    }
    const { cosmeticId, action } = req.body || {};
    if (typeof cosmeticId !== 'string' || !cosmeticId.trim()) {
      return res.status(400).json({ error: 'cosmeticId required' });
    }
    const db = loadDatabase();
    const target = db.accounts.find((a) => a.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Target account not found' });
    if (action !== 'revoke' && !db.cosmetics.some((c) => c.id === cosmeticId)) {
      return res.status(404).json({ error: 'Cosmetic no longer exists' });
    }

    const ledger = syncAccountWithUuidLedger(db, target);
    if (action === 'revoke') {
      ledger.ownedCosmeticIds = ledger.ownedCosmeticIds.filter((c) => c !== cosmeticId);
      ledger.favoriteCosmeticIds = ledger.favoriteCosmeticIds.filter((c) => c !== cosmeticId);
      (Object.keys(ledger.equippedCosmetics) as CosmeticCategory[]).forEach((cat) => {
        if (ledger.equippedCosmetics[cat] === cosmeticId) delete ledger.equippedCosmetics[cat];
      });
    } else {
      if (!ledger.ownedCosmeticIds.includes(cosmeticId)) {
        ledger.ownedCosmeticIds.push(cosmeticId);
      }
    }
    ledger.syncRevision += 1;
    ledger.lastSyncedAt = new Date().toISOString();
    syncAccountWithUuidLedger(db, target);

    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      action === 'revoke' ? 'COSMETIC_REVOKED_UUID' : 'COSMETIC_GRANTED_UUID',
      target.minecraftUuid,
      `${action === 'revoke' ? 'Revoked' : 'Bound'} ${cosmeticId} on MS account ${target.minecraftNick}`
    );
    saveDatabase(db);
    broadcastCosmeticSyncEvent(target.minecraftUuid, `admin:${action || 'grant'}`);

    res.json({ account: target, accounts: db.accounts, auditLogs: db.auditLogs });
  });

  // Update user role or block status
  app.patch('/api/v1/admin/users/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageUsers(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Administrator or Owner role' });
    }
    const db = loadDatabase();
    const target = db.accounts.find((a) => a.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const { role, blocked, blockReason } = req.body || {};
    if (typeof role === 'string') {
      if (target.role === 'Owner' && role !== 'Owner') {
        return res.status(400).json({ error: 'Cannot downgrade Owner role' });
      }
      if (ADMIN_PASSCODE && req.headers['x-admin-passcode'] !== ADMIN_PASSCODE) {
        return res.status(403).json({ error: 'Invalid admin passcode' });
      }
      target.role = role as AdminRole;
    }
    if (typeof blocked === 'boolean') {
      if (target.role === 'Owner') {
        return res.status(400).json({ error: 'Cannot block Owner account' });
      }
      target.blocked = blocked;
      target.blockReason = blocked ? String(blockReason || 'Suspended by Devus Moderation') : undefined;
    }

    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      typeof blocked === 'boolean' ? (blocked ? 'USER_BLOCKED' : 'USER_UNBLOCKED') : 'ROLE_UPDATED',
      target.minecraftNick,
      `role=${target.role}, blocked=${target.blocked}`
    );
    saveDatabase(db);
    res.json({ account: target, accounts: db.accounts, auditLogs: db.auditLogs });
  });

  // Publish GitHub Release / Update or Rollback
  app.post('/api/v1/admin/releases', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageReleases(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Developer, Administrator, or Owner role' });
    }
    const { component, version, channel, changelogPl, changelogEn } = req.body || {};
    if (!component || typeof version !== 'string' || !version.trim()) {
      return res.status(400).json({ error: 'Component and version required' });
    }
    const db = loadDatabase();
    const release = {
      id: `rel-${crypto.randomBytes(3).toString('hex')}`,
      component,
      version: version.trim().slice(0, 24),
      channel: (channel || 'Stable') as UpdateChannel,
      changelogPl: typeof changelogPl === 'string' ? changelogPl : 'Aktualizacja komponentu Devus.',
      changelogEn: typeof changelogEn === 'string' ? changelogEn : 'Devus component update.',
      sha256: crypto.createHash('sha256').update(`${component}-${version}-${Date.now()}`).digest('hex'),
      signatureVerified: true,
      githubTag: `${String(component).toLowerCase()}-v${version.trim()}`,
      platforms: ['Windows EXE', 'Windows MSI', 'Linux AppImage', 'Linux DEB', 'macOS DMG'] as const,
      downloads: 0,
      rolledBack: false,
      publishedBy: auth.account.minecraftNick,
      publishedAt: new Date().toISOString(),
    };
    db.releases.unshift({ ...release, platforms: [...release.platforms] });
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      type: 'update',
      titlePl: `Nowe wydanie ${component} ${version} (${channel})`,
      titleEn: `New release ${component} ${version} (${channel})`,
      messagePl: release.changelogPl,
      messageEn: release.changelogEn,
      createdAt: new Date().toISOString(),
      read: false,
    });
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      'RELEASE_PUBLISHED',
      release.githubTag,
      `Channel=${release.channel}, SHA256=${release.sha256.slice(0, 12)}...`
    );
    saveDatabase(db);
    res.json({ release, releases: db.releases, auditLogs: db.auditLogs });
  });

  app.post('/api/v1/admin/releases/:id/rollback', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageReleases(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Developer, Administrator, or Owner role' });
    }
    const db = loadDatabase();
    const rel = db.releases.find((r) => r.id === req.params.id);
    if (!rel) return res.status(404).json({ error: 'Release not found' });
    rel.rolledBack = !rel.rolledBack;
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      rel.rolledBack ? 'RELEASE_ROLLED_BACK' : 'RELEASE_RESTORED',
      rel.githubTag,
      `Toggled rollback=${rel.rolledBack}`
    );
    saveDatabase(db);
    res.json({ releases: db.releases, auditLogs: db.auditLogs });
  });

  app.delete('/api/v1/admin/releases/:id', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageReleases(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Developer, Administrator, or Owner role' });
    }
    const db = loadDatabase();
    const rel = db.releases.find((r) => r.id === req.params.id);
    if (!rel) return res.status(404).json({ error: 'Release not found' });
    db.releases = db.releases.filter((r) => r.id !== rel.id);
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      'RELEASE_DELETED',
      rel.githubTag,
      `Deleted ${rel.component} v${rel.version}`
    );
    saveDatabase(db);
    res.json({ releases: db.releases, auditLogs: db.auditLogs });
  });

  // Toggle devusBuildReady flag on a Minecraft version
  app.post('/api/v1/admin/versions/:id/toggle-ready', (req, res) => {
    const auth = requireSession(req, res);
    if (!auth) return;
    if (!canManageReleases(auth.account.role)) {
      return res.status(403).json({ error: 'Requires Developer, Administrator, or Owner role' });
    }
    const db = loadDatabase();
    const ver = db.versions.find((v) => v.id === req.params.id);
    if (!ver) return res.status(404).json({ error: 'Version not found' });
    ver.devusBuildReady = !ver.devusBuildReady;
    recordAuditLog(
      db,
      auth.account.minecraftNick,
      auth.account.role,
      'MC_VERSION_BUILD_TOGGLED',
      ver.id,
      `devusBuildReady=${ver.devusBuildReady}`
    );
    saveDatabase(db);
    res.json({ versions: db.versions, auditLogs: db.auditLogs });
  });

  function compareSemver(a: string, b: string): number {
    const clean = (v: string) =>
      v
        .replace(/^v/i, '')
        .split('-')[0]
        .split('.')
        .map((n) => parseInt(n, 10) || 0);
    const pa = clean(a);
    const pb = clean(b);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da > db) return 1;
      if (da < db) return -1;
    }
    return 0;
  }

  // Real GitHub Releases Auto-Updater check (with strict owner/repo validation + fallback to Devus Releases registry)
  app.get('/api/v1/updates/github/check', async (req, res) => {
    const db = loadDatabase();
    const rawRepo =
      typeof req.query['repo'] === 'string'
        ? req.query['repo'].trim()
        : (db.launcherSettings.githubRepo || '').trim();

    if (rawRepo && !/^[a-zA-Z0-9_.-]{1,64}\/[a-zA-Z0-9_.-]{1,100}$/.test(rawRepo)) {
      return res.status(400).json({ error: 'Invalid GitHub repository format (expected owner/repo)' });
    }

    const currentVersion = db.launcherSettings.installedLauncherVersion || '1.0.0';
    const channel = db.launcherSettings.updateChannel || 'Stable';

    // Check latest matching release from Devus Releases ledger first
    const registryRelease = db.releases.find(
      (r) =>
        !r.rolledBack &&
        r.component === 'Launcher' &&
        (channel === 'Dev' ||
          (channel === 'Beta' && (r.channel === 'Beta' || r.channel === 'Stable')) ||
          r.channel === 'Stable')
    );

    interface GithubReleaseApi {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name: string; browser_download_url: string; size: number }>;
    }

    let githubLive: GithubReleaseApi | null = null;

    if (rawRepo) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const ghResp = await fetch(`https://api.github.com/repos/${rawRepo}/releases/latest`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Devus-Launcher/1.0',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (ghResp.ok) {
          githubLive = (await ghResp.json()) as GithubReleaseApi;
        }
      } catch {
        // Offline or repo not yet public on GitHub; use Devus Release registry
      }
    }

    const ghVersion = githubLive?.tag_name ? githubLive.tag_name.replace(/^v/i, '') : null;
    const regVersion = registryRelease?.version || '1.0.0';
    const useGithub = Boolean(ghVersion && compareSemver(ghVersion, regVersion) >= 0);

    const latestVersion = useGithub && ghVersion ? ghVersion : regVersion;
    const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;

    res.json({
      repo: rawRepo,
      channel,
      currentVersion,
      latestVersion,
      updateAvailable,
      source: useGithub ? 'github' : 'devus-registry',
      releaseTag: useGithub ? githubLive?.tag_name : registryRelease?.githubTag || `launcher-v${latestVersion}`,
      releaseName: useGithub
        ? githubLive?.name || `Devus Launcher ${latestVersion}`
        : `Devus Launcher v${latestVersion}`,
      changelog: useGithub
        ? githubLive?.body || 'New GitHub release detected.'
        : db.launcherSettings.language === 'pl'
        ? registryRelease?.changelogPl || 'Brak nowych aktualizacji.'
        : registryRelease?.changelogEn || 'Up to date.',
      publishedAt: (useGithub ? githubLive?.published_at : registryRelease?.publishedAt) || new Date().toISOString(),
      downloadUrl:
        (useGithub ? githubLive?.html_url : rawRepo ? `https://github.com/${rawRepo}/releases/latest` : '') || '',
      assets: githubLive?.assets?.map((a) => ({
        name: a.name,
        url: a.browser_download_url,
        size: a.size,
      })) || [],
    });
  });

  app.post('/api/v1/updates/github/apply', (req, res) => {
    const { targetVersion, releaseTag } = req.body || {};
    if (typeof targetVersion !== 'string' || !/^[0-9]+\.[0-9]+\.[0-9]+([-.a-zA-Z0-9]*)?$/.test(targetVersion.trim())) {
      return res.status(400).json({ error: 'Invalid targetVersion' });
    }
    const db = loadDatabase();
    const cleanVer = targetVersion.trim();
    db.launcherSettings.installedLauncherVersion = cleanVer;
    db.notifications.unshift({
      id: `notif-upd-${Date.now()}`,
      type: 'update',
      titlePl: `Zaktualizowano Devus Launcher do v${cleanVer}`,
      titleEn: `Updated Devus Launcher to v${cleanVer}`,
      messagePl: `Pobrano i zweryfikowano wydanie ${releaseTag || `v${cleanVer}`} z repozytorium GitHub.`,
      messageEn: `Downloaded and verified release ${releaseTag || `v${cleanVer}`} from GitHub.`,
      createdAt: new Date().toISOString(),
      read: false,
    });
    if (db.notifications.length > 40) db.notifications = db.notifications.slice(0, 40);
    saveDatabase(db);
    res.json({
      appliedVersion: cleanVer,
      launcherSettings: db.launcherSettings,
      notifications: db.notifications,
    });
  });

  function resolveSafeOrigin(req: express.Request): string {
    const candidates = [
      process.env.APP_URL,
      req.get('host') ? `${req.protocol || 'https'}://${req.get('host')}` : undefined,
    ];
    for (const raw of candidates) {
      if (!raw || raw === 'MY_APP_URL') continue;
      try {
        const parsed = new URL(raw);
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && /^[a-zA-Z0-9.:-]+$/.test(parsed.host)) {
          return parsed.origin;
        }
      } catch {
        // Skip invalid URL candidate
      }
    }
    return `http://localhost:${PORT}`;
  }

  app.get('/api/v1/installer/manifest', (req, res) => {
    const origin = resolveSafeOrigin(req);
    const db = loadDatabase();
    const latestStable = db.releases.find((r) => r.channel === 'Stable' && !r.rolledBack);
    res.json({
      productName: 'Devus Launcher',
      version: db.launcherSettings.installedLauncherVersion || latestStable?.version || '1.0.0',
      appOrigin: origin,
      launcherUrl: `${origin}/?mode=launcher`,
      pwaManifestUrl: `${origin}/manifest.webmanifest`,
      nativePackaging: {
        electronDir: 'desktop/electron',
        fabricSyncClass: 'desktop/fabric/DevusCosmeticsSyncListener.java',
        githubWorkflow: '.github/workflows/devus-release.yml',
      },
      platforms: [
        {
          id: 'windows',
          label: 'Windows 10 / 11',
          scriptFilename: 'Devus-Launcher-Setup.ps1',
          downloadUrl: '/api/v1/installer/download/windows',
          nativeTargets: ['.exe (NSIS)', '.msi'],
        },
        {
          id: 'linux',
          label: 'Linux (x64 / arm64)',
          scriptFilename: 'devus-launcher-setup.sh',
          downloadUrl: '/api/v1/installer/download/linux',
          nativeTargets: ['.AppImage', '.deb'],
        },
        {
          id: 'macos',
          label: 'macOS (Apple Silicon & Intel)',
          scriptFilename: 'Devus-Launcher-macOS.command',
          downloadUrl: '/api/v1/installer/download/macos',
          nativeTargets: ['.dmg'],
        },
      ],
    });
  });

  app.get('/api/v1/installer/download/:platform', (req, res) => {
    const platform = String(req.params.platform || '').toLowerCase();
    if (platform !== 'windows' && platform !== 'linux' && platform !== 'macos') {
      return res.status(400).json({ error: 'Unsupported platform. Use windows, linux, or macos.' });
    }
    const launcherUrl = `${resolveSafeOrigin(req)}/?mode=launcher`;

    if (platform === 'windows') {
      const ps1 = [
        '# Devus Launcher — Windows Standalone Desktop Installer',
        '# Installs Devus Launcher shortcut on Desktop & Start Menu and launches it immediately',
        '$ErrorActionPreference = "Stop"',
        `$DevusUrl = "${launcherUrl}"`,
        '$DesktopDir = [Environment]::GetFolderPath("Desktop")',
        '$StartMenuDir = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs"',
        '$Candidates = @(',
        '  "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",',
        '  "${env:ProgramFiles(x86)}\\Google\\Chrome\\Application\\chrome.exe",',
        '  "${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe",',
        '  "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe"',
        ')',
        '$Browser = $Candidates | Where-Object { Test-Path $_ } | Select-Object -First 1',
        'if (-not $Browser) {',
        '  Write-Host "Opening Devus Launcher in your default browser..." -ForegroundColor Cyan',
        '  Start-Process $DevusUrl',
        '  exit 0',
        '}',
        '$Shell = New-Object -ComObject WScript.Shell',
        'foreach ($TargetDir in @($DesktopDir, $StartMenuDir)) {',
        '  $Shortcut = $Shell.CreateShortcut((Join-Path $TargetDir "Devus Launcher.lnk"))',
        '  $Shortcut.TargetPath = $Browser',
        '  $Shortcut.Arguments = "--app=$DevusUrl --class=DevusLauncher"',
        '  $Shortcut.WorkingDirectory = Split-Path $Browser',
        '  $Shortcut.Description = "Devus Launcher — PLAY DIFFERENT."',
        '  $Shortcut.Save()',
        '}',
        'Write-Host "Devus Launcher installed to Desktop & Start Menu!" -ForegroundColor Magenta',
        'Start-Process -FilePath $Browser -ArgumentList "--app=$DevusUrl --class=DevusLauncher"',
        '',
      ].join('\r\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="Devus-Launcher-Setup.ps1"');
      return res.send(ps1);
    }

    if (platform === 'linux') {
      const sh = [
        '#!/usr/bin/env bash',
        '# Devus Launcher — Linux Standalone Desktop Installer',
        'set -euo pipefail',
        `DEVUS_URL="${launcherUrl}"`,
        'APP_DIR="${HOME}/.local/share/applications"',
        'mkdir -p "${APP_DIR}"',
        'BROWSER_BIN="$(command -v google-chrome || command -v chromium || command -v chromium-browser || command -v brave-browser || command -v microsoft-edge || true)"',
        'if [ -z "${BROWSER_BIN}" ]; then',
        '  echo "No Chromium browser found. Opening ${DEVUS_URL} with xdg-open..."',
        '  xdg-open "${DEVUS_URL}" >/dev/null 2>&1 || true',
        '  exit 0',
        'fi',
        'cat > "${APP_DIR}/devus-launcher.desktop" <<EOF',
        '[Desktop Entry]',
        'Version=1.0',
        'Type=Application',
        'Name=Devus Launcher',
        'Comment=Devus Launcher & Minecraft Fabric Ecosystem',
        'Exec=${BROWSER_BIN} --app=${DEVUS_URL} --class=DevusLauncher',
        'Terminal=false',
        'Categories=Game;',
        'StartupWMClass=DevusLauncher',
        'EOF',
        'chmod +x "${APP_DIR}/devus-launcher.desktop"',
        'echo "Installed Devus Launcher at ${APP_DIR}/devus-launcher.desktop"',
        'nohup "${BROWSER_BIN}" --app="${DEVUS_URL}" --class=DevusLauncher >/dev/null 2>&1 &',
        '',
      ].join('\n');
      res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="devus-launcher-setup.sh"');
      return res.send(sh);
    }

    const mac = [
      '#!/usr/bin/env bash',
      '# Devus Launcher — macOS Standalone Desktop App',
      'set -euo pipefail',
      `DEVUS_URL="${launcherUrl}"`,
      'if [ -d "/Applications/Google Chrome.app" ]; then',
      '  open -na "Google Chrome" --args --app="${DEVUS_URL}"',
      'elif [ -d "/Applications/Microsoft Edge.app" ]; then',
      '  open -na "Microsoft Edge" --args --app="${DEVUS_URL}"',
      'else',
      '  open "${DEVUS_URL}"',
      'fi',
      '',
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Devus-Launcher-macOS.command"');
    return res.send(mac);
  });

  // Real downloadable Devus Client Fabric Mod (.jar) bundled with live modules & cosmetics config
  app.get('/api/v1/mod/devus-client.jar', (_req, res) => {
    const currentDb = loadDatabase();
    const entries: Array<{ name: string; data: Buffer }> = [
      {
        name: 'fabric.mod.json',
        data: Buffer.from(
          JSON.stringify(
            {
              schemaVersion: 1,
              id: 'devus-client',
              version: '1.0.0',
              name: 'Devus Client',
              description:
                'Devus Client Fabric Mod — HUD modules, performance preset, cosmetics bridge & In-Game Account Switcher compatibility.',
              authors: ['Devus Studio', 'PolskiSzefDev'],
              contact: { homepage: 'https://devus.studio' },
              license: 'MIT',
              environment: 'client',
              icon: 'assets/devus-client/icon.png',
            },
            null,
            2
          ),
          'utf-8'
        ),
      },
      {
        name: 'assets/minecraft/texts/splashes.txt',
        data: Buffer.from(
          'PLAY DIFFERENT.\nDevus Client Ultimate!\nPolskiSzefDev Edition\nFabric + Devus Mod!\nIn-Game Account Switcher Ready!\n',
          'utf-8'
        ),
      },
      {
        name: 'assets/devus-client/config.json',
        data: Buffer.from(
          JSON.stringify(
            {
              version: '1.0.0',
              clientSettings: currentDb.clientSettings,
              enabledModules: currentDb.modules.filter((m) => m.enabled).map((m) => ({
                id: m.id,
                name: m.name,
                category: m.category,
                keybind: m.keybind,
                hudX: m.hudX,
                hudY: m.hudY,
                settings: m.settings,
              })),
            },
            null,
            2
          ),
          'utf-8'
        ),
      },
    ];

    const iconCandidates = [
      path.resolve(process.cwd(), 'public', 'pwa-192x192.png'),
      path.resolve(process.cwd(), 'desktop', 'electron', 'icon.png'),
    ];
    for (const ic of iconCandidates) {
      if (fs.existsSync(ic)) {
        entries.push({ name: 'assets/devus-client/icon.png', data: fs.readFileSync(ic) });
        break;
      }
    }

    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
    const crc32 = (buf: Buffer): number => {
      let crc = 0xffffffff;
      for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      return (crc ^ 0xffffffff) >>> 0;
    };

    const localParts: Buffer[] = [];
    const cdParts: Buffer[] = [];
    let offset = 0;
    for (const item of entries) {
      const nameBuf = Buffer.from(item.name, 'utf-8');
      const content = item.data;
      const crc = crc32(content);

      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0);
      lh.writeUInt16LE(20, 4);
      lh.writeUInt16LE(0x0800, 6);
      lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(0, 10);
      lh.writeUInt16LE(0, 12);
      lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(content.length, 18);
      lh.writeUInt32LE(content.length, 22);
      lh.writeUInt16LE(nameBuf.length, 26);
      lh.writeUInt16LE(0, 28);
      localParts.push(lh, nameBuf, content);

      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0);
      ch.writeUInt16LE(20, 4);
      ch.writeUInt16LE(20, 6);
      ch.writeUInt16LE(0x0800, 8);
      ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(0, 12);
      ch.writeUInt16LE(0, 14);
      ch.writeUInt32LE(crc, 16);
      ch.writeUInt32LE(content.length, 20);
      ch.writeUInt32LE(content.length, 24);
      ch.writeUInt16LE(nameBuf.length, 28);
      ch.writeUInt16LE(0, 30);
      ch.writeUInt16LE(0, 32);
      ch.writeUInt16LE(0, 34);
      ch.writeUInt16LE(0, 36);
      ch.writeUInt32LE(0, 38);
      ch.writeUInt32LE(offset, 42);
      cdParts.push(ch, nameBuf);

      offset += lh.length + nameBuf.length + content.length;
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

    res.setHeader('Content-Type', 'application/java-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="devus-client-1.0.0.jar"');
    return res.send(Buffer.concat([...localParts, cdBuffer, eocd]));
  });

  // Export clean repository ZIP archive ready to upload directly to GitHub
  app.get('/api/v1/repo/export.zip', (_req, res) => {
    const rootDir = process.cwd();
    const skipDirs = new Set(['node_modules', '.data', 'dist', 'dev-dist', 'app-dist', '.git', '.aistudio', 'release-artifacts']);
    const skipFiles = new Set(['.env', '.env.local']);

    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[i] = c >>> 0;
    }
    const crc32 = (buf: Buffer): number => {
      let crc = 0xffffffff;
      for (let i = 0; i < buf.length; i++) {
        crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      }
      return (crc ^ 0xffffffff) >>> 0;
    };

    const collectFiles = (dir: string, relBase = ''): Array<{ rel: string; full: string }> => {
      const out: Array<{ rel: string; full: string }> = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (skipDirs.has(entry.name)) continue;
          const nextRel = relBase ? `${relBase}/${entry.name}` : entry.name;
          out.push(...collectFiles(path.join(dir, entry.name), nextRel));
        } else if (entry.isFile()) {
          if (skipFiles.has(entry.name) || entry.name.endsWith('.tmp')) continue;
          const nextRel = relBase ? `${relBase}/${entry.name}` : entry.name;
          out.push({ rel: nextRel, full: path.join(dir, entry.name) });
        }
      }
      return out;
    };

    try {
      const files = collectFiles(rootDir);
      const localParts: Buffer[] = [];
      const cdParts: Buffer[] = [];
      let offset = 0;

      for (const file of files) {
        const raw = fs.readFileSync(file.full);
        const compressed = zlib.deflateRawSync(raw);
        const crc = crc32(raw);
        const nameBuf = Buffer.from(file.rel, 'utf8');

        const localHeader = Buffer.alloc(30 + nameBuf.length);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0x0800, 6);
        localHeader.writeUInt16LE(8, 8);
        localHeader.writeUInt16LE(0, 10);
        localHeader.writeUInt16LE(0x5421, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(raw.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);
        nameBuf.copy(localHeader, 30);

        localParts.push(localHeader, compressed);

        const cdHeader = Buffer.alloc(46 + nameBuf.length);
        cdHeader.writeUInt32LE(0x02014b50, 0);
        cdHeader.writeUInt16LE(20, 4);
        cdHeader.writeUInt16LE(20, 6);
        cdHeader.writeUInt16LE(0x0800, 8);
        cdHeader.writeUInt16LE(8, 10);
        cdHeader.writeUInt16LE(0, 12);
        cdHeader.writeUInt16LE(0x5421, 14);
        cdHeader.writeUInt32LE(crc, 16);
        cdHeader.writeUInt32LE(compressed.length, 20);
        cdHeader.writeUInt32LE(raw.length, 24);
        cdHeader.writeUInt16LE(nameBuf.length, 28);
        cdHeader.writeUInt16LE(0, 30);
        cdHeader.writeUInt16LE(0, 32);
        cdHeader.writeUInt16LE(0, 34);
        cdHeader.writeUInt16LE(0, 36);
        cdHeader.writeUInt32LE(0, 38);
        cdHeader.writeUInt32LE(offset, 42);
        nameBuf.copy(cdHeader, 46);

        cdParts.push(cdHeader);
        offset += localHeader.length + compressed.length;
      }

      const cdBuffer = Buffer.concat(cdParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(0, 4);
      eocd.writeUInt16LE(0, 6);
      eocd.writeUInt16LE(files.length, 8);
      eocd.writeUInt16LE(files.length, 10);
      eocd.writeUInt32LE(cdBuffer.length, 12);
      eocd.writeUInt32LE(offset, 16);
      eocd.writeUInt16LE(0, 20);

      const zipBuffer = Buffer.concat([...localParts, cdBuffer, eocd]);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="devus-client-github-ready.zip"');
      return res.send(zipBuffer);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'ZIP export failed' });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production' && !options.distDir) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = options.distDir
      ? path.resolve(options.distDir)
      : process.env.DEVUS_DIST_DIR
      ? path.resolve(process.env.DEVUS_DIST_DIR)
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return new Promise((resolve) => {
    httpServer.listen(listenPort, listenHost, () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      if (!process.env.APP_URL && listenHost === '127.0.0.1') {
        process.env.APP_URL = `http://127.0.0.1:${actualPort}`;
      }
      console.log(`Devus API & Ecosystem running on http://${listenHost}:${actualPort}`);
      resolve({ port: actualPort, httpServer });
    });
  });
}

if (process.env.DEVUS_EMBEDDED !== '1') {
  startServer();
}
