import './lib/env.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  config,
  upstream,
  tokenRequest,
  extractTokenPayload,
  fetchProfile,
  normalizeUser,
  isAllowedAssetUrl,
  safeJoin,
} from './lib/upstream.js';
import {
  SessionStore,
  getSid,
  sessionCookie,
  clearCookie,
  publicSession,
} from './lib/session.js';
import { CoverLibrary } from './lib/cover-library.js';
import { SocialStore } from './lib/social.js';
import { DEFAULT_BANNED_WORDS, findViolation, normalizeBannedWords } from './lib/moderation.js';
import { createToolbox } from './lib/toolbox.js';
import { createApiCache } from './lib/api-cache.js';
import { negotiateEncoding, compressBuffer } from './lib/http-compress.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3210);
const HOST = process.env.HOST || '127.0.0.1';

const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'spec.json'), 'utf8'));
const endpointMap = new Map(spec.endpoints.map((e) => [e.id, e]));
const sessions = new SessionStore(DATA);
const coverLibrary = new CoverLibrary(path.join(DATA, 'official-covers.json'));
const social = new SocialStore(DATA);
const toolbox = createToolbox({ dataDir: DATA });
const apiCache = createApiCache();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const health = {
  checkedAt: 0,
  ok: null,
  latency: null,
  message: '',
};

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
}

function sendJson(res, status, payload) {
  let body = Buffer.from(JSON.stringify(payload), 'utf8');
  const encoding = negotiateEncoding(res.req);
  const compressed = compressBuffer(body, encoding);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (compressed) {
    body = compressed;
    headers['Content-Encoding'] = encoding;
    headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  securityHeaders(res);
  res.writeHead(status, headers);
  res.end(body);
}

function sendText(res, status, text, type = 'text/plain; charset=utf-8') {
  let body = Buffer.from(text, 'utf8');
  const encoding = negotiateEncoding(res.req);
  const compressed = compressBuffer(body, encoding);
  const headers = {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  };
  if (compressed) {
    body = compressed;
    headers['Content-Encoding'] = encoding;
    headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  securityHeaders(res);
  res.writeHead(status, headers);
  res.end(body);
}

function sendError(res, status, message, code = 'ERROR', extra = {}) {
  sendJson(res, status, { ok: false, error: message, code, ...extra });
}

async function readBody(req, limit = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const err = new Error('请求体过大');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  const type = String(req.headers['content-type'] || '');
  if (type.includes('application/json')) {
    try { return JSON.parse(raw); } catch {
      const err = new Error('JSON 格式不正确');
      err.status = 400;
      throw err;
    }
  }
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  return raw;
}

function isSecure(req) {
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket.encrypted);
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return host === req.headers.host;
  } catch {
    return false;
  }
}

function setSessionCookie(res, req, sid) {
  res.setHeader('Set-Cookie', sessionCookie(sid, isSecure(req)));
}

async function establish(req, res, tokenData, profile) {
  const user = normalizeUser(profile, {
    userId: tokenData.userId || null,
    name: profile?.UserName || '舞立方玩家',
    avatar: profile?.HeadimgURL || '',
  });
  if (!user.id && tokenData.userId) user.id = String(tokenData.userId);
  const session = sessions.create(tokenData, user);
  setSessionCookie(res, req, session.sid);
  return session;
}

async function loadProfileSafe(token, userId) {
  try {
    return await fetchProfile(token, userId || null);
  } catch (err) {
    console.warn('[profile]', err.message);
    return null;
  }
}

async function handleAuthQR(req, res, url) {
  const response = await upstream('/api/Common/GetQrCode');
  if (!response.ok) {
    return sendError(res, 502, '官方二维码接口暂时不可用', 'UPSTREAM_ERROR', { upstreamStatus: response.status });
  }
  const data = response.data || {};
  const id = data.ID || data.id;
  const qrUrl = data.QrcodeUrl || data.QrcodeURL || data.qrcodeUrl;
  if (!id || !qrUrl) return sendError(res, 502, '官方二维码响应格式异常', 'UPSTREAM_BAD_RESPONSE');
  sendJson(res, 200, {
    ok: true,
    id,
    qrcodeUrl: qrUrl,
    expireTime: data.ExpireTime || null,
    tip: '请使用微信扫描二维码，并在手机上确认登录',
  });
}

async function handleAuthQRStatus(req, res, url) {
  const id = url.searchParams.get('id');
  if (!id) return sendError(res, 400, '缺少二维码 ID', 'BAD_REQUEST');
  const response = await tokenRequest({
    client_type: 'qrcode',
    grant_type: 'client_credentials',
    client_id: id,
  });
  if (response.status === 401 || response.status === 400) {
    // 未扫码时官方可能返回 401，也可能返回 400 / unauthorized_client，
    // 这两种都代表“尚未授权”，不能当成二维码过期。
    return sendJson(res, 200, { ok: true, status: 'pending' });
  }
  if (!response.ok) {
    return sendJson(res, 200, {
      ok: true,
      status: response.status === 404 || response.status === 410 ? 'expired' : 'error',
      message: typeof response.data === 'object' ? response.data?.error : response.text,
    });
  }
  const tokenData = extractTokenPayload(response.data);
  if (!tokenData) return sendError(res, 502, '登录响应缺少 access_token', 'UPSTREAM_BAD_RESPONSE');
  const profile = await loadProfileSafe(tokenData.token, tokenData.userId);
  const session = await establish(req, res, tokenData, profile);
  sendJson(res, 200, {
    ok: true,
    status: 'authorized',
    session: publicSession(session),
  });
}

