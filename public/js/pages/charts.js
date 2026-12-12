import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, emptyState, errorState, loadingBlock,
  openModal, confirmDialog, pagination, setButtonLoading, avatar, dateText, notice,
  jsonView, copyText, img, createDropdown,
} from '../ui.js';

import {
  levelPillsHtml, levelSummary, parseChartLevels, hasLevelCode, rankLevelOptions, TIER_LABELS,
} from '../levels.js';
import { openChartPreview } from '../chart-preview.js';

const FILE_TYPES = {
  1: { label: '谱面文件', icon: 'file' },
  2: { label: '音频', icon: 'music' },
  3: { label: '封面', icon: 'image' },
  4: { label: '预览图', icon: 'eye' },
};

const LANGUAGES = [
  { value: '', label: '全部语言' }, { value: 1, label: '国语' }, { value: 2, label: '粤语' },
  { value: 3, label: '韩语' }, { value: 4, label: '欧美' }, { value: 5, label: '其他' },
];

const ORDERS = [
  { value: '1-2', label: '最新发布' }, { value: '2-2', label: '热度最高' },
  { value: '3-2', label: '价格从高到低' }, { value: '3-1', label: '价格从低到高' },
];

function stripHtml(html) {  try {
    return new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent || '';
  } catch {
    return String(html || '').replace(/<[^>]+>/g, '');
  }
}

function priceText(item) {
  const value = item.PriceSale ?? item.PriceOrigin;
  if (value == null) return '免费';
  return `${num(value)} ${item.AccountItemTypeText || '金币'}`;
}

const favoriteMusic = new Set();
let favoriteOwner = '';
let favoriteLoaded = false;

function favoriteKey(value) {
  return String(value ?? '');
}

async function loadFavoriteMusic(ctx, force = false) {
  const session = ctx.session();
  if (!session?.authenticated) {
    favoriteMusic.clear();
    favoriteOwner = '';
    favoriteLoaded = true;
    return favoriteMusic;
  }
  const uid = favoriteKey(session.user?.id);
  if (!force && favoriteLoaded && favoriteOwner === uid) return favoriteMusic;
  const res = await api.proxy('api-200782733').catch(() => null);
  if (favoriteKey(ctx.session()?.user?.id) !== uid) return favoriteMusic;
  if (res?.ok && Array.isArray(res.data)) {
    favoriteMusic.clear();
    res.data.forEach((item) => {
      if (item?.MusicID != null) favoriteMusic.add(favoriteKey(item.MusicID));
    });
  }
  favoriteOwner = uid;
  favoriteLoaded = true;
  return favoriteMusic;
}

function setFavoriteButton(button, favorited) {
  if (!button) return;
  button.dataset.favorited = favorited ? '1' : '0';
  button.classList.toggle('btn--primary', favorited);
  button.classList.toggle('btn--soft', !favorited);
  button.innerHTML = `${icon(favorited ? 'check' : 'heart')}${favorited ? '已收藏' : '收藏'}`;
  button.title = favorited ? '点击取消收藏' : '收藏谱面';
}

function updateFavoriteButtons(musicId, favorited) {
  document.querySelectorAll('[data-fav-id]').forEach((button) => {
    if (String(button.dataset.favId) === String(musicId)) setFavoriteButton(button, favorited);
  });
}

async function toggleFavorite(musicId, button, ctx) {
  if (!ctx.requireLogin('收藏谱面需要先登录')) return;
  const key = favoriteKey(musicId);
  const favorited = favoriteMusic.has(key) || button?.dataset.favorited === '1';
  setButtonLoading(button, true, favorited ? '取消中' : '收藏中');
  try {
    await api.call(favorited ? 'api-200782788' : 'api-200782772', { musicId });
    if (favorited) favoriteMusic.delete(key);
    else favoriteMusic.add(key);
    favoriteOwner = favoriteKey(ctx.session()?.user?.id);
    setButtonLoading(button, false);
    updateFavoriteButtons(key, !favorited);
    toast(favorited ? '已取消收藏' : '已加入收藏', 'success');
  } catch (err) {
    setButtonLoading(button, false);
    toast(err.message, 'error');
  }
}

/** 与「自制谱商店」一致的单行谱面卡片。自制谱不提供收藏入口。 */
export function chartSongRow(item, type = 'custom', { favorited = false } = {}) {
  const id = item.MusicID || item.musicId || item.GoodsID;
  const name = item.GoodsName || item.Name || item.MusicName || `谱面 ${id}`;
  const artist = item.OwnerName || item.ArtistName || item.Artist || '未知作者';
  const ownerId = item.OwnerID || item.UserID || item.MakerID;
  const owner = type === 'custom' && ownerId
    ? `<button type="button" class="shop-song-owner" data-song-owner data-owner-id="${esc(ownerId)}" data-owner-name="${esc(artist)}" title="查看谱师 UID ${esc(ownerId)} 的全部作品">${esc(artist)}</button>`
    : `<span>${esc(artist)}</span>`;
  const cover = item.PicPath || item.Cover || item.MusicPic || '';
  const price = type === 'custom' ? priceText(item) : '';
  const like = type === 'custom' ? Number(item.LikeCount ?? item.ClicksRatio) : NaN;
  const bpm = item.BPM ? `BPM ${item.BPM}` : '';
  const rightText = type === 'custom' ? price : bpm;
  return `<div class="shop-song-row chart-song-row" data-chart-id="${esc(id)}" data-chart-type="${esc(type)}" data-chart-name="${esc(name)}" role="button" tabindex="0">
    <div class="shop-song-cover">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('disc')}</div>
    <div class="shop-song-main">
      <div class="shop-song-top"><div class="shop-song-name">${esc(name)}</div></div>
      <div class="shop-song-meta">
        ${owner}
        ${type === 'custom' && bpm ? `<span>${esc(bpm)}</span>` : ''}
        ${Number.isFinite(like) && like > 0 ? `<span class="shop-song-like">${icon('heart', '', 9)}${num(like)}</span>` : ''}
      </div>
      <div class="shop-song-bottom">
        <div class="shop-song-levels">${levelPillsHtml(item)}</div>
        ${rightText ? `<span class="shop-song-price ${type === 'official' ? 'shop-song-price--muted' : ''}">${esc(rightText)}</span>` : ''}
      </div>
      <div class="shop-song-actions">
        ${type === 'custom' ? `<button class="btn btn--soft btn--xs" data-song-preview>${icon('play')}预览</button>` : ''}
        ${type === 'official' ? `<button class="btn ${favorited ? 'btn--primary' : 'btn--soft'} btn--xs" data-song-fav data-fav-id="${esc(id)}" data-favorited="${favorited ? '1' : '0'}" title="${favorited ? '点击取消收藏' : '收藏谱面'}">${icon(favorited ? 'check' : 'heart')}${favorited ? '已收藏' : '收藏'}</button>` : ''}
        ${type === 'custom' ? `<button class="btn btn--primary btn--xs shop-song-buy" data-song-buy>${icon('bag')}购买</button>` : ''}
        <button class="btn btn--soft btn--xs" data-song-rank>${icon('trophy')}排行</button>
      </div>
    </div>
  </div>`;
}

