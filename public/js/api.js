/* 与 Node 服务端通信的薄客户端层 */

const JSON_HEADERS = { 'Content-Type': 'application/json' };

let configCache = null;
let specCache = null;
let sessionCache = null;

/* ---------------- 读接口缓存 ----------------
 * 同一接口在 TTL 内重复请求直接复用结果；并发相同请求会合并成一次。
 * 登录态变化或写操作后自动失效，避免读到别人的 / 过期的数据。
 */
const PROXY_TTL = {
  'api-200752873': 5 * 60_000, // 官方曲库
  'api-200751464': 5 * 60_000, // 昵称头像
  'api-200762373': 60_000,     // 谱面详情
  'api-200762229': 60_000,     // 评分统计
  'api-200762619': 30_000,     // 自制谱列表
  'api-200751003': 30_000,     // 全国歌曲榜
  'api-200751285': 30_000,     // 单曲排行
  'api-200762265': 20_000,     // 评论
};
const PROXY_TTL_DEFAULT = 15_000;
const PROXY_CACHE_MAX = 160;
const proxyCache = new Map();
let sessionEpoch = 0;

function proxyTtl(id) {
  return PROXY_TTL[id] || PROXY_TTL_DEFAULT;
}

function stableQuery(query) {
  if (!query || typeof query !== 'object') return '';
  return Object.keys(query).sort()
    .map((key) => `${key}=${query[key] === null || query[key] === undefined ? '' : String(query[key])}`)
    .join('&');
}

function dropProxyCache() {
  proxyCache.clear();
}

function resetSessionEpoch() {
  sessionEpoch += 1;
  dropProxyCache();
}

class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
    this.code = payload?.code;
    this.needLogin = payload?.needLogin;
  }
}

async function request(path, { method = 'GET', body, timeout = 30000, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), timeout);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body !== undefined ? JSON_HEADERS : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') throw new ApiError('请求超时，请稍后重试', 0, { code: 'TIMEOUT' });
    throw new ApiError('网络连接失败，请确认服务是否运行', 0, { code: 'NETWORK' });
  }
  clearTimeout(timer);
  const type = response.headers.get('content-type') || '';
  let payload;
  if (type.includes('application/json')) {
    try { payload = await response.json(); } catch { payload = null; }
  } else {
    const text = await response.text();
    payload = { ok: response.ok, data: text };
  }
  if (!response.ok) {
    const message = payload?.error || payload?.message || `请求失败（HTTP ${response.status}）`;
    throw new ApiError(message, response.status, payload);
  }
  return payload;
}