async function handleAuthCaptcha(req, res, url) {
  const phone = url.searchParams.get('phone');
  if (!/^1[3-9]\d{9}$/.test(phone || '')) return sendError(res, 400, '请输入正确的手机号', 'BAD_PHONE');
  const response = await upstream('/api/Common/GetGraphCode', { query: { phone } });
  if (!response.ok) return sendError(res, 502, '图形验证码获取失败', 'UPSTREAM_ERROR');
  let data = response.data;
  if (typeof data === 'string') {
    data = data.trim().replace(/^"(.*)"$/s, '$1').replace(/\\\//g, '/');
  }
  if (typeof data === 'string' && data.startsWith('data:image/')) {
    return sendJson(res, 200, { ok: true, image: data });
  }
  if (typeof data === 'string' && data.length > 100) {
    const mime = response.contentType?.includes('png') ? 'png' : 'gif';
    return sendJson(res, 200, { ok: true, image: `data:image/${mime};base64,${data}` });
  }
  sendError(res, 502, typeof data === 'string' && data ? data : '图形验证码响应异常', 'UPSTREAM_BAD_RESPONSE');
}

function extractDigitCode(data) {
  if (data == null) return null;
  if (typeof data === 'object') {
    const raw = data.code || data.Code || data.SMSCode || data.smsCode || data.data;
    return raw != null ? String(raw).replace(/\D/g, '') || null : null;
  }
  const text = String(data).trim().replace(/^"(.*)"$/s, '$1');
  const match = text.match(/(?<!\d)(\d{4,8})(?!\d)/);
  return match ? match[1] : null;
}

async function handleAuthSms(req, res) {
  const body = await readBody(req);
  const phone = String(body.phone || '').trim();
  const graphCode = String(body.graphCode || '').trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) return sendError(res, 400, '请输入正确的手机号', 'BAD_PHONE');
  if (!graphCode) return sendError(res, 400, '请输入图形验证码', 'BAD_CAPTCHA');
  const response = await upstream('/api/Common/GetSMSCode', { query: { phone, graphCode } });
  if (!response.ok) {
    return sendError(res, 502, '短信验证码获取失败，请刷新图形验证码后重试', 'UPSTREAM_ERROR', {
      upstreamStatus: response.status,
    });
  }
  const code = extractDigitCode(response.data);
  const rawText = typeof response.data === 'string' ? response.data.slice(0, 120) : '';
  sendJson(res, 200, {
    ok: true,
    code,
    message: code ? '验证码已获取' : rawText || '验证码已发送，请查看手机短信',
  });
}

async function loginWithPhone(req, res, phone, smsCode) {
  const response = await tokenRequest({
    client_type: 'phone',
    grant_type: 'client_credentials',
    client_id: phone,
    client_secret: smsCode,
  });
  if (!response.ok) {
    return sendError(res, response.status === 400 ? 401 : 502, '登录失败，请检查手机号与验证码', 'LOGIN_FAILED', {
      upstreamStatus: response.status,
      upstream: response.data,
    });
  }
  const tokenData = extractTokenPayload(response.data);
  if (!tokenData) return sendError(res, 502, '登录响应缺少 access_token', 'UPSTREAM_BAD_RESPONSE');
  const profile = await loadProfileSafe(tokenData.token, tokenData.userId);
  const session = await establish(req, res, tokenData, profile);
  sendJson(res, 200, { ok: true, session: publicSession(session) });
}

async function handleAuthPhone(req, res) {
  const body = await readBody(req);
  const phone = String(body.phone || '').trim();
  const smsCode = String(body.code || body.smsCode || '').trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) return sendError(res, 400, '请输入正确的手机号', 'BAD_PHONE');
  if (!/^\d{4,8}$/.test(smsCode)) return sendError(res, 400, '请输入短信验证码', 'BAD_SMS');
  await loginWithPhone(req, res, phone, smsCode);
}

async function handleAuthToken(req, res) {
  const body = await readBody(req);
  const token = String(body.token || '').trim().replace(/^bearer\s+/i, '');
  let userId = String(body.userId || '').trim() || null;
  if (token.length < 16) return sendError(res, 400, 'Token 格式不正确', 'BAD_TOKEN');

  let profile = null;
  let account = null;
  try {
    account = await upstream('/api/User/GetAccountInfo', { token, query: userId ? { userId } : null });
  } catch (err) {
    return sendError(res, 502, err.message, err.code || 'UPSTREAM_UNREACHABLE');
  }
  if (account.ok && account.data && typeof account.data === 'object') {
    const id = account.data.UserID || account.data.userId || userId;
    if (id) {
      profile = await loadProfileSafe(token, id);
      userId = String(id);
    }
  } else if (userId) {
    profile = await loadProfileSafe(token, userId);
    if (!profile) return sendError(res, 401, 'Token 无效或已过期', 'BAD_TOKEN');
  } else {
    return sendError(res, 401, 'Token 无效，或需要同时填写你的玩家 ID', 'BAD_TOKEN', {
      upstreamStatus: account.status,
    });
  }

  const tokenData = {
    token,
    refreshToken: null,
    userId: userId || profile?.UserID || null,
    expiresIn: 7 * 24 * 3600,
  };
  const session = await establish(req, res, tokenData, profile);
  sendJson(res, 200, { ok: true, session: publicSession(session) });
}

async function handleAuthRefresh(req, res) {
  const sid = getSid(req);
  const session = sessions.get(sid);
  if (!session) return sendError(res, 401, '尚未登录', 'AUTH_REQUIRED');
  if (!session.refreshToken) return sendError(res, 400, '当前会话没有可用的 refresh_token，请重新登录', 'NO_REFRESH_TOKEN', {
    needLogin: true,
  });
  const response = await tokenRequest({
    client_type: 'qrcode',
    grant_type: 'refresh_token',
    refresh_token: session.refreshToken,
  });
  if (!response.ok) {
    sessions.destroy(sid);
    res.setHeader('Set-Cookie', clearCookie());
    return sendError(res, 401, '刷新令牌已失效，请重新登录', 'REFRESH_FAILED');
  }
  const tokenData = extractTokenPayload(response.data);
  if (!tokenData) return sendError(res, 502, '刷新响应格式异常', 'UPSTREAM_BAD_RESPONSE');
  const profile = await loadProfileSafe(tokenData.token, session.userId);
  const user = normalizeUser(profile, {
    userId: session.userId,
    name: session.user?.name,
    avatar: session.user?.avatar,
  });
  sessions.update(sid, {
    token: tokenData.token,
    refreshToken: tokenData.refreshToken || session.refreshToken,
    tokenIssuedAt: Date.now(),
    tokenExpiresAt: Date.now() + tokenData.expiresIn * 1000,
    expiresAt: Math.min(session.expiresAt, Date.now() + 7 * 24 * 3600 * 1000),
    user,
    userId: user.id,
  });
  sendJson(res, 200, { ok: true, session: publicSession(sessions.get(sid)) });
}

function buildQuery(endpoint, input) {
  const query = {};
  const raw = input && typeof input === 'object' ? input : {};
  for (const p of endpoint.params) {
    if (p.in !== 'query') continue;
    let value = raw[p.name];
    if (value === undefined || value === null || value === '') {
      // 只对必填参数使用默认值；可选筛选参数留空时不要自动带入默认值，
      // 否则 language=1 / status=0 之类会意外过滤掉数据。
      if (!p.required) continue;
      value = p.default;
    }
    if (value === undefined || value === null || value === '') continue;
    if (p.type === 'boolean') value = value === true || value === 'true' || value === 1 || value === '1';
    query[p.name] = value;
  }
  // 允许文档未列出的扩展参数，但只接受简单键值，且不覆盖 Authorization
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('_') || key === 'Authorization') continue;
    if (!(key in query) && !endpoint.params.some((p) => p.name === key && p.in === 'query')) {
      if (value !== '' && value != null) query[key] = value;
    }
  }
  return query;
}

