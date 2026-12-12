import { api, ApiError } from './api.js';
import { esc, icon, avatar, toast } from './ui.js';

/* 页面按需加载：首次访问只下载当前页面模块，其余在悬停/空闲时预取 */
const BUILD = new URL(import.meta.url).searchParams.get('v') || '';
const loadPage = (name) => import(`./pages/${name}.js${BUILD ? `?v=${BUILD}` : ''}`);

const ROUTES = {
  home: { load: () => loadPage('home'), label: '概览', kicker: 'DASHBOARD', icon: 'home' },
  player: { load: () => loadPage('player'), label: '玩家档案', kicker: 'PLAYER', icon: 'user' },
  charts: { load: () => loadPage('charts'), label: '谱面库', kicker: 'MUSIC LIBRARY', icon: 'disc' },
  rankings: { load: () => loadPage('rankings'), label: '排行榜', kicker: 'RANKINGS', icon: 'trophy' },
  shop: { load: () => loadPage('shop'), label: '商店', kicker: 'SHOP', icon: 'bag' },
  machines: { load: () => loadPage('machines'), label: '机台', kicker: 'MACHINES', icon: 'machine' },
  community: { load: () => loadPage('community'), label: '社区', kicker: 'COMMUNITY', icon: 'chat' },
  team: { load: () => loadPage('team'), label: '战队', kicker: 'TEAM', icon: 'shield' },
  maker: { load: () => loadPage('maker'), label: '谱师中心', kicker: 'CREATOR', icon: 'wand' },
  toolkit: { load: () => loadPage('toolkit'), label: '谱师工具', kicker: 'MAKER TOOLKIT', icon: 'layers' },
  login: { load: () => loadPage('login'), label: '登录', kicker: 'ACCOUNT', icon: 'key' },
  about: { load: () => loadPage('about'), label: '关于', kicker: 'ABOUT', icon: 'info' },
  admin: { load: () => loadPage('admin'), label: '管理后台', kicker: 'ADMIN', icon: 'lock' },
};

/** 预热某个路由的模块（同一模块只加载一次） */
const pagePromises = new Map();
function prefetchRoute(route) {
  const meta = ROUTES[route];
  if (!meta) return null;
  if (!pagePromises.has(route)) {
    const task = meta.load().catch(() => {
      pagePromises.delete(route);
      return null;
    });
    pagePromises.set(route, task);
  }
  return pagePromises.get(route);
}

function routeModule(route) {
  return prefetchRoute(route) || ROUTES.home.load();
}

const NAV_GROUPS = [
  { title: '主控台', links: ['home', 'player', 'charts', 'rankings'] },
  { title: '探索', links: ['shop', 'machines', 'community', 'team'] },
  { title: '创作', links: ['maker', 'toolkit'] },
  { title: '系统', links: ['login', 'about', 'admin'] },
];

const BOTTOM_NAV = [
  { route: 'home', label: '首页', icon: 'home' },
  { route: 'charts', label: '谱面', icon: 'disc' },
  { route: 'rankings', label: '排行', icon: 'trophy' },
  { route: 'community', label: '社区', icon: 'chat' },
  { route: 'player', label: '我的', icon: 'user' },
];

const state = {
  route: 'home',
  params: new URLSearchParams(),
  destroy: null,
  booted: false,
  loading: false,
  renderToken: 0,
  dmUnread: 0,
  dmByPeer: {},
  dmLastFetch: 0,
};

let presenceTimer = null;
let dmPollTimer = null;
let dmPollStarted = false;
let dmVisibilityBound = false;
let dmStream = null;
let dmStreamRetry = null;

function startPresenceHeartbeat() {
  if (presenceTimer) return;
  const ping = () => {
    fetch('/api/presence', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  };
  ping();
  presenceTimer = setInterval(ping, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ping();
  });
}

function updateDmBadges() {
  const total = Math.max(0, Number(state.dmUnread) || 0);
  const text = total > 99 ? '99+' : String(total);
  const onCommunity = state.route === 'community';
  document.querySelectorAll('[data-dm-badge]').forEach((el) => {
    const show = total > 0 && !onCommunity;
    el.hidden = !show;
    el.textContent = text;
    el.title = show ? `${total} 条未读私信` : '';
  });
  document.querySelectorAll('[data-dm-tab-badge]').forEach((el) => {
    el.hidden = total <= 0;
    el.textContent = text;
    el.title = total > 0 ? `${total} 条未读私信` : '';
  });
}