export const api = {
  get config() { return configCache; },
  get spec() { return specCache; },
  get session() { return sessionCache; },

  async bootstrap() {
    const [config, session] = await Promise.all([
      request('/api/config'),
      request('/api/session'),
    ]);
    configCache = config;
    specCache = null;
    sessionCache = session;
    return { config, session };
  },

  async refreshBootstrap() {
    configCache = await request('/api/config');
    return { config: configCache };
  },

  async getSession() {
    sessionCache = await request('/api/session');
    return sessionCache;
  },

  setSession(session) {
    sessionCache = session;
    resetSessionEpoch();
    return session;
  },

  async health(force = false) {
    return request(`/api/health${force ? '?force=1' : ''}`);
  },

  async covers() {
    return request('/api/covers', { timeout: 15000 });
  },

  async saveCovers(covers) {
    return request('/api/covers', { method: 'POST', body: { covers }, timeout: 15000 });
  },

  async worldMessages() {
    return request('/api/world/messages', { timeout: 15000 });
  },

  async socialRelation(userId) {
    return request(`/api/social/relation?userId=${encodeURIComponent(userId)}`, { timeout: 15000 });
  },

  async socialRelations(userIds = []) {
    const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map((id) => String(id || '').trim()).filter(Boolean))];
    if (!ids.length) return { ok: true, relations: {} };
    return request(`/api/social/relations?userIds=${encodeURIComponent(ids.join(','))}`, { timeout: 15000 });
  },

  async follow(userId, meta = {}) {
    return request('/api/social/follow', {
      method: 'POST',
      body: { userId, name: meta.name || '', avatar: meta.avatar || '' },
      timeout: 15000,
    });
  },

  async unfollow(userId) {
    return request('/api/social/unfollow', { method: 'POST', body: { userId }, timeout: 15000 });
  },

  async dmUnread() {
    return request('/api/dm/unread', { timeout: 15000 });
  },

  async dmThreads() {
    return request('/api/dm/threads', { timeout: 15000 });
  },

  async dmMessages(peerId) {
    return request(`/api/dm/messages?peerId=${encodeURIComponent(peerId)}`, { timeout: 20000 });
  },

  async dmSend(peerId, content, meta = {}) {
    return request('/api/dm/messages', {
      method: 'POST',
      body: {
        peerId,
        content,
        peerName: meta.name || '',
        peerAvatar: meta.avatar || '',
      },
      timeout: 20000,
    });
  },

  async dmRead(peerId) {
    return request('/api/dm/read', { method: 'POST', body: { peerId }, timeout: 15000 });
  },

  async recallWorldMessage(id) {
    return request('/api/world/messages/recall', { method: 'POST', body: { id } });
  },

  async editWorldMessage(id, content) {
    return request('/api/world/messages/edit', { method: 'POST', body: { id, content } });
  },

  async adminStatus() {
    return request('/api/admin/status');
  },

  async adminMutes() {
    return request('/api/admin/world/mutes');
  },

  async adminBannedWords() {
    return request('/api/admin/world/banned-words');
  },

  async saveBannedWords(words) {
    return request('/api/admin/world/banned-words', { method: 'POST', body: { words }, timeout: 15000 });
  },

  async deleteWorldMessage(id) {
    return request('/api/admin/world/messages/delete', { method: 'POST', body: { id } });
  },

  async sendWorldSystemMessage(type, content) {
    return request('/api/admin/world/system', { method: 'POST', body: { type, content }, timeout: 15000 });
  },

  async muteWorldUser(userId, duration, name = '') {
    const body = { userId, name };
    if (typeof duration === 'number') {
      body.minutes = duration;
    } else if (duration && typeof duration === 'object') {
      body.unit = duration.unit;
      body.amount = duration.amount;
    }
    return request('/api/admin/world/mute', { method: 'POST', body, timeout: 15000 });
  },

  async qr() {
    return request('/api/auth/qr');
  },

  async qrStatus(id) {
    return request(`/api/auth/qr/status?id=${encodeURIComponent(id)}`);
  },

  async captcha(phone) {
    return request(`/api/auth/captcha?phone=${encodeURIComponent(phone)}`);
  },

  async sms(phone, graphCode) {
    return request('/api/auth/sms', { method: 'POST', body: { phone, graphCode } });
  },

  async phoneLogin(phone, code) {
    const payload = await request('/api/auth/phone', { method: 'POST', body: { phone, code } });
    sessionCache = payload.session;
    resetSessionEpoch();
    return payload;
  },

  async tokenLogin(token, userId) {
    const payload = await request('/api/auth/token', { method: 'POST', body: { token, userId } });
    sessionCache = payload.session;
    resetSessionEpoch();
    return payload;
  },

  async logout() {
    await request('/api/auth/logout', { method: 'POST', body: {} });
    sessionCache = { authenticated: false };
    resetSessionEpoch();
  },

  async refreshToken() {
    const payload = await request('/api/auth/refresh', { method: 'POST', body: {} });
    sessionCache = payload.session;
    resetSessionEpoch();
    return payload;
  },

  async proxy(id, query = {}, body = null, signal) {
    const isRead = body === null || body === undefined;
    if (!isRead || signal) {
      return request('/api/proxy', {
        method: 'POST',
        body: { id, query, body },
        timeout: 45000,
        signal,
      });
    }
    const key = `${sessionEpoch}|${id}|${stableQuery(query)}`;
    const now = Date.now();
    const hit = proxyCache.get(key);
    if (hit) {
      if (hit.task) return hit.task;
      if (hit.payload && now - hit.at < hit.ttl) return { ...hit.payload };
      proxyCache.delete(key);
    }
    const task = request('/api/proxy', {
      method: 'POST',
      body: { id, query, body: null },
      timeout: 45000,
    }).then((payload) => {
      const entry = proxyCache.get(key);
      if (entry && entry.task === task) {
        if (payload?.ok && !payload.needLogin) entry.payload = payload;
        else proxyCache.delete(key);
      }
      return payload;
    }, (err) => {
      const entry = proxyCache.get(key);
      if (entry && entry.task === task) proxyCache.delete(key);
      throw err;
    });
    proxyCache.set(key, { at: now, ttl: proxyTtl(id), task, payload: null });
    if (proxyCache.size > PROXY_CACHE_MAX) {
      const now2 = Date.now();
      for (const [cacheKey, entry] of proxyCache) {
        if (!entry.task && now2 - entry.at >= entry.ttl) proxyCache.delete(cacheKey);
      }
      while (proxyCache.size > PROXY_CACHE_MAX) {
        const oldest = proxyCache.keys().next().value;
        if (oldest === undefined) break;
        proxyCache.delete(oldest);
      }
    }
    return task;
  },

  async call(id, query = {}, body = null) {
    const payload = await api.proxy(id, query, body);
    if (body !== null && body !== undefined) dropProxyCache();
    if (payload.needLogin) {
      sessionCache = { authenticated: false };
      resetSessionEpoch();
      const err = new ApiError(payload.error || '请先登录', 401, payload);
      err.needLogin = true;
      throw err;
    }
    if (!payload.ok) {
      const err = new ApiError(payload.error || `官方接口返回 ${payload.status}`, payload.status, payload);
      err.data = payload.data;
      throw err;
    }
    return payload.data;
  },

  download(url, name = '') {
    return `/api/download?url=${encodeURIComponent(url)}${name ? `&name=${encodeURIComponent(name)}` : ''}`;
  },

  asset(url) {
    return `/api/download?inline=1&url=${encodeURIComponent(url)}`;
  },
};

export { ApiError, request };