const PROXY_CACHE_TTL = {
  'api-200752873': 5 * 60_000,
  'api-200762619': 30_000,
  'api-200751003': 30_000,
  'api-200751285': 30_000,
  'api-strict-rank': 30_000,
  'api-200762265': 15_000,
  'api-200762229': 30_000,
  'api-200762373': 60_000,
  'api-200751464': 5 * 60_000,
  'api-200762428': 60_000,
};
const PROXY_CACHE_DEFAULT_TTL = 20_000;
const PROXY_CACHE_AUTH_TTL = 15_000;
const PROXY_CACHE_MAX_BYTES = 2 * 1024 * 1024;

function proxyCacheTtl(endpoint) {
  const ttl = PROXY_CACHE_TTL[endpoint.id] || PROXY_CACHE_DEFAULT_TTL;
  // 需要登录的接口也缓存，但只保留很短时间，避免个人数据过期
  return endpoint.auth === true ? Math.min(ttl, PROXY_CACHE_AUTH_TTL) : ttl;
}

function queryCacheKey(query) {
  return Object.keys(query).sort().map((key) => `${key}=${String(query[key])}`).join('&');
}

async function handleProxy(req, res) {
  if (!checkOrigin(req)) return sendError(res, 403, '跨站请求被拒绝', 'BAD_ORIGIN');
  const body = await readBody(req, 2 * 1024 * 1024);
  const endpoint = endpointMap.get(String(body.id || ''));
  if (!endpoint) return sendError(res, 404, '未知接口', 'UNKNOWN_ENDPOINT');
  const sid = getSid(req);
  const session = sessions.get(sid);
  const token = session?.token || null;

  const inputQuery = body.query && typeof body.query === 'object' ? body.query : {};
  const inputBody = body.body !== undefined ? body.body : null;
  const query = buildQuery(endpoint, inputQuery);
  const method = String(endpoint.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && inputBody != null;
  // GET 请求都走短缓存（按用户维度隔离），写操作后整表清空
  const cacheable = method === 'GET' && !hasBody;

  let response;
  let cacheHit = false;
  try {
    if (cacheable) {
      const userKey = session?.user?.id ? `u${session.user.id}` : 'anon';
      const key = `${endpoint.id}|${userKey}|${queryCacheKey(query)}`;
      const result = await apiCache.wrap(key, proxyCacheTtl(endpoint), () => upstream(endpoint.path, {
        method,
        query,
        body: null,
        token,
        contentType: endpoint.body?.contentType || null,
      }), {
        bytesOf: (value) => Number(value?.bytes) || 0,
        shouldCache: (value) => value?.ok === true && value.status === 200 && (Number(value.bytes) || 0) <= PROXY_CACHE_MAX_BYTES,
      });
      response = result.value;
      cacheHit = result.hit;
    } else {
      response = await upstream(endpoint.path, {
        method,
        query,
        body: hasBody ? inputBody : null,
        token,
        contentType: endpoint.body?.contentType || null,
      });
    }
  } catch (err) {
    return sendError(res, 502, err.message, err.code || 'UPSTREAM_UNREACHABLE');
  }
  res.setHeader('X-Cache', cacheable ? (cacheHit ? 'HIT' : 'MISS') : 'BYPASS');

  if (response.status === 401) {
    return sendJson(res, 200, {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: session ? '登录已过期，请重新登录' : '该接口需要登录后使用',
      needLogin: true,
      elapsed: response.elapsed,
    });
  }

  // 写操作后清空公共读缓存，避免评论、收藏等修改后读到旧数据。
  if (method !== 'GET' && method !== 'HEAD' && response.ok) apiCache.clear();

  const payload = response.data;
  const isEmpty = payload == null || payload === '' || (typeof payload === 'string' && payload.trim() === '');
  sendJson(res, 200, {
    ok: response.ok,
    status: response.status,
    data: payload,
    empty: isEmpty,
    contentType: response.contentType,
    bytes: response.bytes,
    elapsed: cacheHit ? 0 : response.elapsed,
    cached: cacheHit,
    endpoint: { id: endpoint.id, name: endpoint.name, method: endpoint.method, path: endpoint.path },
  });
}

async function handleHealth(res, force = false) {
  const now = Date.now();
  if (!force && now - health.checkedAt < 60_000) {
    return sendJson(res, 200, {
      ok: true,
      server: 'up',
      upstream: config.upstream,
      upstreamOk: health.ok,
      upstreamLatency: health.latency,
      upstreamMessage: health.message,
      checkedAt: health.checkedAt,
      sessions: sessions.count(),
      version: config.version,
    });
  }
  const started = Date.now();
  let upstreamOk = false;
  let message = '';
  try {
    const r = await upstream('/api/AdSpace/GetAdSpaceListNew', { timeout: 8000 });
    upstreamOk = r.ok;
    message = r.ok ? '' : `HTTP ${r.status}`;
  } catch (err) {
    message = err.message;
  }
  health.checkedAt = Date.now();
  health.ok = upstreamOk;
  health.latency = Date.now() - started;
  health.message = message;
  sendJson(res, 200, {
    ok: true,
    server: 'up',
    upstream: config.upstream,
    upstreamOk,
    upstreamLatency: health.latency,
    upstreamMessage: message,
    checkedAt: health.checkedAt,
    sessions: sessions.count(),
    version: config.version,
  });
}

async function handleDownload(req, res, url) {
  const target = url.searchParams.get('url');
  const name = String(url.searchParams.get('name') || '').trim();
  if (!target || !isAllowedAssetUrl(target)) return sendError(res, 400, '不允许的资源地址', 'BAD_ASSET_URL');
  let response;
  try {
    response = await fetch(target, {
      redirect: 'follow',
      headers: { 'User-Agent': 'LingYunTools/1.0' },
      signal: AbortSignal.timeout(30000),
    });
  } catch (err) {
    return sendError(res, 502, `资源下载失败：${err.message}`, 'ASSET_FETCH_FAILED');
  }
  if (!response.ok) return sendError(res, 502, `资源下载失败：HTTP ${response.status}`, 'ASSET_FETCH_FAILED');
  const type = response.headers.get('content-type') || 'application/octet-stream';
  const length = response.headers.get('content-length');
  const rawName = name || decodeURIComponent(new URL(target).pathname.split('/').pop() || 'download');
  const safeName = rawName.replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 120) || 'download';
  const inline = url.searchParams.get('inline') === '1';
  securityHeaders(res);
  const headers = {
    'Content-Type': type,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    'Cache-Control': 'public, max-age=3600',
  };
  if (length) headers['Content-Length'] = length;
  res.writeHead(200, headers);
  const buf = Buffer.from(await response.arrayBuffer());
  res.end(buf);
}