async function refreshDmUnread(force = false) {
  if (!api.session?.authenticated) {
    state.dmUnread = 0;
    state.dmByPeer = {};
    updateDmBadges();
    return;
  }
  if (!force && Date.now() - state.dmLastFetch < 5000) return;
  const startedAt = Date.now();
  try {
    const payload = await api.dmUnread();
    if (startedAt < state.dmLastFetch) return;
    state.dmUnread = Math.max(0, Number(payload.total) || 0);
    state.dmByPeer = payload.byPeer && typeof payload.byPeer === 'object' ? payload.byPeer : {};
    state.dmLastFetch = Date.now();
    updateDmBadges();
  } catch (err) {
    if (err?.status === 401) {
      state.dmUnread = 0;
      state.dmByPeer = {};
      updateDmBadges();
    }
    /* 网络异常时静默处理，不影响页面 */
  }
}

function startDmStream() {
  if (!('EventSource' in window) || dmStream) return;
  try {
    dmStream = new EventSource('/api/dm/stream');
    dmStream.onmessage = (event) => {
      let data;
      try { data = JSON.parse(event.data || '{}'); } catch { return; }
      if (data.unread && typeof data.unread === 'object') {
        state.dmUnread = Math.max(0, Number(data.unread.total) || 0);
        state.dmByPeer = data.unread.byPeer && typeof data.unread.byPeer === 'object' ? data.unread.byPeer : {};
        state.dmLastFetch = Date.now();
        updateDmBadges();
      }
      window.dispatchEvent(new CustomEvent('dm:event', { detail: data }));
    };
    dmStream.onerror = () => {
      // EventSource 会自己重连；如果已经被关闭，则 5 秒后手动重建
      if (dmStream?.readyState !== 2) return;
      try { dmStream.close(); } catch { /* ignore */ }
      dmStream = null;
      if (dmStreamRetry) clearTimeout(dmStreamRetry);
      dmStreamRetry = setTimeout(() => {
        dmStreamRetry = null;
        if (dmPollStarted) startDmStream();
      }, 5000);
    };
  } catch {
    dmStream = null;
  }
}

function startDmPolling() {
  if (dmPollStarted) return;
  dmPollStarted = true;
  startDmStream();
  refreshDmUnread(true);
  dmPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') refreshDmUnread();
  }, 30000);
  if (!dmVisibilityBound) {
    dmVisibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (dmPollStarted && document.visibilityState === 'visible') refreshDmUnread();
    });
  }
}

function stopDmPolling() {
  if (dmPollTimer) clearInterval(dmPollTimer);
  dmPollTimer = null;
  dmPollStarted = false;
  if (dmStreamRetry) clearTimeout(dmStreamRetry);
  dmStreamRetry = null;
  try { dmStream?.close(); } catch { /* ignore */ }
  dmStream = null;
  state.dmUnread = 0;
  state.dmByPeer = {};
  updateDmBadges();
}

export function parseHash() {
  const raw = (location.hash || '#/home').replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { route: (path || 'home').split('/')[0], params: new URLSearchParams(query) };
}

export function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : `#/${path.replace(/^\/+/, '')}`;
  if (replace) {
    history.replaceState(null, '', target);
    renderRoute();
  } else if (location.hash === target) {
    renderRoute();
  } else {
    location.hash = target;
  }
}

export function currentSession() {
  return api.session || { authenticated: false };
}

