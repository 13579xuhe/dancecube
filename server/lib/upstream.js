import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const UPSTREAM = (process.env.DANCE_API_BASE || 'https://dancedemo.shenghuayule.com/Dance').replace(/\/+$/, '');
const TIMEOUT = Number(process.env.DANCE_API_TIMEOUT || 20000);

export const config = {
  upstream: UPSTREAM,
  timeout: TIMEOUT,
  appName: '灵韵舞立方工具箱',
  version: '1.11.25',
};

/** 官方接口返回的内容可能是 JSON / 文本 / 图片，这里统一归一化。 */
export async function upstream(pathname, options = {}) {
  const {
    method = 'GET',
    query = null,
    body = null,
    token = null,
    contentType = null,
    headers: extraHeaders = {},
    timeout = TIMEOUT,
  } = options;

  const url = new URL(UPSTREAM + pathname);
  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      if (Array.isArray(value)) url.searchParams.set(key, value.join(','));
      else url.searchParams.set(key, String(value));
    }
  }

  const headers = {
    Accept: 'application/json, text/plain, */*',
    'User-Agent': 'LingYunTools/1.0 (Node.js)',
    ...extraHeaders,
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload = body;
  if (body && typeof body === 'object' && !(body instanceof URLSearchParams) && !Buffer.isBuffer(body)) {
    if (contentType === 'application/x-www-form-urlencoded') {
      payload = new URLSearchParams(body).toString();
    } else {
      payload = JSON.stringify(body);
      headers['Content-Type'] = contentType || 'application/json';
    }
  } else if (body instanceof URLSearchParams) {
    payload = body.toString();
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (typeof body === 'string') {
    payload = body;
    if (contentType) headers['Content-Type'] = contentType;
  }

  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : payload,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    const e = new Error(
      err.name === 'TimeoutError'
        ? `官方接口请求超时（${Math.round(timeout / 1000)}s）`
        : `无法连接官方接口：${err.message}`,
    );
    e.code = 'UPSTREAM_UNREACHABLE';
    e.upstreamStatus = 0;
    throw e;
  }

  const type = response.headers.get('content-type') || '';
  const buffer = Buffer.from(await response.arrayBuffer());
  let data;
  let text = null;
  if (type.includes('json')) {
    text = buffer.toString('utf8');
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
  } else if (type.startsWith('image/')) {
    data = `data:${type.split(';')[0]};base64,${buffer.toString('base64')}`;
  } else {
    text = buffer.toString('utf8');
    data = text;
    // 有些接口返回 text/plain 包裹的 JSON
    if (text && /^[\[{]/.test(text.trim())) {
      try { data = JSON.parse(text); } catch { /* keep text */ }
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    contentType: type,
    data,
    text,
    bytes: buffer.length,
    elapsed: Date.now() - startedAt,
    headers: {
      'x-request-id': response.headers.get('x-request-id') || '',
    },
  };
}

export async function tokenRequest(fields) {
  return upstream('/token', {
    method: 'POST',
    body: new URLSearchParams(fields),
    contentType: 'application/x-www-form-urlencoded',
    token: null,
  });
}

export function extractTokenPayload(data) {
  if (!data || typeof data !== 'object') return null;
  const token = data.access_token || data.accessToken || null;
  if (!token) return null;
  return {
    token,
    refreshToken: data.refresh_token || data.refreshToken || null,
    userId: data.userId || data.user_id || data.UserID || null,
    expiresIn: Number(data.expires_in || data.expiresIn || 604800) || 604800,
    expires: data.expires || null,
    refreshExpires: data.refreshExpires || null,
    issued: data.issued || null,
  };
}

export async function fetchProfile(token, userId) {
  if (!token) return null;
  if (userId) {
    const res = await upstream('/api/User/GetInfo', {
      query: { userId, getNationRank: true },
      token,
    });
    if (res.ok && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) return res.data;
  }
  // 用账户接口反查当前用户 ID，再取资料
  const account = await upstream('/api/User/GetAccountInfo', { token });
  if (account.ok && account.data && typeof account.data === 'object') {
    const id = account.data.UserID || account.data.userId;
    if (id) {
      const res = await upstream('/api/User/GetInfo', {
        query: { userId: id, getNationRank: true },
        token,
      });
      if (res.ok && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) return res.data;
    }
  }
  return null;
}

export function normalizeUser(profile, fallback = {}) {
  if (!profile || typeof profile !== 'object') {
    return {
      id: fallback.userId ? String(fallback.userId) : null,
      name: fallback.name || '舞立方玩家',
      avatar: fallback.avatar || '',
      raw: null,
    };
  }
  return {
    id: profile.UserID != null ? String(profile.UserID) : fallback.userId ? String(fallback.userId) : null,
    name: profile.UserName || fallback.name || '舞立方玩家',
    avatar: profile.HeadimgURL || fallback.avatar || '',
    sex: profile.Sex,
    city: profile.CityName || '',
    teamId: profile.TeamID,
    teamName: profile.TeamName || '',
    vip: Boolean(profile.IsVIP),
    musicScore: profile.MusicScore,
    point: profile.Point,
    rankNation: profile.RankNation,
    lvRatio: profile.LvRatio,
    comboPercent: profile.ComboPercent,
    winTimes: profile.WinTimes,
    coins: profile.Coins,
    gameLev: profile.GameLev,
    gameLevName: profile.GameLevName,
    maxCursorSpeed: profile.MaxCursorSpeed,
    musicSpeed: profile.MusicSpeed,
    titleUrl: profile.TitleUrl || '',
    headimgBox: profile.HeadimgBoxPath || '',
    isPrivate: Boolean(profile.IsPrivate),
    raw: profile,
  };
}

/** 只允许下载官方资源域名，避免把服务端当作任意 URL 代理。 */
const DOWNLOAD_HOSTS = [
  'shenghuayule.com',
  'aliyuncs.com',
  'myqcloud.com',
  'weixin.qq.com',
  'apifox.com',
];

export function isAllowedAssetUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return DOWNLOAD_HOSTS.some((host) => u.hostname === host || u.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

export function makeId(bytes = 18) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

export function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

export function safeJoin(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split('?')[0]);
  const normalized = path.normalize(decoded).replace(/\\/g, '/');
  const full = path.join(root, normalized);
  const rel = path.relative(root, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return full;
}