export function bindChartSongRows(container, items, ctx, type) {
  container.querySelectorAll('.shop-song-row[data-chart-id]').forEach((row) => {
    const id = row.dataset.chartId;
    const name = row.dataset.chartName || '';
    const item = (items || []).find((entry) => String(entry.MusicID || entry.musicId || entry.GoodsID) === String(id))
      || { MusicID: id, GoodsName: name };
    const open = () => openChartDetail(id, { name, type }, ctx);
    row.addEventListener('click', (event) => {
      if (event.target.closest('.shop-song-actions')) return;
      open();
    });
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      open();
    });
    row.querySelector('[data-song-preview]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      openChartPreview(item, { name, ctx });
    });
    row.querySelector('[data-song-owner]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      const target = event.currentTarget;
      openMakerCharts(target.dataset.ownerId, target.dataset.ownerName, ctx);
    });
    row.querySelector('[data-song-fav]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleFavorite(id, event.currentTarget, ctx);
    });
    row.querySelector('[data-song-buy]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      open();
    });
    row.querySelector('[data-song-rank]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      openRankModal(id, item, { name });
    });
  });
}

async function fetchMakerCharts(ownerId) {
  const all = [];
  const seen = new Set();
  let rawCount = 0;
  for (let page = 1; page <= 30; page += 1) {
    const res = await api.proxy('api-200762619', { page, pagesize: 100, keyword: String(ownerId) });
    if (!res?.ok) throw new Error(res?.error || '谱师作品查询失败');
    const data = res.data;
    const list = Array.isArray(data?.List) ? data.List : Array.isArray(data) ? data : [];
    let added = 0;
    for (const item of list) {
      if (String(item.OwnerID ?? item.UserID) !== String(ownerId)) continue;
      const key = String(item.MusicID || item.GoodsID || item.Name || '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      all.push(item);
      added += 1;
    }
    rawCount += list.length;
    const total = Number(data?.RecordCount);
    if (!list.length || !added) break;
    if (Number.isFinite(total) && total > 0 && rawCount >= total) break;
    if (list.length < 100 && !(Number.isFinite(total) && total > rawCount)) break;
  }
  return all;
}

export function openMakerCharts(ownerId, ownerName, ctx) {
  const uid = String(ownerId || '').trim();
  if (!/^\d+$/.test(uid)) {
    toast('谱师 ID 格式不正确', 'warn');
    return;
  }
  const modal = openModal({
    title: '谱师作品',
    subtitle: `${ownerName || '谱师'} · UID ${uid}`,
    content: `<div id="makerChartsWrap">${loadingBlock('正在查询该谱师的全部作品')}</div>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button><button class="btn btn--primary" data-action="maker-profile">${icon('user')}玩家档案</button>`,
  });
  modal.footer.querySelector('[data-action="maker-profile"]')?.addEventListener('click', () => {
    modal.close();
    location.hash = `#/player?userId=${encodeURIComponent(uid)}`;
  });
  const wrap = () => modal.body.querySelector('#makerChartsWrap');
  const load = async () => {
    const box = wrap();
    if (!box) return;
    box.innerHTML = loadingBlock('正在查询该谱师的全部作品');
    try {
      const charts = await fetchMakerCharts(uid);
      if (!box.isConnected) return;
      if (!charts.length) {
        box.innerHTML = emptyState('没有找到谱师作品', '该 UID 当前没有在售的自制谱，或作品已下架。', '', 'wand');
        return;
      }
      box.innerHTML = `<div class="stack" style="gap:8px">
        <div class="row row--between"><span class="fs-11 muted">共 ${num(charts.length)} 张在售自制谱</span><button class="btn btn--soft btn--xs" data-action="maker-refresh">${icon('refresh')}刷新</button></div>
        <div class="stack" id="makerChartRows" style="gap:7px">${charts.map((item) => chartSongRow(item, 'custom')).join('')}</div>
      </div>`;
      bindChartSongRows(box.querySelector('#makerChartRows'), charts, ctx, 'custom');
      box.querySelector('[data-action="maker-refresh"]')?.addEventListener('click', load);
    } catch (err) {
      if (!box.isConnected) return;
      box.innerHTML = errorState(err.message || '谱师作品查询失败', '重新查询', 'maker-retry');
      box.querySelector('[data-action="maker-retry"]')?.addEventListener('click', load);
    }
  };
  load();
}

export function openMakerSearch(ctx) {
  const modal = openModal({
    title: '按谱师 ID 查作品',
    subtitle: '输入谱师 UID，查询其当前全部在售自制谱',
    content: `<div class="stack">
      <div class="field"><label class="field__label">谱师 UID</label><input class="input" id="makerSearchInput" inputmode="numeric" placeholder="例如 6348587" autofocus></div>
      ${notice('只查询当前在售的自制谱；已下架作品不会显示。', '', 'info')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="maker-search-go">${icon('search')}查询作品</button>`,
  });
  const go = () => {
    const uid = modal.body.querySelector('#makerSearchInput').value.trim();
    if (!/^\d+$/.test(uid)) { toast('请输入数字谱师 ID', 'warn'); return; }
    modal.close();
    openMakerCharts(uid, '', ctx);
  };
  modal.footer.querySelector('[data-action="maker-search-go"]')?.addEventListener('click', go);
  modal.body.querySelector('#makerSearchInput')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') go();
  });
}

function officialToolbar() {
  return `<div class="chart-filter-row">
    <div class="search-field chart-search">${icon('search')}<input class="input" id="officialSearch" placeholder="搜索歌名 / 歌手 / ID" autocomplete="off"></div>
    <div class="chart-filters">
      <select class="select" id="officialLevel" style="width:112px"><option value="">全部难度</option>${Object.entries(TIER_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <select class="select" id="officialCategory" style="width:96px"><option value="">全部分类</option><option value="1">最新</option><option value="2">国语</option><option value="3">粤语</option><option value="4">韩文</option><option value="5">欧美</option><option value="6">其他</option></select>
    </div>
  </div>`;
}