export function requireLogin(message = '请先登录后再使用此功能') {
  if (api.session?.authenticated) return true;
  toast(message, 'warn');
  const next = encodeURIComponent(location.hash.replace(/^#/, '') || '/home');
  navigate(`login?next=${next}`);
  return false;
}

export async function refreshSession() {
  try {
    const session = await api.getSession();
    renderShell();
    if (session?.authenticated) {
      startPresenceHeartbeat();
      startDmPolling();
    } else {
      stopDmPolling();
    }
    return session;
  } catch {
    return api.session;
  }
}

function navLink(route, { compact = false } = {}) {
  const meta = ROUTES[route];
  const active = state.route === route;
  const dmBadge = route === 'community' ? '<span class="nav-badge" data-dm-badge hidden></span>' : '';
  return `<a class="nav-link ${active ? 'active' : ''}" href="#/${route}" data-nav="${route}" title="${esc(meta.label)}">
    <span class="nav-link__icon">${icon(meta.icon)}${dmBadge}</span><span>${esc(meta.label)}</span>
  </a>`;
}

function isAdminSession() {
  return String(api.session?.user?.id || '') === '4124904';
}

function sessionCard() {
  const session = currentSession();
  if (session.authenticated && session.user) {
    const user = session.user;
    return `<a class="side-card" href="#/player" data-nav="player">
      ${avatar(user.avatar, user.name, 'sm')}
      <div class="side-card__meta">
        <div class="side-card__name">${esc(user.name || '舞立方玩家')}</div>
        <div class="side-card__sub">ID ${esc(user.id || '—')} · 已登录</div>
      </div>
      <span class="side-card__dot"></span>
    </a>`;
  }
  return `<a class="side-card" href="#/login" data-nav="login">
    <span class="avatar avatar--sm">${icon('user', '', 15)}</span>
    <div class="side-card__meta">
      <div class="side-card__name">未登录</div>
      <div class="side-card__sub">扫码 / 手机号 / Token</div>
    </div>
    <span class="side-card__dot" style="background:var(--amber);box-shadow:0 0 10px var(--amber)"></span>
  </a>`;
}

function downloadAppLink() {
  return `<a class="side-download" href="/download/lingyuntools.apk?v=1.0.8" download="lingyuntools.apk" title="下载 App" aria-label="下载灵韵 App">
    <span class="side-download__icon">${icon('download')}</span>
    <span class="side-download__text"><b>下载 App</b><small>Android 客户端</small></span>
  </a>`;
}

function renderSidebar() {
  const el = document.getElementById('sidebar');
  if (!el) return;
  el.innerHTML = `
    <a class="brand" href="#/home" data-nav="home" aria-label="灵韵舞立方工具箱首页">
      <div class="brand__mark">${icon('cube')}</div>
      <div class="brand__text">
        <div class="brand__name">灵韵工具箱</div>
        <div class="brand__sub">DANCECUBE · TOOLS</div>
      </div>
    </a>
    <div class="sidebar__scroll">
      ${NAV_GROUPS.map((group) => `<div class="nav-group">
        <div class="nav-group__title">${esc(group.title)}</div>
        ${group.links.filter((route) => route !== 'admin' || isAdminSession()).map((r) => navLink(r)).join('')}
      </div>`).join('')}
    </div>
    <div class="sidebar__foot">
      ${downloadAppLink()}
      ${sessionCard()}
    </div>`;
}

function renderTopbar() {
  const el = document.getElementById('topbar');
  if (!el) return;
  const meta = ROUTES[state.route] || ROUTES.home;
  const session = currentSession();
  const user = session.user;
  el.innerHTML = `
    <button class="icon-btn icon-btn--mobile" data-action="drawer" aria-label="打开菜单">${icon('menu')}</button>
    <div class="topbar__crumb">
      <span class="topbar__crumb-kicker">${esc(meta.kicker)}</span>
      <span class="topbar__crumb-title">${esc(meta.label)}</span>
    </div>
    <div class="topbar__search">
      ${icon('search')}
      <input id="globalSearch" type="search" placeholder="搜索玩家 / 谱面 / 战队…" autocomplete="off" aria-label="全局搜索">
    </div>
    <div class="topbar__actions">
      <button class="icon-btn" data-action="qr-scan" aria-label="扫描二维码" title="扫描机台二维码">${icon('qr')}</button>
      <button class="icon-btn" data-action="theme" aria-label="切换主题" title="切换明暗主题">${icon(document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun')}</button>
      <button class="icon-btn" data-action="health" aria-label="服务状态" title="服务状态">${icon('wifi')}</button>
      <a class="avatar avatar--sm" href="#/${session.authenticated ? 'player' : 'login'}" data-nav="${session.authenticated ? 'player' : 'login'}" title="${esc(user?.name || '登录')}">
        ${user?.avatar ? `<img src="${esc(user.avatar)}" alt="${esc(user.name || '')}" referrerpolicy="no-referrer">` : icon('user', '', 16)}
      </a>
    </div>`;
  const search = el.querySelector('#globalSearch');
  search?.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter') return;
    const value = search.value.trim();
    if (!value) return;
    if (state.route === 'team') {
      try {
        const res = await api.call('api-200735855', { keyword: value, type: 2, page: 1, pagesize: 1 });
        const team = Array.isArray(res?.List) ? res.List[0] : null;
        if (team?.ID) navigate(`team?teamId=${encodeURIComponent(team.ID)}`);
        else toast('没有找到这个战队', 'warn');
      } catch (err) {
        toast(err.message || '战队搜索失败', 'error');
      }
      search.blur();
      return;
    }
    if (/^\d{3,}$/.test(value)) navigate(`player?userId=${encodeURIComponent(value)}`);
    else navigate(`charts?q=${encodeURIComponent(value)}`);
    search.blur();
  });
  search?.addEventListener('input', () => {
    search.dataset.prev = search.dataset.prev || '';
  });
}

