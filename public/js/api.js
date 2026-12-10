/* 与 Node 服务端通信的薄客户端层 */

const JSON_HEADERS = { 'Content-Type': 'application/json' };

let configCache = null;
let specCache = null;
let sessionCache = null;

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
    return payload;
  },

  async tokenLogin(token, userId) {
    const payload = await request('/api/auth/token', { method: 'POST', body: { token, userId } });
    sessionCache = payload.session;
    return payload;
  },

  async logout() {
    await request('/api/auth/logout', { method: 'POST', body: {} });
    sessionCache = { authenticated: false };
  },

  async refreshToken() {
    const payload = await request('/api/auth/refresh', { method: 'POST', body: {} });
    sessionCache = payload.session;
    return payload;
  },

  async proxy(id, query = {}, body = null, signal) {
    return request('/api/proxy', {
      method: 'POST',
      body: { id, query, body },
      timeout: 45000,
      signal,
    });
  },

  async call(id, query = {}, body = null) {
    const payload = await api.proxy(id, query, body);
    if (payload.needLogin) {
      sessionCache = { authenticated: false };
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