const WORLD_CHANNEL_FILE = path.join(DATA, 'world-channel.json');
const WORLD_MUTES_FILE = path.join(DATA, 'world-mutes.json');
const BANNED_WORDS_FILE = path.join(DATA, 'banned-words.json');
const WORLD_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const WORLD_MAX_MESSAGES = 10000;
const WORLD_CLIENT_MESSAGES = 1000;
const AUTO_WARN_COOLDOWN_MS = 30 * 1000;
const autoWarnedAt = new Map();
const WORLD_SYSTEM_TYPES = new Set(['warning', 'notice', 'punishment']);
const MUTE_UNIT_MS = {
  seconds: 1000,
  minutes: 60 * 1000,
  hours: 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  weeks: 7 * 24 * 60 * 60 * 1000,
  months: 30 * 24 * 60 * 60 * 1000,
  quarters: 90 * 24 * 60 * 60 * 1000,
  years: 365 * 24 * 60 * 60 * 1000,
};
const ADMIN_USER_ID = '4124904';
const worldOnline = new Map();
const worldStreams = new Set();
const dmStreams = new Map();

function readWorldMessages() {
  try {
    const list = JSON.parse(fs.readFileSync(WORLD_CHANNEL_FILE, 'utf8'));
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - WORLD_RETENTION_MS;
    return list.filter((item) => Number(item.createdAt) >= cutoff).slice(-WORLD_MAX_MESSAGES);
  } catch {
    return [];
  }
}

function writeWorldMessages(messages) {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(WORLD_CHANNEL_FILE, JSON.stringify(messages, null, 2));
  } catch (err) {
    console.error('[世界频道] 写入失败:', err.message);
  }
}

function readWorldMutes() {
  try {
    const raw = JSON.parse(fs.readFileSync(WORLD_MUTES_FILE, 'utf8'));
    const now = Date.now();
    const result = {};
    for (const [userId, item] of Object.entries(raw || {})) {
      if (item && (Number(item.until) === 0 || Number(item.until) > now)) result[userId] = item;
    }
    return result;
  } catch {
    return {};
  }
}

function writeWorldMutes(mutes) {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(WORLD_MUTES_FILE, JSON.stringify(mutes, null, 2));
  } catch (err) {
    console.error('[世界频道] 禁言写入失败:', err.message);
  }
}

function readBannedWords() {
  try {
    const raw = JSON.parse(fs.readFileSync(BANNED_WORDS_FILE, 'utf8'));
    if (Array.isArray(raw)) return normalizeBannedWords(raw);
  } catch { /* 首次运行或文件损坏时使用默认词库 */ }
  return normalizeBannedWords(DEFAULT_BANNED_WORDS);
}

function writeBannedWords(words) {
  const list = normalizeBannedWords(words);
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(BANNED_WORDS_FILE, JSON.stringify(list, null, 2));
  return list;
}

function buildAutoRecallWarning(userId, name) {
  return {
    id: crypto.randomUUID(),
    system: true,
    systemType: 'warning',
    content: `用户 ${name || '玩家'}（UID ${userId || '—'}）的消息包含违规词，已自动撤回，请注意发言规范。`,
    createdAt: Date.now(),
  };
}

function applyAutoRecall(messages, target, session) {
  const now = Date.now();
  target.recalled = true;
  target.recalledAt = now;
  target.content = '';
  target.imageUrl = '';
  target.replyTo = null;
  target.moderation = { reason: 'banned_word', auto: true };
  const userId = String(session?.user?.id || session?.userId || target.userId || '');
  const lastWarned = autoWarnedAt.get(userId) || 0;
  let warning = null;
  if (now - lastWarned >= AUTO_WARN_COOLDOWN_MS) {
    warning = buildAutoRecallWarning(userId, target.name);
    messages.push(warning);
    autoWarnedAt.set(userId, now);
  }
  return warning;
}

function isAdminSession(session) {
  return String(session?.user?.id || session?.userId || '') === ADMIN_USER_ID;
}

function sessionSocialUser(session) {
  const id = String(session?.user?.id || session?.userId || '').trim();
  if (!id || !/^\d{3,}$/.test(id)) return null;
  return {
    id,
    name: String(session?.user?.name || '玩家'),
    avatar: String(session?.user?.avatar || ''),
  };
}

function requireSocialUser(req, res) {
  const session = sessions.get(getSid(req));
  const user = sessionSocialUser(session);
  if (!session?.token || !user) {
    sendError(res, 401, '请先登录后再使用私信功能', 'AUTH_REQUIRED', { needLogin: true });
    return null;
  }
  return { session, user };
}

function worldMuteFor(userId) {
  const item = readWorldMutes()[String(userId)];
  return item || null;
}

function touchWorldOnline(session) {
  const user = session?.user;
  if (!user?.id) return;
  worldOnline.set(String(user.id), {
    userId: String(user.id),
    name: user.name || '玩家',
    avatar: user.avatar || '',
    lastSeen: Date.now(),
  });
}

function getWorldOnline() {
  const cutoff = Date.now() - 90 * 1000;
  for (const [id, item] of worldOnline) {
    if (Number(item.lastSeen) < cutoff) worldOnline.delete(id);
  }
  return [...worldOnline.values()].sort((a, b) => Number(b.lastSeen) - Number(a.lastSeen));
}

function broadcastWorld(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of [...worldStreams]) {
    try {
      client.res.write(data);
    } catch {
      worldStreams.delete(client);
    }
  }
}

function broadcastWorldOnline() {
  broadcastWorld({ type: 'online', online: getWorldOnline() });
}

function sendDmEvent(userId, payload) {
  const id = String(userId || '');
  const clients = dmStreams.get(id);
  if (!clients?.size) return;
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of [...clients]) {
    try {
      res.write(data);
    } catch {
      clients.delete(res);
    }
  }
  if (!clients.size) dmStreams.delete(id);
}