function renderBottomNav() {
  const el = document.getElementById('bottomNav');
  if (!el) return;
  el.innerHTML = BOTTOM_NAV.map((item) => {
    const dmBadge = item.route === 'community' ? '<span class="nav-badge" data-dm-badge hidden></span>' : '';
    return `<a class="bottom-nav__item ${state.route === item.route ? 'active' : ''}" href="#/${item.route}" data-nav="${item.route}">
      <span class="nav-link__icon">${icon(item.icon)}${dmBadge}</span><span>${esc(item.label)}</span>
    </a>`;
  }).join('');
}

function renderFooter() {
  const el = document.getElementById('footer');
  if (!el) return;
  el.innerHTML = '';
  el.style.display = 'none';
}

export function renderShell() {
  renderSidebar();
  renderTopbar();
  renderBottomNav();
  renderFooter();
  updateDmBadges();
}

function closeDrawer() {
  document.getElementById('drawerRoot').innerHTML = '';
  document.body.style.overflow = '';
}

function openDrawer() {
  const root = document.getElementById('drawerRoot');
  const session = currentSession();
  root.innerHTML = `<div class="drawer-backdrop" data-action="close-drawer"></div>
    <div class="drawer">
      <div class="drawer__head">
        <div class="brand" style="padding:0">
          <div class="brand__mark">${icon('cube')}</div>
          <div class="brand__text"><div class="brand__name">灵韵工具箱</div><div class="brand__sub">DANCECUBE · TOOLS</div></div>
        </div>
        <button class="icon-btn" data-action="close-drawer" aria-label="关闭">${icon('x')}</button>
      </div>
      ${NAV_GROUPS.map((group) => `<div class="nav-group" style="margin:6px 0 12px">
        <div class="nav-group__title">${esc(group.title)}</div>
        ${group.links.map((r) => navLink(r)).join('')}
      </div>`).join('')}
      <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--line)">${downloadAppLink()}${sessionCard()}</div>
    </div>`;
  document.body.style.overflow = 'hidden';
  updateDmBadges();
}

function updateThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = document.documentElement.dataset.theme === 'light' ? '#f3f5ef' : '#070a0f';
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('ly_theme', next);
  updateThemeColor();
  renderTopbar();
  toast(next === 'light' ? '已切换到浅色模式' : '已切换到深色模式', 'info', 1600);
}

function initTheme() {
  const saved = localStorage.getItem('ly_theme');
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)')?.matches;
  document.documentElement.dataset.theme = saved || (prefersLight ? 'light' : 'dark');
  updateThemeColor();
}

