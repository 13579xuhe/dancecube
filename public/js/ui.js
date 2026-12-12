/* 通用 UI 工具：图标、格式化、弹窗、Toast、JSON 查看器 */

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function icon(name, cls = '', size = '') {
  const style = size ? ` style="width:${size}px;height:${size}px"` : '';
  return `<svg class="ico ${cls}"${style} aria-hidden="true"><use href="/img/icons.svg#${esc(name)}"></use></svg>`;
}

export function num(value, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString('zh-CN');
}

export function compact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  return n.toLocaleString('zh-CN');
}

export function pct(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(digits)}%`;
}

export function scoreValue(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
}

export function dateText(value, withTime = false) {
  if (value === null || value === undefined || value === '') return '—';
  let date = null;
  if (typeof value === 'number') {
    date = new Date(value);
  } else {
    const text = String(value).trim();
    const ms = text.match(/^\/Date\((\d+)\)\/$/);
    if (ms) date = new Date(Number(ms[1]));
    else if (/^\d{10,13}$/.test(text)) date = new Date(Number(text.length === 10 ? `${text}000` : text));
    else if (/^\d{4}-\d{2}-\d{2}T/.test(text) || /[zZ]$/.test(text) || /[+-]\d{2}:?\d{2}$/.test(text)) date = new Date(text);
    else if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
      date = new Date(text.replace(' ', 'T'));
    }
  }
  if (date && Number.isFinite(date.getTime()) && date.getFullYear() > 1900) {
    const pad = (n) => String(n).padStart(2, '0');
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    if (!withTime) return day;
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  // 无效或占位日期（如 0001-01-01）统一显示为破折号
  const raw = String(value).replace('T', ' ');
  if (/^0{3,4}-/.test(raw)) return '—';
  return withTime ? raw.slice(0, 16) : raw.slice(0, 10);
}

export function relativeTime(value) {
  if (!value) return '—';
  const t = new Date(String(value).replace(' ', 'T')).getTime();
  if (!Number.isFinite(t)) return String(value);
  const diff = Date.now() - t;
  if (diff < 0) return dateText(value, true);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return dateText(value);
}

export function relativeFuture(value) {
  if (value === null || value === undefined || value === '') return '—';
  let t;
  if (typeof value === 'number') t = value;
  else if (/^\d{10,13}$/.test(String(value))) {
    const s = String(value);
    t = Number(s.length === 10 ? `${s}000` : s);
  } else {
    t = new Date(String(value).replace(' ', 'T')).getTime();
  }
  if (!Number.isFinite(t)) return String(value);
  const diff = t - Date.now();
  if (diff <= 0) return '已过期';
  const mins = Math.ceil(diff / 60000);
  if (mins < 60) return `${mins} 分钟后`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时后`;
  return `${Math.ceil(hours / 24)} 天后`;
}

export function initials(name) {
  const s = String(name || '?').trim();
  return s.slice(0, 2).toUpperCase();
}

