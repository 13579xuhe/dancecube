import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COOKIE = 'ly_sid';
const TTL_SECONDS = 7 * 24 * 3600;

export class SessionStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'sessions.json');
    this.sessions = new Map();
    this.writeTimer = null;
    this.load();
    setInterval(() => this.cleanup(), 10 * 60 * 1000).unref();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const now = Date.now();
      for (const [sid, session] of Object.entries(raw.sessions || {})) {
        if (session && session.expiresAt > now) this.sessions.set(sid, session);
      }
    } catch {
      /* 首次运行没有会话文件 */
    }
  }

  persist() {
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      try {
        fs.mkdirSync(this.dataDir, { recursive: true });
        const tmp = `${this.file}.${process.pid}.tmp`;
        const payload = JSON.stringify({ version: 1, sessions: Object.fromEntries(this.sessions) });
        fs.writeFileSync(tmp, payload, { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(tmp, this.file);
      } catch (err) {
        console.error('[session] 写入失败:', err.message);
      }
    }, 120);
    this.writeTimer.unref?.();
  }

  create(tokenData, user) {
    const sid = crypto.randomBytes(24).toString('base64url');
    const now = Date.now();
    const session = {
      sid,
      token: tokenData.token,
      refreshToken: tokenData.refreshToken || null,
      userId: user?.id || tokenData.userId || null,
      user: user || null,
      tokenIssuedAt: now,
      tokenExpiresAt: tokenData.expiresIn ? now + tokenData.expiresIn * 1000 : now + TTL_SECONDS * 1000,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: Math.min(now + TTL_SECONDS * 1000, tokenData.expiresIn ? now + tokenData.expiresIn * 1000 : now + TTL_SECONDS * 1000),
    };
    this.sessions.set(sid, session);
    this.persist();
    return session;
  }

  get(sid) {
    if (!sid) return null;
    const session = this.sessions.get(sid);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(sid);
      this.persist();
      return null;
    }
    session.lastSeenAt = Date.now();
    return session;
  }

  update(sid, patch) {
    const session = this.sessions.get(sid);
    if (!session) return null;
    Object.assign(session, patch);
    this.persist();
    return session;
  }

  destroy(sid) {
    const existed = this.sessions.delete(sid);
    if (existed) this.persist();
    return existed;
  }

  cleanup() {
    const now = Date.now();
    let changed = false;
    for (const [sid, s] of this.sessions) {
      if (s.expiresAt <= now) {
        this.sessions.delete(sid);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  count() {
    return this.sessions.size;
  }
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function getSid(req) {
  return parseCookies(req.headers.cookie || '')[COOKIE] || null;
}

export function sessionCookie(sid, secure = false) {
  const parts = [
    `${COOKIE}=${encodeURIComponent(sid)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${TTL_SECONDS}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function publicSession(session) {
  if (!session) return { authenticated: false };
  return {
    authenticated: true,
    user: session.user,
    userId: session.userId,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    tokenExpiresAt: session.tokenExpiresAt,
    hasRefreshToken: Boolean(session.refreshToken),
  };
}