async function serveUpload(req, res, pathname) {
  const name = path.basename(pathname);
  if (!name || !/^[a-f0-9-]+\.(png|jpe?g|webp|gif)$/i.test(name)) return sendText(res, 404, 'Not Found');
  const file = path.join(DATA, 'uploads', name);
  let stat;
  try { stat = fs.statSync(file); } catch { return sendText(res, 404, 'Not Found'); }
  if (!stat.isFile()) return sendText(res, 404, 'Not Found');
  const ext = path.extname(name).toLowerCase();
  const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'public, max-age=31536000, immutable' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function serveStatic(req, res, url) {
  let pathname = url.pathname;
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const file = safeJoin(PUBLIC, pathname);
  if (!file) return sendText(res, 403, 'Forbidden');
  let stat;
  try { stat = fs.statSync(file); } catch { stat = null; }
  if (!stat || !stat.isFile()) {
    // SPA 回退
    const index = path.join(PUBLIC, 'index.html');
    if (fs.existsSync(index)) {
      const html = fs.readFileSync(index);
      securityHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-cache',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
      });
      return res.end(html);
    }
    return sendText(res, 404, 'Not Found');
  }
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const compressible = ['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.map'].includes(ext);
  const encoding = compressible ? negotiateEncoding(req) : '';
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}${encoding ? `-${encoding}` : ''}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag });
    return res.end();
  }
  securityHeaders(res);
  const cacheControl = (() => {
    if (ext === '.apk') return 'no-store, no-cache, must-revalidate';
    if (['.html', '.css', '.js', '.mjs'].includes(ext)) {
      const version = url.searchParams.get('v');
      return version && version === config.version ? 'public, max-age=31536000, immutable' : 'no-cache';
    }
    if (pathname.startsWith('/vendor/') || pathname.startsWith('/dancecube/assets/')) {
      return 'public, max-age=604800, immutable';
    }
    if (pathname.startsWith('/img/')) return 'public, max-age=86400';
    return 'public, max-age=3600';
  })();
  const headers = {
    'Content-Type': type,
    'Content-Length': stat.size,
    ETag: etag,
    'Cache-Control': cacheControl,
  };
  if (ext === '.html') {
    headers['Content-Security-Policy'] = "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'";
  }
  if (compressible) {
    const raw = fs.readFileSync(file);
    const compressed = compressBuffer(raw, encoding);
    const body = compressed || raw;
    headers['Content-Length'] = body.length;
    headers.Vary = 'Accept-Encoding';
    if (compressed) headers['Content-Encoding'] = encoding;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    return res.end(body);
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    if (pathname === '/api/tools/limits' || pathname.startsWith('/api/tools/')) {
      return await toolbox.handle(req, res, url);
    }
    if (pathname === '/api/health') return await handleHealth(res, url.searchParams.get('force') === '1');
    if (pathname === '/api/app-version' && method === 'GET') {
      let info = { version: '1.0.0', minVersion: '1.0.0', downloadUrl: '/download/lingyuntools.apk', notes: '' };
      try {
        info = { ...info, ...JSON.parse(fs.readFileSync(path.join(DATA, 'app-version.json'), 'utf8')) };
      } catch { /* use defaults */ }
      return sendJson(res, 200, { ok: true, ...info });
    }
    if (pathname === '/api/config') {
      return sendJson(res, 200, {
        ok: true,
        appName: config.appName,
        version: config.version,
        upstream: config.upstream,
      });
    }
    if (pathname === '/api/social/relation' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const targetId = String(url.searchParams.get('userId') || '').trim();
      if (!/^\d{3,}$/.test(targetId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      const relation = social.relation(auth.user.id, targetId);
      return sendJson(res, 200, {
        ok: true,
        relation,
        user: social.getUser(targetId) || { id: targetId, name: '', avatar: '' },
        me: auth.user,
      });
    }
    if (pathname === '/api/social/relations' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const ids = String(url.searchParams.get('userIds') || '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => /^\d{3,}$/.test(id))
        .slice(0, 50);
      const relations = {};
      for (const id of ids) relations[id] = social.relation(auth.user.id, id);
      return sendJson(res, 200, { ok: true, relations });
    }
    if (pathname === '/api/social/follow' && method === 'POST') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const body = await readBody(req, 64 * 1024);
      const targetId = String(body?.userId || '').trim();
      if (!/^\d{3,}$/.test(targetId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      const relation = social.follow(
        auth.user.id,
        targetId,
        { name: body?.name, avatar: body?.avatar },
        auth.user,
      );
      sendDmEvent(auth.user.id, { type: 'relation', peerId: targetId, relation, unread: social.unread(auth.user.id) });
      sendDmEvent(targetId, {
        type: 'relation',
        peerId: auth.user.id,
        relation: social.relation(targetId, auth.user.id),
        unread: social.unread(targetId),
      });
      return sendJson(res, 200, {
        ok: true,
        relation,
        user: social.getUser(targetId) || { id: targetId, name: '', avatar: '' },
      });
    }
    if (pathname === '/api/social/unfollow' && method === 'POST') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const body = await readBody(req, 64 * 1024);
      const targetId = String(body?.userId || '').trim();
      if (!/^\d{3,}$/.test(targetId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      const relation = social.unfollow(auth.user.id, targetId);
      sendDmEvent(auth.user.id, { type: 'relation', peerId: targetId, relation, unread: social.unread(auth.user.id) });
      sendDmEvent(targetId, {
        type: 'relation',
        peerId: auth.user.id,
        relation: social.relation(targetId, auth.user.id),
        unread: social.unread(targetId),
      });
      return sendJson(res, 200, {
        ok: true,
        relation,
        user: social.getUser(targetId) || { id: targetId, name: '', avatar: '' },
      });
    }
    if (pathname === '/api/dm/unread' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      return sendJson(res, 200, { ok: true, ...social.unread(auth.user.id) });
    }
    if (pathname === '/api/dm/stream' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      securityHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const userId = auth.user.id;
      if (!dmStreams.has(userId)) dmStreams.set(userId, new Set());
      const clients = dmStreams.get(userId);
      clients.add(res);
      res.write(`data: ${JSON.stringify({ type: 'init', unread: social.unread(userId) })}\n\n`);
      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(heartbeat);
          clients.delete(res);
          if (!clients.size) dmStreams.delete(userId);
        }
      }, 20000);
      res.on('close', () => {
        clearInterval(heartbeat);
        clients.delete(res);
        if (!clients.size) dmStreams.delete(userId);
      });
      return;
    }
    if (pathname === '/api/dm/threads' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      return sendJson(res, 200, {
        ok: true,
        threads: social.threads(auth.user.id),
        unread: social.unread(auth.user.id),
        me: auth.user,
      });
    }
    if (pathname === '/api/dm/messages' && method === 'GET') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const peerId = String(url.searchParams.get('peerId') || '').trim();
      if (!/^\d{3,}$/.test(peerId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      if (peerId === auth.user.id) return sendError(res, 400, '不能给自己发私信', 'SELF_MESSAGE');
      const unread = social.markRead(auth.user.id, peerId);
      return sendJson(res, 200, {
        ok: true,
        messages: social.messagesBetween(auth.user.id, peerId),
        peer: social.getUser(peerId) || { id: peerId, name: '', avatar: '' },
        relation: social.relation(auth.user.id, peerId),
        permission: social.permission(auth.user.id, peerId),
        unread,
        me: auth.user,
      });
    }
    if (pathname === '/api/dm/messages' && method === 'POST') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const body = await readBody(req, 64 * 1024);
      const peerId = String(body?.peerId || '').trim();
      if (!/^\d{3,}$/.test(peerId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      const result = social.send(
        auth.user.id,
        peerId,
        body?.content,
        { name: body?.peerName, avatar: body?.peerAvatar },
        auth.user,
      );
      const relation = social.relation(auth.user.id, peerId);
      sendDmEvent(auth.user.id, {
        type: 'message',
        message: result.message,
        peerId,
        peer: social.getUser(peerId) || result.peer,
        relation,
        permission: result.permission,
        unread: result.unread,
      });
      sendDmEvent(peerId, {
        type: 'message',
        message: result.message,
        peerId: auth.user.id,
        peer: social.getUser(auth.user.id) || auth.user,
        relation: social.relation(peerId, auth.user.id),
        permission: social.permission(peerId, auth.user.id),
        unread: social.unread(peerId),
      });
      return sendJson(res, 200, {
        ok: true,
        message: result.message,
        permission: result.permission,
        unread: result.unread,
        peer: result.peer,
        relation,
      });
    }
    if (pathname === '/api/dm/read' && method === 'POST') {
      const auth = requireSocialUser(req, res);
      if (!auth) return;
      const body = await readBody(req, 64 * 1024);
      const peerId = String(body?.peerId || '').trim();
      if (!/^\d{3,}$/.test(peerId)) return sendError(res, 400, '玩家 ID 不正确', 'BAD_USER');
      const unread = social.markRead(auth.user.id, peerId);
      sendDmEvent(auth.user.id, { type: 'read', peerId, unread });
      return sendJson(res, 200, { ok: true, unread });
    }
    if (pathname === '/api/world/stream' && method === 'GET') {
      const session = sessions.get(getSid(req));
      touchWorldOnline(session);
      securityHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const client = { res, userId: String(session?.user?.id || session?.userId || '') };
      worldStreams.add(client);
      res.write(`data: ${JSON.stringify({ type: 'init', messages: readWorldMessages().slice(-WORLD_CLIENT_MESSAGES), online: getWorldOnline() })}\n\n`);
      broadcastWorldOnline();
      const heartbeat = setInterval(() => {
        touchWorldOnline(session);
        try {
          res.write(': ping\n\n');
          broadcastWorldOnline();
        } catch {
          clearInterval(heartbeat);
          worldStreams.delete(client);
        }
      }, 5000);
      res.on('close', () => {
        clearInterval(heartbeat);
        worldStreams.delete(client);
        if (client.userId && ![...worldStreams].some((item) => item.userId === client.userId)) {
          worldOnline.delete(client.userId);
        }
        broadcastWorldOnline();
      });
      return;
    }
    if (pathname === '/api/world/messages' && method === 'GET') {
      const session = sessions.get(getSid(req));
      touchWorldOnline(session);
      const messages = readWorldMessages().slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorldOnline();
      return sendJson(res, 200, { ok: true, messages, retentionDays: 30, online: getWorldOnline() });
    }
    if (pathname === '/api/world/messages' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!session?.token) return sendError(res, 401, '请先登录后再发言', 'AUTH_REQUIRED');
      const muted = worldMuteFor(session.user?.id || session.userId);
      if (muted) {
        const untilText = Number(muted.until) === 0 ? '永久' : new Date(Number(muted.until)).toLocaleString('zh-CN');
        return sendError(res, 403, `你已被禁言（${untilText}）`, 'WORLD_MUTED');
      }
      const body = await readBody(req, 1024 * 1024);
      const content = String(body?.content || '').trim().slice(0, 500);
      const imageUrl = String(body?.imageUrl || '').trim();
      if (!content && !imageUrl) return sendError(res, 400, '请输入内容或选择图片', 'EMPTY_MESSAGE');
      if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return sendError(res, 400, '图片地址不合法', 'BAD_IMAGE');
      const messages = readWorldMessages();
      const user = session.user || {};
      let replyTo = null;
      if (body?.replyToId) {
        const source = messages.find((item) => String(item.id) === String(body.replyToId));
        if (source && !source.recalled) {
          replyTo = {
            id: source.id,
            name: source.name || '玩家',
            content: source.content || '',
            imageUrl: source.imageUrl || '',
          };
        }
      }
      messages.push({
        id: crypto.randomUUID(),
        userId: user.id || session.userId || null,
        name: user.name || '玩家',
        avatar: user.avatar || '',
        content,
        imageUrl,
        replyTo,
        createdAt: Date.now(),
      });
      const message = messages[messages.length - 1];
      const violation = content ? findViolation(content, readBannedWords()) : '';
      if (violation && !isAdminSession(session)) {
        const warning = applyAutoRecall(messages, message, session);
        writeWorldMessages(messages.slice(-WORLD_MAX_MESSAGES));
        touchWorldOnline(session);
        const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
        broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
        return sendJson(res, 200, {
          ok: true,
          recalled: true,
          message,
          warning,
          messages: visibleMessages,
          retentionDays: 30,
          online: getWorldOnline(),
        });
      }
      writeWorldMessages(messages.slice(-WORLD_MAX_MESSAGES));
      touchWorldOnline(session);
      const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
      return sendJson(res, 200, { ok: true, messages: visibleMessages, retentionDays: 30, online: getWorldOnline() });
    }
    if (pathname === '/api/world/messages/recall' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!session?.token) return sendError(res, 401, '请先登录', 'AUTH_REQUIRED');
      const body = await readBody(req, 64 * 1024);
      const messages = readWorldMessages();
      const message = messages.find((item) => String(item.id) === String(body?.id));
      if (!message) return sendError(res, 404, '消息不存在', 'MESSAGE_NOT_FOUND');
      if (String(message.userId) !== String(session.user?.id || session.userId)) return sendError(res, 403, '只能撤回自己的消息', 'FORBIDDEN');
      if (Date.now() - Number(message.createdAt) > 60 * 1000) return sendError(res, 403, '超过 1 分钟，无法撤回', 'RECALL_EXPIRED');
      message.recalled = true;
      message.content = '';
      message.imageUrl = '';
      message.recalledAt = Date.now();
      const remaining = messages.filter((item) => String(item.id) !== String(message.id));
      writeWorldMessages(remaining);
      const visibleMessages = remaining.slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
      return sendJson(res, 200, { ok: true, messages: visibleMessages });
    }
    if (pathname === '/api/world/messages/edit' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!session?.token) return sendError(res, 401, '请先登录', 'AUTH_REQUIRED');
      const body = await readBody(req, 64 * 1024);
      const content = String(body?.content || '').trim().slice(0, 500);
      if (!content) return sendError(res, 400, '消息不能为空', 'EMPTY_MESSAGE');
      const messages = readWorldMessages();
      const message = messages.find((item) => String(item.id) === String(body?.id));
      if (!message) return sendError(res, 404, '消息不存在', 'MESSAGE_NOT_FOUND');
      if (String(message.userId) !== String(session.user?.id || session.userId)) return sendError(res, 403, '只能编辑自己的消息', 'FORBIDDEN');
      if (message.recalled) return sendError(res, 403, '消息已撤回，无法编辑', 'FORBIDDEN');
      if (Date.now() - Number(message.createdAt) > 60 * 1000) return sendError(res, 403, '超过 1 分钟，无法编辑', 'EDIT_EXPIRED');
      const violation = findViolation(content, readBannedWords());
      message.content = content;
      message.editedAt = Date.now();
      if (violation && !isAdminSession(session)) {
        const warning = applyAutoRecall(messages, message, session);
        writeWorldMessages(messages);
        const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
        broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
        return sendJson(res, 200, { ok: true, recalled: true, message, warning, messages: visibleMessages });
      }
      writeWorldMessages(messages);
      const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
      return sendJson(res, 200, { ok: true, messages: visibleMessages });
    }
    if (pathname === '/api/admin/status' && method === 'GET') {
      const session = sessions.get(getSid(req));
      return sendJson(res, 200, { ok: true, isAdmin: isAdminSession(session) });
    }
    if (pathname === '/api/admin/world/banned-words' && method === 'GET') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      return sendJson(res, 200, { ok: true, words: readBannedWords() });
    }
    if (pathname === '/api/admin/world/banned-words' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      const body = await readBody(req, 128 * 1024);
      if (!Array.isArray(body?.words)) return sendError(res, 400, '违规词列表格式不正确', 'BAD_WORDS');
      const words = writeBannedWords(body.words);
      return sendJson(res, 200, { ok: true, words });
    }
    if (pathname === '/api/admin/world/system' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      const body = await readBody(req, 64 * 1024);
      const type = String(body?.type || '').trim();
      const content = String(body?.content || '').trim().slice(0, 500);
      if (!WORLD_SYSTEM_TYPES.has(type)) return sendError(res, 400, '系统消息类型不正确', 'BAD_SYSTEM_TYPE');
      if (!content) return sendError(res, 400, '系统消息内容不能为空', 'EMPTY_MESSAGE');
      const messages = readWorldMessages();
      const message = {
        id: crypto.randomUUID(),
        system: true,
        systemType: type,
        content,
        createdAt: Date.now(),
      };
      messages.push(message);
      writeWorldMessages(messages.slice(-WORLD_MAX_MESSAGES));
      const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
      return sendJson(res, 200, { ok: true, message, messages: visibleMessages });
    }
    if (pathname === '/api/admin/world/mutes' && method === 'GET') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      return sendJson(res, 200, { ok: true, mutes: readWorldMutes() });
    }
    if (pathname === '/api/admin/world/messages/delete' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      const body = await readBody(req, 64 * 1024);
      const id = String(body?.id || '');
      const messages = readWorldMessages().filter((item) => String(item.id) !== id);
      writeWorldMessages(messages.slice(-WORLD_MAX_MESSAGES));
      const visibleMessages = messages.slice(-WORLD_CLIENT_MESSAGES);
      broadcastWorld({ type: 'messages', messages: visibleMessages, online: getWorldOnline() });
      return sendJson(res, 200, { ok: true, messages: visibleMessages });
    }
    if (pathname === '/api/admin/world/mute' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!isAdminSession(session)) return sendError(res, 403, '没有管理权限', 'FORBIDDEN');
      const body = await readBody(req, 64 * 1024);
      const userId = String(body?.userId || '').trim();
      if (!/^\d{3,}$/.test(userId)) return sendError(res, 400, '请输入正确的玩家 ID', 'BAD_USER');
      const mutes = readWorldMutes();
      const unit = String(body?.unit || '').trim();
      const amount = Number(body?.amount);
      const minutes = Math.floor(Number(body?.minutes));
      let until = 0;
      let storedUnit = '';
      let storedAmount = null;

      if (unit) {
        if (unit === 'unmute' || unit === 'none') {
          delete mutes[userId];
          writeWorldMutes(mutes);
          return sendJson(res, 200, { ok: true, mutes });
        }
        if (unit === 'permanent') {
          until = 0;
          storedUnit = 'permanent';
        } else if (MUTE_UNIT_MS[unit]) {
          if (!Number.isFinite(amount) || amount <= 0) {
            return sendError(res, 400, '禁言时长必须大于 0', 'BAD_DURATION');
          }
          until = Date.now() + Math.round(amount * MUTE_UNIT_MS[unit]);
          if (!Number.isFinite(until)) return sendError(res, 400, '禁言时间无效', 'BAD_DURATION');
          storedUnit = unit;
          storedAmount = amount;
        } else {
          return sendError(res, 400, '禁言时长单位不正确', 'BAD_DURATION');
        }
      } else {
        if (!Number.isFinite(minutes)) return sendError(res, 400, '禁言时间无效', 'BAD_DURATION');
        if (minutes === 0) {
          delete mutes[userId];
          writeWorldMutes(mutes);
          return sendJson(res, 200, { ok: true, mutes });
        }
        until = minutes < 0 ? 0 : Date.now() + minutes * 60 * 1000;
        storedUnit = minutes < 0 ? 'permanent' : 'minutes';
        storedAmount = minutes < 0 ? null : minutes;
      }

      mutes[userId] = {
        until,
        name: String(body?.name || ''),
        mutedAt: Date.now(),
        unit: storedUnit,
        amount: storedAmount,
      };
      writeWorldMutes(mutes);
      return sendJson(res, 200, { ok: true, mutes });
    }
    if (pathname === '/api/community/upload' && method === 'POST') {
      const session = sessions.get(getSid(req));
      if (!session?.token) return sendError(res, 401, '请先登录后再上传图片', 'AUTH_REQUIRED');
      const body = await readBody(req, 12 * 1024 * 1024);
      const raw = String(body?.data || '');
      const match = raw.match(/^data:image\/(png|jpeg|webp|gif);base64,([\s\S]+)$/i);
      if (!match) return sendError(res, 400, '只支持 PNG / JPG / WebP / GIF 图片', 'BAD_IMAGE');
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (!buffer.length || buffer.length > 8 * 1024 * 1024) return sendError(res, 413, '图片不能超过 8MB', 'IMAGE_TOO_LARGE');
      const authHeaders = { Authorization: `Bearer ${session.token}` };
      const credResult = await upstream('/api/Common/GetOSSCredentials', { query: { type: 1 }, token: session.token });
      if (!credResult.ok) return sendError(res, 502, '无法获取图片上传凭证', 'OSS_CREDENTIALS_FAILED');
      const cred = credResult.data || {};
      const bucket = String(cred.BucketName || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      const prefix = String(cred.Prefix || 'topic/');
      if (!bucket || !cred.Credentials?.AccessKeyId || !cred.Credentials?.AccessKeySecret) {
        return sendError(res, 502, '图片上传凭证格式异常', 'OSS_CREDENTIALS_BAD');
      }
      const key = `${prefix}${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const policy = Buffer.from(JSON.stringify({
        expiration: cred.Credentials.Expiration,
        conditions: [['content-length-range', 0, 10 * 1024 * 1024], ['starts-with', '$key', prefix]],
      })).toString('base64');
      const signature = crypto.createHmac('sha1', cred.Credentials.AccessKeySecret).update(policy).digest('base64');
      const form = new FormData();
      form.append('key', key);
      form.append('policy', policy);
      form.append('OSSAccessKeyId', cred.Credentials.AccessKeyId);
      form.append('success_action_status', '200');
      form.append('signature', signature);
      form.append('x-oss-security-token', cred.Credentials.SecurityToken);
      form.append('file', new Blob([buffer], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }), `topic.${ext}`);
      const uploadRes = await fetch(`https://${bucket}.oss-cn-shanghai.aliyuncs.com/`, { method: 'POST', body: form });
      if (!uploadRes.ok) return sendError(res, 502, '图片上传到官方存储失败', 'OSS_UPLOAD_FAILED');
      const fileUrl = `https://${bucket}.oss-cn-shanghai.aliyuncs.com/${key}`;
      const addResult = await upstream('/api/User/AddUserFile', {
        method: 'POST',
        query: { fileType: 0 },
        token: session.token,
        body: { Url: fileUrl, FileSize: buffer.length, Thumbnail: fileUrl },
      });
      const addData = addResult.data;
      const userFileID = addData?.UserFileID || addData?.ID || addData?.Id;
      if (!addResult.ok || !userFileID) {
        return sendError(res, 502, addData?.Message || '官方图片记录创建失败', 'USER_FILE_FAILED');
      }
      return sendJson(res, 200, { ok: true, url: fileUrl, userFileID });
    }
    if (pathname === '/api/covers' && method === 'GET') {
      return sendJson(res, 200, { ok: true, ...coverLibrary.snapshot() });
    }
    if (pathname === '/api/covers' && method === 'POST') {
      const body = await readBody(req, 2 * 1024 * 1024);
      const added = coverLibrary.merge(body?.covers);
      return sendJson(res, 200, { ok: true, added, total: Object.keys(coverLibrary.snapshot().covers).length });
    }
    if (pathname === '/api/covers/refresh' && method === 'POST') {
      coverLibrary.refresh().catch((err) => console.error('[封面库] 手动刷新失败:', err.message));
      return sendJson(res, 202, { ok: true, started: true });
    }
    if (pathname === '/api/session') {
      const session = sessions.get(getSid(req));
      if (session?.user?.id) {
        touchWorldOnline(session);
        broadcastWorldOnline();
      }
      return sendJson(res, 200, { ok: true, ...publicSession(session) });
    }
    if (pathname === '/api/presence' && method === 'POST') {
      const session = sessions.get(getSid(req));
      touchWorldOnline(session);
      broadcastWorldOnline();
      return sendJson(res, 200, { ok: true, online: getWorldOnline() });
    }
    if (pathname === '/api/auth/qr' && method === 'GET') return await handleAuthQR(req, res, url);
    if (pathname === '/api/auth/qr/status' && method === 'GET') return await handleAuthQRStatus(req, res, url);
    if (pathname === '/api/auth/captcha' && method === 'GET') return await handleAuthCaptcha(req, res, url);
    if (pathname === '/api/auth/sms' && method === 'POST') return await handleAuthSms(req, res);
    if (pathname === '/api/auth/phone' && method === 'POST') return await handleAuthPhone(req, res);
    if (pathname === '/api/auth/token' && method === 'POST') return await handleAuthToken(req, res);
    if (pathname === '/api/auth/refresh' && method === 'POST') return await handleAuthRefresh(req, res);
    if (pathname === '/api/auth/logout' && method === 'POST') {
      sessions.destroy(getSid(req));
      res.setHeader('Set-Cookie', clearCookie());
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/proxy' && method === 'POST') return await handleProxy(req, res);
    if (pathname === '/api/download' && method === 'GET') return await handleDownload(req, res, url);

    if (pathname.startsWith('/uploads/') && (method === 'GET' || method === 'HEAD')) {
      return serveUpload(req, res, pathname);
    }
    if (pathname.startsWith('/api/')) return sendError(res, 404, '接口不存在', 'NOT_FOUND');
    if (method !== 'GET' && method !== 'HEAD') return sendError(res, 405, 'Method Not Allowed', 'METHOD_NOT_ALLOWED');
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] ${method} ${pathname} ->`, err);
    if (!res.headersSent) {
      sendError(res, err.status || 500, err.message || '服务器内部错误', err.code || 'INTERNAL_ERROR');
    } else {
      res.end();
    }
  }
});

server.requestTimeout = 60_000;
server.headersTimeout = 65_000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[启动失败] 端口 ${PORT} 已被其他程序占用。`);
    console.error('  请关闭占用该端口的程序，或在 .env 中修改 PORT 后重试。');
    console.error('  提示：Windows 可用 netstat -ano | findstr :' + PORT + ' 查看占用进程。\n');
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  ╭──────────────────────────────────────────────╮');
  console.log('  │  灵韵舞立方工具箱 · LingYun DanceCube Tools   │');
  console.log('  ╰──────────────────────────────────────────────╯');
  console.log(`  ➜ 本地地址:   http://127.0.0.1:${PORT}`);
  console.log(`  ➜ 官方数据服务: ${config.upstream}`);
  console.log(`  ➜ 数据目录:   ${DATA}`);
  console.log(`  ➜ 官方封面库: ${Object.keys(coverLibrary.snapshot().covers).length} 首`);
  console.log('');
  coverLibrary.startScheduler();
});

process.on('SIGINT', () => {
  console.log('\n正在关闭服务...');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
});