function customToolbar() {
  return `<div class="chart-filter-row">
    <div class="search-field chart-search">${icon('search')}<input class="input" id="customSearch" placeholder="搜索谱面 / 谱师 / ID" autocomplete="off"></div>
    <div class="chart-filters">
      <select class="select" id="customLanguage" style="width:88px">${LANGUAGES.map((l) => `<option value="${l.value}">${l.label}</option>`).join('')}</select>
      <select class="select" id="customOrder" style="width:104px">${ORDERS.map((o) => `<option value="${o.value}" ${o.value === '1-2' ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
      <button class="btn btn--soft btn--sm" data-action="maker-search">${icon('user')}谱师ID</button>
    </div>
  </div>`;
}

function enrichShowLevels(items, container) {
  const targets = (items || []).filter((item) => item && item.HasShow).slice(0, 16);
  if (!targets.length || !container?.isConnected) return;
  const queue = [...targets];
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift();
      const id = item.MusicID || item.GoodsID;
      if (!id) continue;
      const res = await api.proxy('api-200762373', { musicId: id }).catch(() => null);
      if (!res?.ok || !res.data || !container.isConnected) continue;
      const card = container.querySelector(`[data-chart-id="${id}"] .shop-song-levels, [data-chart-id="${id}"] .music-card__levels`);
      if (card) card.innerHTML = levelPillsHtml({ ...item, LevelList: res.data.LevelList || item.LevelList });
    }
  };
  Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker)).catch(() => {});
}

export async function render(view, ctx) {
  const session = ctx.session();
  let tab = ctx.params.get('tab') === 'official' ? 'official' : 'custom';
  let customPage = 1;
  let customTotal = 0;
  let customItems = [];
  let customHasMore = true;
  let customLoading = false;
  let customObserver = null;
  let customQuery = { keyword: ctx.params.get('q') || '', language: ctx.params.get('lang') || '', order: ctx.params.get('order') || '1-2' };
  let officialAll = [];
  let officialLoading = false;

  view.innerHTML = `<div class="chart-topbar">
    <div class="chart-head-actions">
      <button class="btn btn--soft btn--sm" data-action="chart-refresh">${icon('refresh')}刷新</button>
      <button class="btn btn--soft btn--sm" data-action="chart-redeem">${icon('gift')}兑换</button>
      <button class="btn btn--soft btn--sm" data-action="chart-by-id">${icon('search')}按 ID</button>
    </div>
    <div class="tabs" style="margin-bottom:0">
      <button class="tab ${tab === 'custom' ? 'active' : ''}" data-chart-tab="custom">${icon('wand')}自制谱</button>
      <button class="tab ${tab === 'official' ? 'active' : ''}" data-chart-tab="official">${icon('disc')}官方谱面</button>
    </div>
  </div>
  <div id="chartPanel"></div>`;

  const panel = view.querySelector('#chartPanel');

  const setTab = (next) => {
    tab = next;
    view.querySelectorAll('[data-chart-tab]').forEach((b) => b.classList.toggle('active', b.dataset.chartTab === next));
    const url = new URL(location.href);
    url.hash = `#/charts?tab=${next}${customQuery.keyword ? `&q=${encodeURIComponent(customQuery.keyword)}` : ''}`;
    history.replaceState(null, '', url);
    renderTab();
  };

  const renderTab = () => {
    if (tab === 'official') renderOfficial();
    else renderCustom();
  };

  const resetCustom = () => {
    customPage = 1;
    customTotal = 0;
    customItems = [];
    customHasMore = true;
    customLoading = false;
    customObserver?.disconnect();
    customObserver = null;
  };

  const renderCustom = async (keepToolbar = false, append = false) => {
    if (!keepToolbar) {
      resetCustom();
      panel.innerHTML = `${customToolbar()}<div id="customGrid">${loadingBlock('正在加载自制谱')}</div><div id="customSentinel"></div>`;
      panel.querySelector('#customSearch').value = customQuery.keyword || '';
      panel.querySelector('#customLanguage').value = String(customQuery.language || '');
      panel.querySelector('#customOrder').value = customQuery.order;
    }
    if (customLoading) return;
    customLoading = true;
    const grid = panel.querySelector('#customGrid');
    const sentinel = panel.querySelector('#customSentinel');
    if (!grid) { customLoading = false; return; }
    if (!append) grid.innerHTML = loadingBlock('正在加载自制谱');
    const [orderby, ordertype] = String(customQuery.order).split('-');
    const query = { page: customPage, pagesize: 24, orderby: Number(orderby) || 1, ordertype: Number(ordertype) || 2 };
    if (customQuery.keyword) query.keyword = customQuery.keyword;
    if (customQuery.language) query.language = Number(customQuery.language);
    let res;
    try {
      res = await api.proxy('api-200762619', query).catch((err) => ({ ok: false, error: err.message, data: null }));
    } finally {
      customLoading = false;
    }
    if (!view.isConnected) return;
    if (!res.ok) {
      grid.innerHTML = errorState(res.error || '商店数据暂时不可用', '重新加载', 'custom-reload');
      bindReload(grid, () => { resetCustom(); renderCustom(); });
      return;
    }
    const list = Array.isArray(res.data?.List) ? res.data.List : [];
    const total = Number(res.data?.RecordCount) || 0;
    customTotal = total;
    customItems = append ? customItems.concat(list) : list;
    customPage += 1;
    customHasMore = customItems.length < total && list.length > 0;
    if (!customItems.length) {
      grid.innerHTML = emptyState('没有找到匹配的谱面', '换一个关键词或筛选条件再试试。', '', 'disc');
      if (sentinel) sentinel.innerHTML = '';
      return;
    }
    grid.innerHTML = `<div class="shop-song-list">${customItems.map((item) => chartSongRow(item, 'custom')).join('')}</div>
      <div class="fs-11 faint" style="margin-top:12px">已加载 ${num(customItems.length)} / ${num(total)} 个自制谱</div>`;
    bindChartSongRows(grid, customItems, ctx, 'custom');
    enrichShowLevels(list, grid);
    if (sentinel) {
      sentinel.innerHTML = customHasMore
        ? `<div class="loading-inline"><span class="spinner"></span>继续上滑加载更多</div>`
        : `<div class="fs-11 faint" style="text-align:center;padding:16px 0">已经到底了 · 共 ${num(total)} 个自制谱</div>`;
    }
    setupCustomObserver();
    if (!keepToolbar) bindCustomToolbar();
  };

  const loadMoreCustom = () => {
    if (!customLoading && customHasMore) renderCustom(true, true);
  };

  const setupCustomObserver = () => {
    customObserver?.disconnect();
    if (!customHasMore) return;
    const sentinel = panel.querySelector('#customSentinel');
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    customObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMoreCustom();
    }, { rootMargin: '420px 0px' });
    customObserver.observe(sentinel);
  };

  const bindCustomToolbar = () => {
    const search = panel.querySelector('#customSearch');
    const language = panel.querySelector('#customLanguage');
    const order = panel.querySelector('#customOrder');
    panel.querySelector('[data-action="maker-search"]')?.addEventListener('click', () => openMakerSearch(ctx));
    let timer;
    search?.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        customQuery.keyword = search.value.trim();
        resetCustom();
        renderCustom(true);
      }, 420);
    });
    search?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      clearTimeout(timer);
      customQuery.keyword = search.value.trim();
      resetCustom();
      renderCustom(true);
    });
    language?.addEventListener('change', () => { customQuery.language = language.value; resetCustom(); renderCustom(); });
    order?.addEventListener('change', () => { customQuery.order = order.value; resetCustom(); renderCustom(); });
    panel.querySelector('[data-action="custom-refresh"]')?.addEventListener('click', () => { resetCustom(); renderCustom(); });
  };

  const renderOfficial = async () => {
    officialLoading = true;
    panel.innerHTML = `${officialToolbar()}<div id="officialGrid">${loadingBlock('正在读取官方曲库')}</div>`;
    bindOfficialToolbar();
    // 封面、分类榜、收藏与曲库互不依赖，先并行发起，减少串行等待
    const coversPromise = api.covers().catch(() => null);
    const rankCategories = [1, 2, 4, 5, 6, 101];
    const ranksPromise = Promise.all(rankCategories.map((musicIndex) => api.proxy('api-200751003', { page: 1, pagesize: 20, musicIndex }).catch(() => null)));
    const favoritePromise = loadFavoriteMusic(ctx, true).catch(() => null);
    const res = await api.proxy('api-200752873', { getAdvanced: true, getNotDisplay: true, getaudio: true, getitem: true }).catch((err) => ({ ok: false, error: err.message }));
    if (!view.isConnected) return;
    officialLoading = false;
    const grid = panel.querySelector('#officialGrid');
    if (!res.ok) {
      grid.innerHTML = `<div class="error-state">
        ${icon('alert')}
        <div class="error-state__title">官方曲库暂时不可用</div>
        <div class="error-state__msg">${esc(res.error || '官方曲库暂时不可用。')}<br><span class="faint">该曲库近期可能正在调整；你仍可浏览自制谱、按 ID 查看单曲排行。</span></div>
        <div class="row" style="justify-content:center;gap:8px;margin-top:8px">
          <button class="btn btn--soft btn--sm" data-action="official-refresh">${icon('refresh')}重试</button>
          <button class="btn btn--primary btn--sm" data-action="chart-by-id">${icon('search')}按 ID 查谱</button>
        </div>
      </div>`;
      grid.querySelector('[data-action="official-refresh"]')?.addEventListener('click', renderOfficial);
      grid.querySelector('[data-action="chart-by-id"]')?.addEventListener('click', () => openIdSearch(ctx));
      return;
    }
    officialAll = Array.isArray(res.data) ? res.data : [];
    const [localCoverRes, rankResults] = await Promise.all([coversPromise, ranksPromise]);
    const covers = new Map(Object.entries(localCoverRes?.covers || {}));
    rankResults.forEach((rankRes) => {
      if (rankRes?.ok && Array.isArray(rankRes.data?.List)) {
        rankRes.data.List.forEach((song) => { if (song.Cover) covers.set(String(song.MusicID), song.Cover); });
      }
    });
    if (covers.size) api.saveCovers(Object.fromEntries(covers)).catch(() => {});
    officialAll = officialAll.map((song) => ({ ...song, Cover: song.Cover || song.PicPath || covers.get(String(song.MusicID)) || '' }));
    await favoritePromise;
    if (!view.isConnected) return;
    applyOfficialFilters();
  };

  let officialCoverObserver = null;
  const officialCoverCache = new Map();
  const observeOfficialCovers = (grid) => {
    officialCoverObserver?.disconnect();
    const cards = [...grid.querySelectorAll('[data-chart-type="official"]')].filter((card) => !card.querySelector('.shop-song-cover img, .music-card__cover img'));
    if (!cards.length) return;
    const load = async (card) => {
      if (card.dataset.coverTried) return;
      card.dataset.coverTried = '1';
      const id = card.dataset.chartId;
      let cover = officialCoverCache.get(String(id));
      if (!cover) {
        const res = await api.proxy('api-200751003', { page: 1, pagesize: 1, musicIndex: 2, keyword: id }).catch(() => null);
        cover = res?.ok ? res.data?.List?.[0]?.Cover : '';
        if (cover) {
          officialCoverCache.set(String(id), cover);
          api.saveCovers({ [String(id)]: cover }).catch(() => {});
        }
      }
      if (!cover || !card.isConnected) return;
      const wrap = card.querySelector('.shop-song-cover, .music-card__cover');
      if (!wrap || wrap.querySelector('img')) return;
      wrap.querySelector(':scope > div')?.remove();
      wrap.insertAdjacentHTML('afterbegin', `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">`);
    };
    if (!('IntersectionObserver' in window)) { cards.slice(0, 20).forEach(load); return; }
    officialCoverObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) { load(entry.target); officialCoverObserver.unobserve(entry.target); } });
    }, { rootMargin: '180px' });
    cards.forEach((card) => officialCoverObserver.observe(card));
  };

  const applyOfficialFilters = () => {
    const grid = panel.querySelector('#officialGrid');
    if (!grid) return;
    const keyword = (panel.querySelector('#officialSearch')?.value || '').trim().toLowerCase();
    const level = panel.querySelector('#officialLevel')?.value || '';
    const category = panel.querySelector('#officialCategory')?.value || '';
    let list = officialAll.filter((item) => {
      const name = String(item.Name || item.MusicName || '').toLowerCase();
      const artist = String(item.ArtistName || item.Artist || '').toLowerCase();
      const id = String(item.MusicID || '');
      if (keyword && !name.includes(keyword) && !artist.includes(keyword) && id !== keyword) return false;
      if (level && !hasLevelCode(item, level)) return false;
      if (category && String(item.MusicIndex ?? item.MusicCategoryNew ?? item.MusicCategory ?? '') !== category) return false;
      return true;
    });
    if (!officialAll.length) {
      grid.innerHTML = emptyState('官方曲库为空', '官方返回了空列表。', '', 'disc');
      return;
    }
    if (!list.length) {
      grid.innerHTML = emptyState('没有匹配的官方谱面', '换一个关键词、难度或分类。', '', 'disc');
      return;
    }
    grid.innerHTML = `<div class="shop-song-list">${list.slice(0, 120).map((item) => chartSongRow(item, 'official', { favorited: favoriteMusic.has(String(item.MusicID)) })).join('')}</div>
      <div class="fs-11 faint" style="margin-top:12px">共 ${list.length} 首${list.length > 120 ? '（仅显示前 120 首，请用搜索缩小范围）' : ''} · 官方曲库</div>`;
    bindChartSongRows(grid, list, ctx, 'official');
    observeOfficialCovers(grid);
    enrichShowLevels(list, grid);
  };

  const bindOfficialToolbar = () => {
    const search = panel.querySelector('#officialSearch');
    let timer;
    search?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(applyOfficialFilters, 260); });
    panel.querySelector('#officialLevel')?.addEventListener('change', applyOfficialFilters);
    panel.querySelector('#officialCategory')?.addEventListener('change', applyOfficialFilters);
    panel.querySelector('[data-action="official-refresh"]')?.addEventListener('click', renderOfficial);
  };

  view.querySelectorAll('[data-chart-tab]').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.chartTab)));
  view.querySelector('[data-action="chart-by-id"]')?.addEventListener('click', () => openIdSearch(ctx));
  view.querySelector('[data-action="chart-redeem"]')?.addEventListener('click', () => openRedeemModal(ctx));
  view.querySelector('[data-action="chart-refresh"]')?.addEventListener('click', () => {
    if (tab === 'official') renderOfficial();
    else { resetCustom(); renderCustom(); }
  });

  renderTab();

  const initialId = ctx.params.get('id');
  if (initialId) setTimeout(() => openChartDetail(initialId, { name: '谱面详情', type: tab }, ctx), 120);

  return () => {
    customObserver?.disconnect();
    customObserver = null;
  };
}