export function avatar(url, name, size = 'md', extra = '') {
  const cls = `avatar avatar--${size} ${extra}`.trim();
  if (url) {
    return `<span class="${cls}"><img src="${esc(url)}" alt="${esc(name || '')}" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  return `<span class="${cls}">${esc(initials(name))}</span>`;
}

export function img(url, alt = '', cls = '', attrs = '') {
  if (!url) return '';
  return `<img class="${cls}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" ${attrs}>`;
}

export function badge(text, tone = '', iconName = '') {
  return `<span class="badge ${tone ? `badge--${tone}` : ''}">${iconName ? icon(iconName) : ''}${esc(text)}</span>`;
}

export function levelPills(levels, hot = 15) {
  const list = Array.isArray(levels) ? levels : [];
  if (!list.length) return '';
  return list.map((lv) => `<span class="level-pill ${Number(lv) >= hot ? 'hot' : ''}">Lv.${esc(lv)}</span>`).join('');
}

export function sectionHead(title, sub = '', action = '', iconName = '') {
  return `<div class="section-head">
    <div>
      <div class="section-title">${iconName ? icon(iconName) : ''}${esc(title)}</div>
      ${sub ? `<div class="section-sub">${esc(sub)}</div>` : ''}
    </div>
    ${action || ''}
  </div>`;
}

export function pageHead({ kicker, title, desc, actions = '' }) {
  return `<div class="page-head rise">
    <div>
      ${kicker ? `<div class="page-head__kicker">${esc(kicker)}</div>` : ''}
      <h1 class="page-title">${title}</h1>
      ${desc ? `<p class="page-desc">${desc}</p>` : ''}
    </div>
    ${actions ? `<div class="page-head__actions">${actions}</div>` : ''}
  </div>`;
}

export function emptyState(title, desc = '', action = '', iconName = 'spark') {
  return `<div class="empty">
    <div class="empty__icon">${icon(iconName)}</div>
    <div class="empty__title">${esc(title)}</div>
    ${desc ? `<div class="empty__desc">${desc}</div>` : ''}
    ${action ? `<div class="empty__action">${action}</div>` : ''}
  </div>`;
}

export function errorState(message, retryLabel = '重新加载', retryAction = 'data-retry') {
  return `<div class="error-state">
    ${icon('alert')}
    <div class="error-state__title">请求没有完成</div>
    <div class="error-state__msg">${esc(message || '未知错误')}</div>
    ${retryLabel ? `<button class="btn btn--soft btn--sm" data-action="${esc(retryAction)}">${icon('refresh')}${esc(retryLabel)}</button>` : ''}
  </div>`;
}

export function skeletonCards(count = 4, height = 130) {
  return `<div class="section-grid grid-auto">${Array.from({ length: count }, () => `<div class="skeleton" style="height:${height}px;border-radius:var(--radius)"></div>`).join('')}</div>`;
}

export function loadingBlock(text = '正在获取数据') {
  return `<div class="loading-inline"><span class="spinner"></span>${esc(text)}</div>`;
}

export function loadingPanel(text = '正在获取数据') {
  return `<div class="card card--pad">${Array.from({ length: 3 }, (_, i) => `<div class="skeleton ${i === 0 ? 'skeleton--title' : 'skeleton--text'}" style="${i === 0 ? '' : `width:${90 - i * 12}%`}"></div>`).join('')}<div class="loading-inline" style="margin-top:14px"><span class="spinner"></span>${esc(text)}</div></div>`;
}

export function notice(text, tone = '', iconName = 'info') {
  return `<div class="notice ${tone ? `notice--${tone}` : ''}">${icon(iconName)}<div>${text}</div></div>`;
}

/* ---------------- toast ---------------- */
let toastSeq = 0;
export function toast(message, type = 'info', duration = 3200) {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  const id = `toast-${++toastSeq}`;
  const tone = ['success', 'error', 'warn', 'info'].includes(type) ? type : 'info';
  const iconName = { success: 'check', error: 'alert', warn: 'alert', info: 'info' }[tone];
  const el = document.createElement('div');
  el.className = `toast toast--${tone}`;
  el.id = id;
  el.innerHTML = `${icon(iconName)}<div>${esc(message)}</div>`;
  root.appendChild(el);
  const close = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  };
  const timer = setTimeout(close, duration);
  el.addEventListener('click', () => { clearTimeout(timer); close(); });
}

export async function copyText(text, successMessage = '已复制到剪贴板') {
  const value = String(text ?? '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(successMessage, 'success');
    return true;
  } catch {
    toast('复制失败，请手动选择文本', 'error');
    return false;
  }
}

/* ---------------- modal ---------------- */
let modalStack = [];

export function openModal({ title, subtitle = '', content = '', footer = '', size = '', onClose = null, className = '' }) {
  const root = document.getElementById('modalRoot');
  if (!root) return { close() {}, el: null };
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  if (String(className).split(/\s+/).includes('qr-modal')) backdrop.classList.add('modal-backdrop--center');
  backdrop.style.zIndex = String(100 + modalStack.length);
  const sizeCls = size === 'wide' ? 'modal--wide' : size === 'full' ? 'modal--full' : '';
  backdrop.innerHTML = `<div class="modal ${sizeCls} ${className}" role="dialog" aria-modal="true">
    <div class="modal__head">
      <div style="min-width:0">
        <div class="modal__title">${esc(title || '')}</div>
        ${subtitle ? `<div class="modal__sub">${esc(subtitle)}</div>` : ''}
      </div>
      <button class="modal__close" data-modal-close aria-label="关闭">${icon('x')}</button>
    </div>
    <div class="modal__body">${content}</div>
    ${footer ? `<div class="modal__foot">${footer}</div>` : ''}
  </div>`;
  root.appendChild(backdrop);
  document.body.style.overflow = 'hidden';

  const close = () => {
    if (!backdrop.isConnected) return;
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    modalStack = modalStack.filter((item) => item !== close);
    if (!modalStack.length) document.body.style.overflow = '';
    if (typeof onClose === 'function') onClose();
  };

  const onKey = (event) => {
    if (event.key === 'Escape' && modalStack[modalStack.length - 1] === close) {
      event.preventDefault();
      close();
    }
  };

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target.closest('[data-modal-close]')) close();
  });
  document.addEventListener('keydown', onKey);
  modalStack.push(close);

  setTimeout(() => {
    const focusable = backdrop.querySelector('input, textarea, select, button:not([data-modal-close])');
    focusable?.focus({ preventScroll: true });
  }, 60);

  return {
    el: backdrop.querySelector('.modal'),
    body: backdrop.querySelector('.modal__body'),
    footer: backdrop.querySelector('.modal__foot'),
    close,
  };
}

/* ---------------- 自定义下拉（自包含样式，不依赖 main.css） ----------------
 * 菜单挂在下拉组件内部（绝对定位），跟随页面滚动、不会被 body 层级影响；
 * 样式由 JS 注入，避免样式表缺失/缓存导致「只有文字没有样式」。
 * 返回 { el, value, setValue, setOptions, open, close, destroy }
 */
const DROPDOWN_STYLE_ID = 'ly-dropdown-style';
const DROPDOWN_CSS = `
.ly-select { position: relative; display: inline-flex; min-width: 0; vertical-align: middle; }
.ly-select__btn {
  display: inline-flex; align-items: center; gap: 8px;
  height: 36px; padding: 0 9px 0 12px;
  border: 1px solid var(--line, rgba(255,255,255,0.12));
  border-radius: 10px;
  background: var(--surface-2, rgba(255,255,255,0.05));
  color: var(--text-soft, #c7d2de);
  font-family: inherit; font-size: 11.5px; font-weight: 700; letter-spacing: .01em;
  line-height: 1.2; cursor: pointer; white-space: nowrap;
  transition: border-color .18s ease, background .18s ease, color .18s ease, box-shadow .18s ease;
}
.ly-select__btn:hover { border-color: var(--line-strong, rgba(255,255,255,0.16)); background: var(--surface-3, rgba(255,255,255,0.09)); color: var(--text, #edf3f8); }
.ly-select__btn:focus-visible { outline: 2px solid rgba(182,255,59,0.45); outline-offset: 2px; }
.ly-select.is-open > .ly-select__btn {
  border-color: rgba(182,255,59,0.5);
  background: var(--surface-3, rgba(255,255,255,0.09));
  color: var(--text, #edf3f8);
  box-shadow: 0 0 0 3px rgba(182,255,59,0.08);
}
.ly-select__text { overflow: hidden; text-overflow: ellipsis; }
.ly-select__chevron { width: 13px; height: 13px; flex: none; color: var(--muted, #8492a6); transition: transform .2s ease, color .2s ease; }
.ly-select.is-open .ly-select__chevron { transform: rotate(180deg); color: var(--lime, #b6ff3b); }
.ly-select__menu {
  position: absolute; left: 0; top: calc(100% + 6px);
  z-index: 90; overflow-x: hidden;
  min-width: 100%; width: max-content; max-width: min(320px, 76vw);
  max-height: min(320px, 62vh); overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px; border-radius: 12px;
  background: var(--surface-solid, #111927);
  border: 1px solid var(--line-strong, rgba(255,255,255,0.16));
  box-shadow: 0 24px 54px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,0,0,0.25);
  animation: lyDropdownIn .15s ease-out;
}
.ly-select__menu::-webkit-scrollbar { width: 6px; }
.ly-select__menu::-webkit-scrollbar-thumb { background: var(--surface-3, rgba(255,255,255,0.09)); border-radius: 3px; }
.ly-select__menu[hidden] { display: none !important; }
.ly-select__menu.is-up { top: auto; bottom: calc(100% + 6px); }
.ly-select__menu.is-left { left: auto; right: 0; }
.ly-select__opt {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 10px; margin: 1px 0;
  border: 0; border-radius: 8px; background: transparent;
  color: var(--text-soft, #c7d2de);
  font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.35;
  text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
  transition: background .14s ease, color .14s ease;
}
.ly-select__opt:hover { background: var(--surface-3, rgba(255,255,255,0.09)); color: var(--text, #edf3f8); }
.ly-select__opt.is-active { color: var(--lime, #b6ff3b); background: var(--lime-soft, rgba(182,255,59,0.14)); font-weight: 800; }
.ly-select__opt.is-active::after {
  content: ''; margin-left: auto; width: 6px; height: 6px; flex: none;
  border-radius: 50%; background: var(--lime, #b6ff3b); box-shadow: 0 0 8px var(--lime, #b6ff3b);
}
.rank-search-row .ly-select { flex: 0 0 auto; }
.rank-search-row .ly-select__btn { height: 34px; font-size: 10.5px; padding: 0 8px 0 10px; gap: 6px; }
.rank-search-row .ly-select__chevron { width: 12px; height: 12px; }
.song-search-row .ly-select { flex: 0 0 auto; }
.song-search-row .ly-select__btn { height: 34px; font-size: 11px; }
.rank-modal-tools .ly-select { flex: 0 0 auto; }
.rank-modal-tools .ly-select__btn { height: 32px; font-size: 11px; }
@keyframes lyDropdownIn { from { opacity: 0; transform: translateY(-5px) scale(0.98); } to { opacity: 1; transform: none; } }
`;
function ensureDropdownStyle() {
  if (document.getElementById(DROPDOWN_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DROPDOWN_STYLE_ID;
  style.textContent = DROPDOWN_CSS;
  document.head.appendChild(style);
}

let openDropdown = null;
let dropdownGlobalsBound = false;

function bindDropdownGlobals() {
  if (dropdownGlobalsBound) return;
  dropdownGlobalsBound = true;
  document.addEventListener('click', (event) => {
    if (!openDropdown) return;
    const root = openDropdown.el;
    if (root && root.contains(event.target)) return;
    openDropdown.close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openDropdown) openDropdown.close();
  });
  window.addEventListener('resize', () => { if (openDropdown) openDropdown.close(); });
}

export function createDropdown({
  options = [],
  value = null,
  onChange = null,
  className = '',
  placeholder = '请选择',
  ariaLabel = '',
} = {}) {
  ensureDropdownStyle();
  bindDropdownGlobals();

  let list = Array.isArray(options) ? [...options] : [];
  let current = value ?? list[0]?.value ?? null;

  const wrap = document.createElement('div');
  wrap.className = `ly-select ${className}`.trim();

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ly-select__btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);

  const textEl = document.createElement('span');
  textEl.className = 'ly-select__text';
  btn.appendChild(textEl);
  btn.insertAdjacentHTML('beforeend', '<svg class="ico ly-select__chevron" aria-hidden="true"><use href="/img/icons.svg#chevron-down"></use></svg>');

  const menu = document.createElement('div');
  menu.className = 'ly-select__menu';
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');

  wrap.appendChild(btn);
  wrap.appendChild(menu);

  const labelOf = (v) => list.find((opt) => String(opt.value) === String(v))?.label ?? placeholder;
  const paint = () => { textEl.textContent = labelOf(current); };

  const render = () => {
    menu.textContent = '';
    list.forEach((opt, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `ly-select__opt${String(opt.value) === String(current) ? ' is-active' : ''}`;
      item.setAttribute('role', 'option');
      item.textContent = String(opt.label ?? opt.value ?? '');
      item.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        pick(index);
      });
      menu.appendChild(item);
    });
  };

  function close() {
    if (menu.hidden) return;
    menu.hidden = true;
    wrap.classList.remove('is-open');
    menu.classList.remove('is-up', 'is-left');
    btn.setAttribute('aria-expanded', 'false');
    if (openDropdown === api) openDropdown = null;
  }

  function place() {
    menu.classList.remove('is-up', 'is-left');
    const rect = btn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    if (rect.bottom + menuRect.height + 10 > window.innerHeight) menu.classList.add('is-up');
    if (rect.left + menuRect.width + 10 > window.innerWidth) menu.classList.add('is-left');
  }

  const api = {
    el: wrap,
    get value() { return current; },
    setValue(next) { current = next; paint(); },
    setOptions(next) {
      list = Array.isArray(next) ? [...next] : [];
      if (!list.some((opt) => String(opt.value) === String(current))) current = list[0]?.value ?? null;
      paint();
      if (!menu.hidden) render();
    },
    open() {
      if (openDropdown && openDropdown !== api) openDropdown.close();
      render();
      menu.hidden = false;
      wrap.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      place();
      openDropdown = api;
    },
    close,
    destroy() { close(); wrap.remove(); },
  };

  function pick(index) {
    const opt = list[index];
    close();
    if (!opt) return;
    if (String(opt.value) === String(current)) return;
    current = opt.value;
    paint();
    if (typeof onChange === 'function') onChange(current, opt);
  }

  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (menu.hidden) api.open();
    else close();
  });

  paint();
  return api;
}

export function confirmDialog({ title = '确认操作', message = '', confirmText = '确认', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const modal = openModal({
      title,
      subtitle: '请确认你了解此操作的影响',
      content: `<div style="font-size:13px;line-height:1.8;color:var(--text-soft)">${message}</div>`,
      footer: `<button class="btn btn--soft" data-confirm-cancel>${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-confirm-ok>${esc(confirmText)}</button>`,
      onClose: () => { if (!settled) { settled = true; resolve(false); } },
    });
    modal.el.querySelector('[data-confirm-ok]').addEventListener('click', () => {
      settled = true;
      resolve(true);
      modal.close();
    });
    modal.el.querySelector('[data-confirm-cancel]').addEventListener('click', () => {
      settled = true;
      resolve(false);
      modal.close();
    });
  });
}

/* ---------------- JSON viewer ---------------- */
function jsonPrimitive(value) {
  if (value === null) return '<span class="json-null">null</span>';
  if (value === undefined) return '<span class="json-null">undefined</span>';
  if (typeof value === 'string') return `<span class="json-string">"${esc(value)}"</span>`;
  if (typeof value === 'number') return `<span class="json-number">${esc(value)}</span>`;
  if (typeof value === 'boolean') return `<span class="json-bool">${value}</span>`;
  return `<span class="json-string">"${esc(String(value))}"</span>`;
}

function jsonNode(value, key = '', depth = 0, options = {}) {
  const { expandedDepth = 2, maxItems = 120 } = options;
  const keyHtml = key !== '' ? `<span class="json-key">${esc(key)}</span><span class="json-brace">: </span>` : '';
  if (value === null || typeof value !== 'object') {
    return `<div class="json-line">${keyHtml}${jsonPrimitive(value)}</div>`;
  }
  const isArray = Array.isArray(value);
  const entries = isArray ? value.map((v, i) => [String(i), v]) : Object.entries(value);
  const open = isArray ? '[' : '{';
  const close = isArray ? ']' : '}';
  if (!entries.length) {
    return `<div class="json-line">${keyHtml}<span class="json-brace">${open}${close}</span></div>`;
  }
  const label = isArray ? `${entries.length} 项` : `${entries.length} 个字段`;
  const shown = entries.slice(0, maxItems);
  const children = shown.map(([k, v], i) => jsonNode(v, k, depth + 1, options) + (i < shown.length - 1 ? '' : '')).join('');
  const more = entries.length > maxItems
    ? `<div class="json-line json-null">… 其余 ${entries.length - maxItems} 项已折叠</div>`
    : '';
  return `<details class="json-node" ${depth <= expandedDepth ? 'open' : ''}>
    <summary class="json-line">${keyHtml}<span class="json-brace">${open}</span> <span class="json-null">${label}</span> <span class="json-brace">${close}</span></summary>
    <div class="json-children">${children}${more}</div>
  </details>`;
}

export function jsonView(data, { expandedDepth = 2 } = {}) {
  if (data === undefined) return '<div class="json-view json-null">无响应内容</div>';
  const html = jsonNode(data, '', 0, { expandedDepth });
  return `<div class="json-view">${html}</div>`;
}

export function jsonViewer(data, title = '响应数据') {
  const raw = JSON.stringify(data, null, 2) ?? '';
  const id = `json-${Math.random().toString(36).slice(2, 8)}`;
  return `<div>
    <div class="row row--between mb-2">
      <div class="api-section-title" style="margin:0">${esc(title)}</div>
      <button class="btn btn--xs btn--soft" data-copy="${esc(id)}">${icon('copy')}复制 JSON</button>
    </div>
    <div id="${id}" data-raw-json="${esc(raw)}">${jsonView(data)}</div>
  </div>`;
}

/* ---------------- misc ---------------- */
export function setButtonLoading(button, loading, label = '处理中') {
  if (!button) return;
  if (loading) {
    if (!button.dataset.original) button.dataset.original = button.innerHTML;
    button.disabled = true;
    button.classList.add('btn--loading');
    button.innerHTML = `${icon('loader')}${esc(label)}`;
  } else {
    button.disabled = false;
    button.classList.remove('btn--loading');
    if (button.dataset.original) {
      button.innerHTML = button.dataset.original;
      delete button.dataset.original;
    }
  }
}

export function debounce(fn, wait = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function pagination(page, pages, action = 'page') {
  const current = Math.max(1, Number(page) || 1);
  const total = Math.max(1, Number(pages) || 1);
  if (total <= 1) return '';
  const items = [];
  const push = (p) => items.push(`<button class="page-btn ${p === current ? 'active' : ''}" data-action="${esc(action)}" data-page="${p}">${p}</button>`);
  const start = Math.max(1, current - 2);
  const end = Math.min(total, current + 2);
  items.push(`<button class="page-btn" data-action="${esc(action)}" data-page="${current - 1}" style="transform:rotate(180deg)" ${current <= 1 ? 'disabled' : ''}>${icon('chevron-right', '', 13)}</button>`);
  if (start > 1) {
    push(1);
    if (start > 2) items.push('<span class="page-info">…</span>');
  }
  for (let p = start; p <= end; p += 1) push(p);
  if (end < total) {
    if (end < total - 1) items.push('<span class="page-info">…</span>');
    push(total);
  }
  items.push(`<button class="page-btn" data-action="${esc(action)}" data-page="${current + 1}" style="transform:rotate(180deg)" ${current >= total ? 'disabled' : ''}>${icon('chevron-right', '', 13)}</button>`);
  return `<div class="pagination">${items.join('')}<span class="page-info">${current} / ${total}</span></div>`;
}

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function pick(obj, ...keys) {
  for (const key of keys) {
    if (obj && obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

export function listOf(data, ...keys) {
  if (Array.isArray(data)) return data;
  for (const key of keys) {
    if (data && Array.isArray(data[key])) return data[key];
  }
  return [];
}

export function recordCount(data) {
  return toNumber(data?.RecordCount ?? data?.TotalCount ?? data?.Count, Array.isArray(data) ? data.length : 0);
}

export function sortBy(array, selector, desc = true) {
  return [...array].sort((a, b) => {
    const av = selector(a);
    const bv = selector(b);
    if (av === bv) return 0;
    return (desc ? -1 : 1) * (av > bv ? 1 : -1);
  });
}

export function safeHref(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch { /* ignore */ }
  return '#';
}