async function showHealth() {
    toast('正在检查数据服务连通性…', 'info', 1400);
  try {
    const h = await api.health(true);
    if (h.upstreamOk) toast(`数据服务正常 · ${h.upstreamLatency}ms`, 'success');
    else toast(`数据服务异常：${h.upstreamMessage || '无法连接'}`, 'error', 5000);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function renderRoute() {
  if (!state.booted) return;
  const { route, params } = parseHash();
  const meta = ROUTES[route] || ROUTES.home;
  const actualRoute = ROUTES[route] ? route : 'home';
  state.route = actualRoute;
  state.params = params;
  state.renderToken += 1;
  const token = state.renderToken;

  if (typeof state.destroy === 'function') {
    try { state.destroy(); } catch { /* ignore */ }
  }
  state.destroy = null;
  closeDrawer();
  renderShell();

  const view = document.getElementById('view');
  view.innerHTML = `<div class="loading-block" style="padding:40px 0"><div class="skeleton skeleton--title" style="width:180px"></div><div class="skeleton skeleton--text" style="width:60%"></div><div class="skeleton" style="height:180px;border-radius:20px;margin-top:18px"></div></div>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  document.title = `${meta.label} · 灵韵舞立方工具箱`;

  const ctx = {
    params,
    navigate,
    requireLogin,
    refreshSession,
    session: currentSession,
    reload: renderRoute,
    setDestroy: (fn) => { state.destroy = fn; },
  };

  try {
    const page = await routeModule(actualRoute);
    if (!page || typeof page.render !== 'function') throw new Error('页面模块加载失败');
    const result = await page.render(view, ctx);
    if (typeof result === 'function') state.destroy = result;
    if (token !== state.renderToken) return;
    updateDmBadges();
    refreshDmUnread();
  } catch (err) {
    if (token !== state.renderToken) return;
    console.error('[route]', err);
    view.innerHTML = `<div class="error-state" style="margin-top:40px">
      ${icon('alert')}
      <div class="error-state__title">页面加载失败</div>
      <div class="error-state__msg">${esc(err.message || '未知错误')}</div>
      <button class="btn btn--soft btn--sm" data-action="reload">${icon('refresh')}重新加载</button>
    </div>`;
  }
}

function bindGlobalEvents() {
  // 悬停 / 触摸到导航时提前加载目标页面模块
  const prefetchFromEvent = (event) => {
    const nav = event.target?.closest?.('[data-nav]');
    if (nav) prefetchRoute(nav.dataset.nav);
  };
  document.addEventListener('pointerover', prefetchFromEvent, { passive: true });
  document.addEventListener('focusin', prefetchFromEvent);
  document.addEventListener('touchstart', prefetchFromEvent, { passive: true });

  document.addEventListener('click', async (event) => {
    const apkLink = event.target.closest('a[href*="/download/"][href$=".apk"], a[href$=".apk"]');
    if (apkLink && window.AndroidDownloader && typeof window.AndroidDownloader.download === 'function') {
      event.preventDefault();
      const filename = apkLink.getAttribute('download') || 'lingyuntools.apk';
      const href = apkLink.getAttribute('href') || apkLink.href;
      const freshUrl = `${href}${href.includes('?') ? '&' : '?'}t=${Date.now()}`;
      window.AndroidDownloader.download(freshUrl, filename);
      return;
    }
    const nav = event.target.closest('[data-nav]');
    if (nav) {
      event.preventDefault();
      const href = nav.getAttribute('href') || '';
      if (href.startsWith('#/')) {
        if (location.hash === href) renderRoute();
        else location.hash = href;
      } else {
        navigate(nav.dataset.nav);
      }
      return;
    }

    const copy = event.target.closest('[data-copy]');
    if (copy) {
      const target = document.getElementById(copy.dataset.copy);
      const raw = target?.dataset.rawJson;
      if (raw) {
        const { copyText } = await import('./ui.js');
        copyText(raw);
      }
      return;
    }

    const action = event.target.closest('[data-action]');
    if (!action) return;
    const name = action.dataset.action;
    if (name === 'drawer') { event.preventDefault(); openDrawer(); }
    else if (name === 'close-drawer') { event.preventDefault(); closeDrawer(); }
    else if (name === 'theme') { event.preventDefault(); toggleTheme(); }
    else if (name === 'qr-scan') {
      event.preventDefault();
      import('./qr-scanner.js').then((module) => module.openQrScanner()).catch(() => toast('扫码组件加载失败', 'error'));
    }
    else if (name === 'health') { event.preventDefault(); showHealth(); }
    else if (name === 'reload') { event.preventDefault(); renderRoute(); }
    else if (name === 'hard-reload') { event.preventDefault(); location.reload(); }
    else if (name === 'logout') {
      event.preventDefault();
      const u = await import('./ui.js');
      const ok = await u.confirmDialog({ title: '退出登录', message: '退出后服务端会话将被清除，本地不会保留你的 Token。', confirmText: '退出登录', danger: true });
      if (!ok) return;
      await api.logout();
      stopDmPolling();
      renderShell();
      toast('已退出登录', 'success');
      navigate('login');
    }
  });

  window.addEventListener('dm:unread', (event) => {
    const detail = event.detail || {};
    if (Number.isFinite(Number(detail.total))) state.dmUnread = Math.max(0, Number(detail.total));
    if (detail.byPeer && typeof detail.byPeer === 'object') state.dmByPeer = detail.byPeer;
    state.dmLastFetch = Date.now();
    updateDmBadges();
  });

  // 图片加载失败时隐藏，保留渐变底色
  document.addEventListener('error', (event) => {
    const el = event.target;
    if (el instanceof HTMLImageElement) {
      el.classList.add('img-broken');
      el.style.opacity = '0';
    }
  }, true);

  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('scroll', () => {
    document.getElementById('topbar')?.classList.toggle('scrolled', window.scrollY > 8);
  }, { passive: true });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      document.getElementById('globalSearch')?.focus();
    }
  });
}

function compareVersion(a, b) {
  const pa = String(a || '0').split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0').split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

async function checkAppUpdate() {
  const params = new URLSearchParams(location.search);
  if (params.get('app') !== '1') return false;
  const current = params.get('v') || '0.0.0';
  try {
    const res = await fetch('/api/app-version', { cache: 'no-store' });
    if (!res.ok) return false;
    const info = await res.json();
    const minVersion = info.minVersion || info.version || '0.0.0';
    if (compareVersion(current, minVersion) >= 0) return false;
    const url = info.downloadUrl || '/download/lingyuntools.apk';
    const versionedUrl = `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(info.version || minVersion)}`;
    const layer = document.createElement('div');
    layer.className = 'force-update';
    layer.innerHTML = `<div class="force-update__card">
      <div class="force-update__icon">${icon('download')}</div>
      <div class="force-update__kicker">APP UPDATE REQUIRED</div>
      <h2>请更新到最新版本</h2>
      <p>当前版本 <b>${esc(current)}</b> 已停止使用，必须更新到 <b>${esc(info.version || minVersion)}</b> 后才能继续。</p>
      ${info.notes ? `<p class="force-update__notes">${esc(info.notes)}</p>` : ''}
      <a class="btn btn--primary btn--block" href="${esc(versionedUrl)}" target="_blank" rel="noopener">${icon('download')}下载最新版 App</a>
      <div class="force-update__hint">安装完成后重新打开 App 即可</div>
    </div>`;
    document.body.appendChild(layer);
    document.body.classList.add('force-update-open');
    return true;
  } catch {
    return false;
  }
}

function probeDeviceFps() {
  if (!window.DCFps?.detect) return;
  setTimeout(() => {
    window.DCFps.detect({ duration: 700 })
      .then((fps) => window.DCFps.store(fps))
      .catch(() => {});
  }, 500);
}

async function boot() {
  initTheme();
  bindGlobalEvents();
  probeDeviceFps();
  try {
    await api.bootstrap();
  } catch (err) {
    const boot = document.getElementById('bootScreen');
    boot.innerHTML = `<div class="empty">
      <div class="empty__icon">${icon('alert')}</div>
      <div class="empty__title">无法连接到本地服务</div>
      <div class="empty__desc">${esc(err.message)}<br>请确认已运行 <code class="mono">npm start</code>，然后刷新页面。</div>
      <button class="btn btn--primary" data-action="hard-reload">刷新页面</button>
    </div>`;
    return;
  }
  state.booted = true;
  if (api.session?.authenticated) {
    startPresenceHeartbeat();
    startDmPolling();
  }
  const blocked = await checkAppUpdate();
  if (blocked) return;
  renderShell();
  // 先让骨架屏可见，再等页面数据，避免整屏 loading 盖住首屏
  const routePromise = renderRoute();
  const boot = document.getElementById('bootScreen');
  requestAnimationFrame(() => {
    boot.classList.add('done');
    setTimeout(() => boot.remove(), 500);
    // 空闲时预取两个最常用页面，后续点击秒开（不抢首屏带宽）
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    idle(() => {
      prefetchRoute('player');
      prefetchRoute('charts');
    }, { timeout: 2500 });
  });
  await routePromise;
  if (api.session?.authenticated) {
    api.health().then((h) => {
      if (h.upstreamOk === false) toast('数据服务暂时不可用，部分功能可能失败', 'warn', 5000);
    }).catch(() => {});
  }
}

// 首屏路由尽早开始下载，与 api.js / ui.js 并行
try {
  const initial = parseHash();
  if (ROUTES[initial.route]) prefetchRoute(initial.route);
} catch { /* ignore */ }

boot();