function bindReload(container, reload) {
  container.querySelector('[data-action="custom-reload"]')?.addEventListener('click', reload);
  container.querySelector('[data-action="official-refresh"]')?.addEventListener('click', reload);
}

function openIdSearch(ctx) {
  const modal = openModal({
    title: '按 ID 查找谱面',
    subtitle: '官方单曲排行 · 任意 MusicID · 无需登录',
    content: `<div class="stack">
      <div class="field"><label class="field__label">谱面 / 歌曲 ID</label><input class="input" id="idSearchInput" inputmode="numeric" placeholder="例如 23924" autofocus></div>
      ${notice('ID 可在商店自制谱、游戏内谱面信息或分享链接中找到。', '', 'info')}
    </div>`,
    footer: `<button class="btn btn--primary" data-action="id-search-go">${icon('search')}查看排行</button>`,
  });
  const go = () => {
    const id = modal.body.querySelector('#idSearchInput').value.trim();
    if (!/^\d+$/.test(id)) { toast('请输入数字 ID', 'warn'); return; }
    modal.close();
    openChartDetail(id, { name: `谱面 ${id}`, type: 'official' }, ctx);
  };
  modal.footer?.querySelector('[data-action="id-search-go"]').addEventListener('click', go);
  modal.body.querySelector('#idSearchInput')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') go(); });
}

function openRedeemModal(ctx) {
  if (!ctx.requireLogin('兑换谱面需要先登录')) return;
  const modal = openModal({
    title: '兑换自制谱',
    subtitle: '输入谱师发给你的兑换码',
    content: `<div class="stack">
      <div class="field"><label class="field__label">兑换码 <span class="req">*</span></label><input class="input" id="redeemChartCode" placeholder="粘贴谱师发给你的兑换码" style="font-family:var(--mono);font-size:12px" autofocus></div>
      ${notice('兑换成功后谱面会直接加入账号背包。每个兑换码通常只能使用一次。', '', 'gift')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="redeem-chart-submit">${icon('gift')}立即兑换</button>`,
  });
  const submit = async () => {
    const input = modal.body.querySelector('#redeemChartCode');
    const code = input.value.trim();
    if (!code) { toast('请输入兑换码', 'warn'); return; }
    const btn = modal.footer.querySelector('[data-action="redeem-chart-submit"]');
    setButtonLoading(btn, true, '兑换中');
    try {
      await api.call('api-200782520', { code });
      toast('兑换成功，谱面已加入账号', 'success');
      modal.close();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(btn, false);
    }
  };
  modal.footer.querySelector('[data-action="redeem-chart-submit"]')?.addEventListener('click', submit);
  modal.body.querySelector('#redeemChartCode')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit(); });
}

export async function openChartDetail(musicId, fallback, ctx) {
  if (!/^\d+$/.test(String(musicId))) {
    toast('谱面 ID 格式不正确', 'warn');
    return;
  }
  const modal = openModal({
    title: fallback?.name || '谱面详情',
    subtitle: `MUSIC ID ${musicId} · 官方数据`,
    size: 'full',
    className: 'chart-modal',
    content: loadingBlock('正在加载谱面详情'),
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });
  const body = modal.body;

  const [detailRes, scoreRes, replyRes] = await Promise.all([
    api.proxy('api-200762373', { musicId }).catch((err) => ({ ok: false, error: err.message })),
    api.proxy('api-200762229', { musicId }).catch((err) => ({ ok: false, error: err.message })),
    api.proxy('api-200762265', { musicId, page: 1, pagesize: 50 }).catch((err) => ({ ok: false, error: err.message })),
  ]);
  if (!body.isConnected) return;

  const detail = detailRes.ok && detailRes.data && typeof detailRes.data === 'object' ? detailRes.data : null;
  const score = scoreRes.ok && scoreRes.data && typeof scoreRes.data === 'object' ? scoreRes.data : null;
  const replies = replyRes.ok && Array.isArray(replyRes.data) ? replyRes.data : [];

  if (!detail) {
    body.innerHTML = `<div class="stack">
      ${errorState(detailRes.error || '该谱面没有公开详情，可能已下架或 ID 不存在。', '', '')}
      ${notice('你仍然可以查看该谱面的全国排行，或在商店中搜索自制谱。', '', 'info')}
      <div class="row"><button class="btn btn--primary" data-action="detail-rank">${icon('trophy')}查看全国排行</button></div>
    </div>`;
    body.querySelector('[data-action="detail-rank"]')?.addEventListener('click', () => openRankModal(musicId, null, fallback));
    return;
  }

  const name = detail.GoodsName || fallback?.name || `谱面 ${musicId}`;
  const titleEl = modal.el?.querySelector('.modal__title');
  if (titleEl) titleEl.textContent = name;
  const levels = parseChartLevels(detail);
  const tags = Array.isArray(detail.TagList) ? detail.TagList : [];
  const files = Array.isArray(detail.ListFile) ? detail.ListFile : [];
  const audio = files.find((f) => Number(f.FileType) === 2)?.Url || '';
  const cover = detail.PicPath || '';
  const isCustom = Boolean(detail.GoodsID);
  const ownerId = isCustom ? detail.OwnerID : null;
  let favorited = false;
  if (!isCustom) {
    const favorites = await loadFavoriteMusic(ctx);
    if (!body.isConnected) return;
    favorited = favorites.has(String(musicId));
  }
  const avg = Number(score?.Score);
  let comments = replies;
  let commentPage = 1;
  if (isCustom && comments.length) {
    const seen = new Set(comments.map((item) => String(item.TopicID)));
    for (let page = 2; page <= 49; page += 1) {
      const moreRes = await api.proxy('api-200762265', { musicId, page, pagesize: 50 }).catch(() => null);
      if (!moreRes?.ok || !Array.isArray(moreRes.data) || !moreRes.data.length) break;
      const fresh = moreRes.data.filter((item) => !seen.has(String(item.TopicID)));
      if (!fresh.length) break;
      fresh.forEach((item) => seen.add(String(item.TopicID)));
      comments = comments.concat(fresh);
      commentPage = page;
    }
  }
  const session = ctx.session();
  const canReply = isCustom && session.authenticated && String(detail.OwnerID) === String(session.user?.id);

  const commentTime = (item) => {
    const value = Date.parse(String(item.AddTime || item.AddTimeText || '').replace(' ', 'T'));
    return Number.isNaN(value) ? 0 : value;
  };
  const sortedComments = [...comments].sort((a, b) => {
    const priority = (item) => !item.IsLiked && !(Array.isArray(item.ReplyList) && item.ReplyList.length);
    const aPriority = priority(a);
    const bPriority = priority(b);
    if (aPriority !== bPriority) return aPriority ? -1 : 1;
    return commentTime(b) - commentTime(a);
  });
  const visibleComments = isCustom ? sortedComments : sortedComments.slice(0, 20);
  const commentsHtml = visibleComments.length ? visibleComments.map((c, index) => `<div class="post-card comment-card ${!isCustom && index >= 3 ? 'comment-card--extra' : ''}" ${!isCustom && index >= 3 ? 'hidden' : ''}>
    <div class="post-card__head">${avatar(c.HeadimgURL, c.UserName, 'sm')}
      <div style="min-width:0;flex:1"><div class="post-card__name">${esc(c.UserName || '玩家')}</div><div class="post-card__time">${esc(c.AddTimeText || dateText(c.AddTime, true))}</div></div>
      ${c.Score != null ? badge(`${esc(c.Score)} 分`, 'amber', 'star') : ''}
    </div>
    <div class="post-card__content">${esc(stripHtml(c.Content))}</div>
    ${Array.isArray(c.ReplyList) && c.ReplyList.length ? `<div class="comment-replies">${c.ReplyList.map((reply) => `<div class="comment-reply"><span class="comment-reply__author">作者回复</span><span class="comment-reply__text">${esc(stripHtml(reply.Content))}</span><time>${esc(reply.AddTimeText || dateText(reply.AddTime, true))}</time></div>`).join('')}</div>` : ''}
    <div class="post-card__foot"><button class="post-action ${c.IsLiked ? 'liked' : ''}" data-comment-like="${esc(c.TopicID)}" data-liked="${c.IsLiked ? '1' : '0'}">${icon('heart')}<span>${num(c.LikeCount)}</span></button><span class="post-action">${icon('play')}${num(c.PlayCount)}</span>${canReply ? `<button class="post-action" data-comment-reply="${esc(c.TopicID)}" data-name="${esc(c.UserName || '玩家')}" data-score="${c.Score ?? score?.MyScore ?? 0}">${icon('message')}回复</button>` : ''}</div>
  </div>`).join('') : emptyState('还没有评论', '成为第一个留下足迹的人。', '', 'chat');
  body.innerHTML = `<div class="stack" style="gap:12px">
    <div class="card chart-head-card" style="overflow:hidden">
      <div class="chart-head-main" style="position:relative;padding:14px;background:linear-gradient(120deg,var(--lime-soft),transparent 60%)">
        <div class="chart-head-top">
        ${cover ? `<img class="chart-head-cover" src="${esc(cover)}" alt="" style="width:86px;height:86px;object-fit:cover;border-radius:12px;box-shadow:var(--shadow-sm);flex:none" referrerpolicy="no-referrer">` : ''}
        <div class="chart-head-info" style="min-width:0;flex:1">
          <div class="row" style="gap:5px;margin-bottom:4px">
            ${isCustom ? '' : badge('官方谱面', 'lime', 'disc')}
            ${detail.IsPurchased ? badge('已拥有', 'lime', 'check') : ''}
            ${detail.IsPlayed ? badge('玩过', 'violet', 'play') : ''}
            ${detail.IsEnabled === false ? badge('已下架', 'red', 'alert') : ''}
          </div>
          <h2 style="font-size:21px;font-weight:900;letter-spacing:-.03em;line-height:1.2">${esc(name)}</h2>
          <div class="row" style="margin-top:4px;gap:8px;font-size:11px">
            ${ownerId
              ? `<button type="button" class="chart-owner chart-owner--link" data-owner-charts data-owner-id="${esc(ownerId)}" data-owner-name="${esc(detail.OwnerName || '未知谱师')}" title="查看谱师 UID ${esc(ownerId)} 的全部作品">${icon('user', '', 12)}<span>${esc(detail.OwnerName || '未知谱师')}</span></button>`
              : `<span class="muted chart-owner">${icon('user', '', 12)}<span>${esc(detail.OwnerName || '官方')}</span></span>`}
            ${detail.BPM ? `<span class="muted">BPM ${esc(detail.BPM)}</span>` : ''}
            ${detail.PriceSale != null ? `<span class="amber mono">${esc(priceText(detail))}</span>` : ''}
          </div>
          <div class="chart-level-line">${esc(levelSummary(detail))}</div>
          <div class="row" style="margin-top:6px;gap:4px">${tags.map((t) => `<span class="level-pill">${esc(t)}</span>`).join('')}</div>
        </div>
        </div>
        <div class="chart-head-actions" style="display:flex;gap:5px;flex-wrap:wrap">
          ${isCustom ? `<button class="btn btn--soft btn--sm" data-action="detail-preview">${icon('play')}预览</button>` : ''}
          ${isCustom ? '' : `<button class="btn ${favorited ? 'btn--primary' : 'btn--soft'} btn--sm" data-action="detail-fav" data-fav-id="${esc(musicId)}" data-favorited="${favorited ? '1' : '0'}" title="${favorited ? '点击取消收藏' : '收藏谱面'}">${icon(favorited ? 'check' : 'heart')}${favorited ? '已收藏' : '收藏'}</button>`}
          ${isCustom ? `<button class="btn btn--soft btn--sm" data-action="detail-buy">${icon('bag')}购买</button>` : ''}
          <button class="btn btn--soft btn--sm" data-action="detail-rank">${icon('trophy')}排行</button>
        </div>
      </div>
      ${detail.GoodsIntro ? `<div style="padding:10px 14px;border-top:1px solid var(--line);font-size:11px;line-height:1.65;color:var(--text-soft);white-space:pre-wrap;max-height:90px;overflow:auto">${esc(detail.GoodsIntro)}</div>` : ''}
    </div>

    <div class="section-grid grid-3 chart-score-row">
      <div class="stat-card"><span class="stat-card__label">综合评分</span><span class="stat-card__num">${Number.isFinite(avg) && avg > 0 ? avg.toFixed(2) : '—'}</span><span class="stat-card__foot">${num(score?.Count)} 人评分</span></div>
      <div class="stat-card"><span class="stat-card__label">我的评分</span><span class="stat-card__num">${score?.MyScore ? esc(score.MyScore) : '—'}</span><span class="stat-card__foot">最低 ${esc(score?.Least ?? '—')} 分</span></div>
      <div class="stat-card"><span class="stat-card__label">评论</span><span class="stat-card__num">${num(comments.length)}</span><span class="stat-card__foot">首屏加载</span></div>
    </div>

    ${audio ? `<div class="card card--pad"><div class="row row--between mb-2"><div class="section-title" style="font-size:13px">${icon('music')}试听</div><span class="fs-11 faint">官方音频源</span></div><audio controls preload="none" src="${esc(audio)}" style="width:100%;height:38px"></audio></div>` : ''}

    ${score?.List?.length ? `<div class="card card--pad">
      <div class="section-title" style="font-size:13px;margin-bottom:10px">${icon('star')}评分分布</div>
      <div class="stack stack--sm">${score.List.map((s) => `<div style="display:grid;grid-template-columns:34px minmax(0,1fr) 50px;gap:10px;align-items:center">
        <span class="mono fs-11">${esc(s.Score)} 分</span>
        <span style="height:6px;border-radius:6px;background:var(--surface-3);overflow:hidden"><span style="display:block;height:100%;width:${Math.max(1, Number(s.Percent) * 100)}%;background:linear-gradient(90deg,var(--amber),var(--lime))"></span></span>
        <span class="mono fs-11 text-right">${(Number(s.Percent) * 100).toFixed(1)}%</span>
      </div>`).join('')}</div>
    </div>` : ''}

    <div class="card card--pad">
      <div class="row row--between mb-2">
        <div><div class="section-title" style="font-size:13px">${icon('chat')}玩家评论</div><div class="section-sub">内容已做纯文本处理</div></div>
        <button class="btn btn--xs btn--soft" data-action="detail-refresh">${icon('refresh')}刷新</button>
      </div>
      <div class="feed comment-list">${commentsHtml}</div>
      ${!isCustom && sortedComments.length > 3 ? `<div class="comment-more" id="commentLocalMore"><button class="btn btn--soft btn--sm" data-action="comments-expand">${icon('chevron-down')}加载更多评论（${sortedComments.length - 3}）</button></div>` : ''}
      ${!isCustom && replyRes.ok && replies.length >= 20 ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn btn--soft btn--sm" data-action="detail-more">${icon('chevron-down')}加载更多</button></div>` : ''}
    </div>
  </div>`;

  const refresh = () => { modal.close(); openChartDetail(musicId, { name, type: isCustom ? 'custom' : 'official' }, ctx); };
  body.querySelector('[data-owner-charts]')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const uid = target.dataset.ownerId;
    if (!uid) return;
    modal.close();
    openMakerCharts(uid, target.dataset.ownerName, ctx);
  });
  body.querySelector('[data-action="detail-refresh"]')?.addEventListener('click', refresh);
  body.querySelectorAll('[data-comment-like]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!ctx.requireLogin('点赞评论需要先登录')) return;
      const liked = btn.dataset.liked === '1';
      btn.disabled = true;
      try {
        await api.call('api-200763658', { topicId: btn.dataset.commentLike });
        btn.dataset.liked = liked ? '0' : '1';
        btn.classList.toggle('liked', !liked);
        const span = btn.querySelector('span');
        if (span) span.textContent = num(Math.max(0, Number(span.textContent.replace(/,/g, '')) + (liked ? -1 : 1)));
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
  body.querySelector('[data-action="detail-rank"]')?.addEventListener('click', () => openRankModal(musicId, detail, fallback));
  body.querySelector('[data-action="detail-preview"]')?.addEventListener('click', () => openChartPreview(detail, { name, ctx }));
  body.querySelector('[data-action="detail-fav"]')?.addEventListener('click', (event) => toggleFavorite(musicId, event.currentTarget, ctx));
  body.querySelector('[data-action="detail-buy"]')?.addEventListener('click', () => openBuyModal(detail, ctx, refresh));
  body.querySelectorAll('[data-comment-reply]').forEach((btn) => {
    btn.addEventListener('click', () => openCommentReply(
      btn.dataset.commentReply,
      btn.dataset.name,
      musicId,
      ctx,
      refresh,
      Number(btn.dataset.score) || 0,
    ));
  });
  body.querySelector('[data-action="comments-expand"]')?.addEventListener('click', (event) => {
    const btn = event.currentTarget;
    const feed = body.querySelector('.feed');
    const hidden = [...feed.querySelectorAll('.comment-card--extra[hidden]')];
    hidden.slice(0, 5).forEach((el) => { el.hidden = false; });
    const left = feed.querySelectorAll('.comment-card--extra[hidden]').length;
    if (!left) {
      body.querySelector('#commentLocalMore')?.remove();
    } else {
      btn.innerHTML = `${icon('chevron-down')}加载更多评论（${left}）`;
    }
  });
  body.querySelector('[data-action="detail-more"]')?.addEventListener('click', async (event) => {
    const feed = body.querySelector('.feed');
    const btn = event.currentTarget;
    commentPage += 1;
    setButtonLoading(btn, true, '加载中');
    try {
      const res = await api.proxy('api-200762265', { musicId, page: commentPage, pagesize: 50 }).catch((err) => ({ ok: false, error: err.message }));
      if (!res.ok) throw new Error(res.error || '加载失败');
      const more = Array.isArray(res.data) ? res.data : [];
      if (!more.length) { btn.remove(); toast('没有更多评论了', 'info'); return; }
      const html = more.map((c) => `<div class="post-card comment-card">
        <div class="post-card__head">${avatar(c.HeadimgURL, c.UserName, 'sm')}
          <div style="min-width:0;flex:1"><div class="post-card__name">${esc(c.UserName || '玩家')}</div><div class="post-card__time">${esc(c.AddTimeText || dateText(c.AddTime, true))}</div></div>
          ${c.Score != null ? badge(`${esc(c.Score)} 分`, 'amber', 'star') : ''}
        </div>
        <div class="post-card__content">${esc(stripHtml(c.Content))}</div>
        ${Array.isArray(c.ReplyList) && c.ReplyList.length ? `<div class="comment-replies">${c.ReplyList.map((reply) => `<div class="comment-reply"><span class="comment-reply__author">作者回复</span><span class="comment-reply__text">${esc(stripHtml(reply.Content))}</span><time>${esc(reply.AddTimeText || dateText(reply.AddTime, true))}</time></div>`).join('')}</div>` : ''}
      </div>`).join('');
      feed.insertAdjacentHTML('beforeend', html);
      comments.push(...more);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });
  body.querySelectorAll('[data-action="detail-audio"]').forEach((btn) => btn.addEventListener('click', () => {
    const audioEl = new Audio(btn.dataset.url);
    audioEl.play().then(() => toast('正在播放试听片段', 'info', 1800)).catch(() => toast('浏览器阻止了自动播放，请使用上方播放器', 'warn'));
  }));
}

export function openRankModal(musicId, detail, fallback) {
  const options = rankLevelOptions(detail);
  const modal = openModal({
    title: '全国单曲排行',
    subtitle: `${detail?.GoodsName || fallback?.name || `谱面 ${musicId}`} · Music ID ${musicId}`,
    size: 'wide',
    className: 'rank-modal',
    content: `<div class="rank-modal-tools mb-2">
      <div class="row-slot" id="rankLevelSlot"></div>
      <label class="check"><input type="checkbox" id="rankStrict"> 专业模式</label>
      <label class="check"><input type="checkbox" id="rankMachine"> 机台排行</label>
    </div>
    <div id="rankBody">${loadingBlock('正在加载排行榜')}</div>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });
  const levelPicker = createDropdown({
    options,
    value: options[0]?.value ?? 15,
    ariaLabel: '难度',
    onChange: () => load(),
  });
  modal.body.querySelector('#rankLevelSlot')?.appendChild(levelPicker.el);
  const load = async () => {
    const box = modal.body.querySelector('#rankBody');
    const lv = levelPicker.value;
    const machine = modal.body.querySelector('#rankMachine').checked;
    const strict = Boolean(modal.body.querySelector('#rankStrict')?.checked);
    box.innerHTML = loadingBlock(strict ? '正在加载专业模式排行' : '正在加载排行榜');
    // 专业模式走官方专用接口 GetStrictRankByMusicID（参数与普通排行一致）
    const endpoint = strict ? 'api-strict-rank' : 'api-200751285';
    const res = await api.proxy(endpoint, { musicId, lvNew: lv, machineRank: machine }).catch((err) => ({ ok: false, error: err.message }));
    if (!box.isConnected) return;
    if (!res.ok) { box.innerHTML = errorState(res.error); return; }
    const list = Array.isArray(res.data) ? res.data : [];
    if (!list.length) {
      box.innerHTML = strict
        ? emptyState('这个难度还没有专业模式成绩', '该排行只统计开启专业模式后的成绩，换一个难度或取消专业模式试试。', '', 'trophy')
        : emptyState('这个难度还没有上榜成绩', '换一个难度试试。', '', 'trophy');
      return;
    }
    box.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>玩家</th><th>分数</th><th>准确率</th><th>Combo</th><th>Miss</th><th>时间</th></tr></thead><tbody>
      ${list.slice(0, 100).map((row) => `<tr>
        <td class="table__rank ${row.LvIndex === 1 ? 'top1' : row.LvIndex === 2 ? 'top2' : row.LvIndex === 3 ? 'top3' : ''}">${esc(row.LvIndex)}</td>
        <td><div class="table__user">${avatar(row.LvURL, row.LvName, 'sm')}<div style="min-width:0"><div class="table__user-name">${esc(row.LvName)}</div><div class="table__user-sub">${esc(row.LvCityName || '')}</div></div></div></td>
        <td class="table__num">${num(row.Score)}</td>
        <td class="table__pct">${esc(row.PercentScore)}%</td>
        <td class="table__num">${num(row.ComCount)}</td>
        <td class="table__num">${num(row.MissCount)}</td>
        <td class="fs-11 faint">${esc(row.Time || '')}</td>
      </tr>`).join('')}
    </tbody></table></div><div class="fs-11 faint" style="margin-top:8px">${strict ? '<b style="color:var(--lime)">专业模式</b> · ' : ''}展示前 ${Math.min(list.length, 100)} 名 · 共 ${list.length} 条</div>`;
  };
  load();
  modal.body.querySelector('#rankMachine')?.addEventListener('change', load);
  modal.body.querySelector('#rankStrict')?.addEventListener('change', load);
}

function openCommentReply(topicId, userName, musicId, ctx, onDone, score = 0) {
  if (!ctx.requireLogin('回复评论需要先登录')) return;
  const modal = openModal({
    title: '回复玩家评论',
    subtitle: `回复 ${userName || '玩家'} · Music ID ${musicId}`,
    content: `<div class="field"><label class="field__label">回复内容</label><textarea class="textarea" id="commentReplyText" rows="4" maxlength="1000" placeholder="回复玩家评论…"></textarea></div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="comment-reply-submit">${icon('send')}发送回复</button>`,
  });
  modal.footer.querySelector('[data-action="comment-reply-submit"]')?.addEventListener('click', async (event) => {
    const text = modal.body.querySelector('#commentReplyText').value.trim();
    if (!text) { toast('请填写回复内容', 'warn'); return; }
    setButtonLoading(event.currentTarget, true, '发送中');
    try {
      await api.call('api-comment-score', { musicId: Number(musicId), score: Number(score) || 0 }, {
        Content: `<p>${esc(text).replace(/\n/g, '<br>')}</p>`,
        ParentID: Number(topicId),
      });
      toast('回复成功', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      toast(err?.data?.Message || err?.data?.message || err.message, 'error', 5000);
      setButtonLoading(event.currentTarget, false);
    }
  });
}

function openBuyModal(detail, ctx, onDone) {
  if (!ctx.requireLogin('购买商品需要先登录')) return;
  const prices = Array.isArray(detail.ListPrice) ? detail.ListPrice.filter((p) => p.IsEnabled !== false) : [];
  const priceOptions = prices.length ? prices.map((p) => {
    const unit = p.ExpireUnitType === 6 ? '年' : p.ExpireUnitType === 4 ? '个月' : '天';
    const value = p.ValueGold || p.ValueStarCoin || 0;
    return `<option value="${p.GoodsPriceID}" data-unit="${p.ExpireUnitType}">${esc(p.ExpireDuration)} ${unit} · ${num(value)} 金币</option>`;
  }).join('') : `<option value="-2" data-unit="6">1 年</option>`;
  const modal = openModal({
    title: '购买谱面',
    subtitle: `${detail.GoodsName} · 赠送或自购`,
    className: 'buy-modal',
    content: `<div class="stack">
      ${notice('购买会消耗真实账号资产。接收者留空即为自己的账号购买，填写玩家 ID 则赠送给对方。', 'warn', 'alert')}
      <div class="card card--tight row row--between"><span class="muted">商品价格</span><span class="mono amber" style="font-size:18px;font-weight:800">${esc(priceText(detail))}</span></div>
      <div class="form-grid">
        <div class="field field--full"><label class="field__label">购买时长</label><select class="select" id="buyPrice">${priceOptions}</select></div>
        <div class="field"><label class="field__label">数量 <span class="faint">（按天档位可改）</span></label><input class="input" id="buyAmount" value="1" inputmode="numeric"></div>
        <div class="field"><label class="field__label">赠送给谁 <span class="faint">（玩家 ID）</span></label><input class="input" id="buyReceiver" placeholder="留空 = 自己购买" inputmode="numeric"></div>
      </div>
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--danger" data-action="buy-confirm">${icon('bag')}确认购买</button>`,
  });
  modal.footer.querySelector('[data-action="buy-confirm"]')?.addEventListener('click', async (event) => {
    const priceEl = modal.body.querySelector('#buyPrice');
    const priceItemId = Number(priceEl.value);
    const unit = Number(priceEl.selectedOptions[0]?.dataset.unit || 0);
    let amount = Number(modal.body.querySelector('#buyAmount').value) || 1;
    if (unit === 6) amount = 2;
    else if (unit === 4) amount = 1;
    const query = {
      goodsId: detail.GoodsID,
      payType: 3,
      priceItemId,
      itemType: 2,
      amount,
    };
    const receiver = modal.body.querySelector('#buyReceiver').value.trim();
    if (receiver) query.receiverId = receiver;
    const receiverText = receiver ? `赠送给玩家 ${esc(receiver)}` : '为自己购买';
    const ok = await confirmDialog({ title: '最后确认', message: `确认购买 <b>${esc(detail.GoodsName)}</b>，${receiverText}？这会立即扣除账号资产。`, confirmText: '确认扣款', danger: true });
    if (!ok) return;
    setButtonLoading(event.currentTarget, true, '购买中');
    try {
      await api.call('api-200737444', query);
      toast('购买请求已提交', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      const message = err?.data?.Message || err?.data?.message || err.message;
      toast(message, 'error', 5000);
      setButtonLoading(event.currentTarget, false);
    }
  });
}
