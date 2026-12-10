import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, pageHead, emptyState, errorState, loadingBlock,
  openModal, confirmDialog, setButtonLoading, notice, pagination, sectionHead, avatar,
} from '../ui.js';
import { openChartDetail, openRankModal } from './charts.js';
import { openChartPreview } from '../chart-preview.js';
import { levelPillsHtml } from '../levels.js';

const RESOURCE_TYPES = [
  { value: '', label: '全部商品' }, { value: 1, label: 'VIP' }, { value: 2, label: '金币' },
  { value: 3, label: '点券' }, { value: 4, label: '队徽' }, { value: 6, label: '光标' },
  { value: 7, label: '皮肤' }, { value: 8, label: '头像框' }, { value: 9, label: '歌曲' },
  { value: 10, label: '谱面' }, { value: 12, label: '称号' }, { value: 13, label: '奖励歌曲' },
  { value: 17, label: '碎片' }, { value: 21, label: '星券' }, { value: 22, label: '宝箱' },
  { value: 23, label: '角色' }, { value: 24, label: '其他' },
];

const LANGUAGES = [
  { value: '', label: '全部语言' }, { value: 1, label: '国语' }, { value: 2, label: '粤语' },
  { value: 3, label: '韩语' }, { value: 4, label: '欧美' }, { value: 5, label: '其他' },
];

const ORDERS = [
  { value: '1-2', label: '最新发布' }, { value: '3-2', label: '热度最高' },
  { value: '2-2', label: '价格从高到低' }, { value: '2-1', label: '价格从低到高' },
];

function priceText(item) {
  const value = item.PriceSale ?? item.PriceOrigin;
  return `${value == null ? '—' : num(value)} ${item.AccountItemTypeText || '金币'}`;
}

function shopSongRow(item) {
  const id = item.MusicID || item.GoodsID;
  const name = item.GoodsName || item.Name || `谱面 ${id}`;
  const cover = item.PicPath || item.Cover || '';
  const artist = item.OwnerName || item.ArtistName || '未知作者';
  return `<div class="shop-song-row" data-chart-id="${esc(id)}" data-chart-name="${esc(name)}">
    <div class="shop-song-cover">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('disc')}</div>
    <div class="shop-song-main">
      <div class="shop-song-top">
        <div class="shop-song-name">${esc(name)}</div>
      </div>
      <div class="shop-song-meta"><span>${esc(artist)}</span>${item.BPM ? `<span>BPM ${esc(item.BPM)}</span>` : ''}</div>
      <div class="shop-song-bottom">
        <div class="shop-song-levels">${levelPillsHtml(item)}</div>
        <span class="shop-song-price">${esc(priceText(item))}</span>
      </div>
      <div class="shop-song-actions">
        <button class="btn btn--soft btn--xs" data-shop-preview="${esc(id)}">${icon('play')}预览</button>
        <button class="btn btn--soft btn--xs" data-shop-fav="${esc(id)}">${icon('heart')}收藏</button>
        <button class="btn btn--primary btn--xs shop-song-buy" data-shop-buy="${esc(id)}">${icon('bag')}购买</button>
        <button class="btn btn--soft btn--xs" data-shop-rank="${esc(id)}">${icon('trophy')}排行</button>
      </div>
    </div>
  </div>`;
}

function goodsCard(item) {
  const id = item.GoodsID;
  return `<button class="goods-card" data-goods-id="${esc(id)}" style="text-align:left;padding:0;color:inherit;font:inherit;width:100%">
    <div class="goods-card__img">
      ${item.PicPath ? `<img src="${esc(item.PicPath)}" alt="${esc(item.GoodsName)}" loading="lazy" referrerpolicy="no-referrer">` : `<div style="height:100%;display:grid;place-items:center;color:var(--faint)">${icon('gift')}</div>`}
      <span class="music-card__tag">${item.IsNew ? badge('NEW', 'lime', 'spark') : item.IsPurchased ? badge('已拥有', 'cyan', 'check') : ''}</span>
    </div>
    <div class="goods-card__body">
      <div class="goods-card__name">${esc(item.GoodsName || '未命名商品')}</div>
      <div class="goods-card__intro">${esc(item.GoodsIntro || '')}</div>
      <div class="row row--between" style="margin-top:4px">
        <span class="goods-card__price">${icon('coins')}${esc(priceText(item))}</span>
        <span class="fs-11 faint">${item.LikeCount ? `${icon('heart', '', 11)} ${num(item.LikeCount)}` : item.ResourceNames ? esc(item.ResourceNames) : ''}</span>
      </div>
      <div class="goods-card__bottom">
        <span class="fs-11 faint">${item.BuyLimit ? `限购 ${item.BuyLimit}` : item.SaleCount ? `已售 ${num(item.SaleCount)}` : '官方商店'}</span>
        <span class="link-btn">详情 ${icon('chevron-right')}</span>
      </div>
    </div>
  </button>`;
}

export async function render(view, ctx) {
  const session = ctx.session();
  let tab = ctx.params.get('tab') === 'music' ? 'music' : 'goods';
  let resourceType = '';
  let customPage = 1;
  let customTotal = 0;
  let customItems = [];
  let customHasMore = true;
  let customLoading = false;
  let customObserver = null;
  let customKeyword = ctx.params.get('q') || '';
  let customLanguage = '';
  let customOrder = '1-2';

  view.innerHTML = `${pageHead({
    kicker: 'SHOP',
    title: '商店',
    desc: '浏览官方商品与社区自制谱。商品详情、价格档位、购买参数与资源列表全部来自官方接口。',
    actions: `<a class="btn btn--soft btn--sm" href="#/charts?tab=custom" data-nav="charts">${icon('disc')}谱面库</a>`,
  })}
  <div class="tabs" style="margin-bottom:14px">
    <button class="tab ${tab === 'goods' ? 'active' : ''}" data-shop-tab="goods">${icon('gift')}官方商品</button>
    <button class="tab ${tab === 'music' ? 'active' : ''}" data-shop-tab="music">${icon('wand')}自制谱商店</button>
  </div>
  <div id="shopPanel"></div>`;

  const panel = view.querySelector('#shopPanel');

  const setTab = (next) => {
    tab = next;
    view.querySelectorAll('[data-shop-tab]').forEach((b) => b.classList.toggle('active', b.dataset.shopTab === next));
    const url = new URL(location.href);
    url.hash = `#/shop?tab=${next}`;
    history.replaceState(null, '', url);
    renderTab();
  };
  view.querySelectorAll('[data-shop-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.shopTab)));

  const renderTab = () => {
    if (tab === 'music') renderMusic();
    else renderGoods();
  };

  const renderGoods = async () => {
    panel.innerHTML = `<div class="chart-toolbar">
      <select class="select" id="goodsType" style="width:160px">${RESOURCE_TYPES.map((t) => `<option value="${t.value}" ${String(resourceType) === String(t.value) ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
      <button class="btn btn--primary btn--sm" data-action="goods-load">${icon('search')}筛选</button>
      <button class="btn btn--soft btn--sm" data-action="goods-refresh">${icon('refresh')}刷新</button>
      <span class="fs-11 faint" style="margin-left:auto">实时商品数据</span>
    </div>
    <div id="goodsGrid">${loadingBlock('正在加载官方商品')}</div>`;
    const load = async () => {
      const grid = panel.querySelector('#goodsGrid');
      if (!grid) return;
      grid.innerHTML = loadingBlock('正在加载官方商品');
      const query = {};
      if (resourceType !== '') query.resourceType = resourceType;
      const res = await api.proxy('api-200762428', query).catch((err) => ({ ok: false, error: err.message }));
      if (!grid.isConnected) return;
      if (!res.ok) {
        grid.innerHTML = errorState(res.error || '商品数据暂时不可用');
        return;
      }
      const list = Array.isArray(res.data) ? res.data : [];
      if (!list.length) { grid.innerHTML = emptyState('这个分类暂时没有商品', '换一个资源类型，或稍后再来。', '', 'gift'); return; }
      grid.innerHTML = `<div class="goods-grid">${list.map(goodsCard).join('')}</div>
        <div class="fs-11 faint" style="margin-top:12px">共 ${list.length} 件商品 · ${res.elapsed || 0}ms</div>`;
      grid.querySelectorAll('[data-goods-id]').forEach((card) => card.addEventListener('click', () => {
        const item = list.find((g) => String(g.GoodsID) === card.dataset.goodsId);
        if (item) openGoodsDetail(item, ctx, load);
      }));
    };
    panel.querySelector('[data-action="goods-load"]')?.addEventListener('click', () => {
      resourceType = panel.querySelector('#goodsType').value;
      load();
    });
    panel.querySelector('#goodsType')?.addEventListener('change', () => {
      resourceType = panel.querySelector('#goodsType').value;
      load();
    });
    panel.querySelector('[data-action="goods-refresh"]')?.addEventListener('click', load);
    load();
  };

  const renderMusic = async () => {
    customObserver?.disconnect();
    customObserver = null;
    customPage = 1;
    customTotal = 0;
    customItems = [];
    customHasMore = true;
    customLoading = false;
    panel.innerHTML = `<div class="chart-toolbar">
      <div class="search-field">${icon('search')}<input class="input" id="shopMusicSearch" placeholder="搜索谱面名 / 谱师 / ID" value="${esc(customKeyword)}"></div>
      <select class="select" id="shopMusicLanguage" style="width:120px">${LANGUAGES.map((l) => `<option value="${l.value}" ${String(customLanguage) === String(l.value) ? 'selected' : ''}>${l.label}</option>`).join('')}</select>
      <select class="select" id="shopMusicOrder" style="width:150px">${ORDERS.map((o) => `<option value="${o.value}" ${o.value === customOrder ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
      <button class="btn btn--soft btn--sm" data-action="shop-music-refresh">${icon('refresh')}刷新</button>
    </div>
    <div id="shopMusicGrid">${loadingBlock('正在加载自制谱商店')}</div><div id="shopMusicSentinel"></div>`;
    const load = async (append = false) => {
      if (customLoading) return;
      customLoading = true;
      const grid = panel.querySelector('#shopMusicGrid');
      const sentinel = panel.querySelector('#shopMusicSentinel');
      if (!grid) { customLoading = false; return; }
      if (!append) grid.innerHTML = loadingBlock('正在加载自制谱商店');
      const [orderby, ordertype] = customOrder.split('-');
      const query = { page: customPage, pagesize: 24, orderby: Number(orderby) || 1, ordertype: Number(ordertype) || 2 };
      if (customKeyword) query.keyword = customKeyword;
      if (customLanguage) query.language = Number(customLanguage);
      let res;
      try {
        res = await api.proxy('api-200762619', query).catch((err) => ({ ok: false, error: err.message }));
      } finally {
        customLoading = false;
      }
      if (!grid.isConnected) return;
      if (!res.ok) { grid.innerHTML = errorState(res.error); return; }
      const list = Array.isArray(res.data?.List) ? res.data.List : [];
      const total = Number(res.data?.RecordCount) || 0;
      customTotal = total;
      customItems = append ? customItems.concat(list) : list;
      customPage += 1;
      customHasMore = customItems.length < total && list.length > 0;
      if (!customItems.length) { grid.innerHTML = emptyState('没有找到自制谱', '换一个关键词或筛选条件。', '', 'disc'); if (sentinel) sentinel.innerHTML = ''; return; }
      grid.innerHTML = `<div class="shop-song-list">${customItems.map(shopSongRow).join('')}</div><div class="fs-11 faint" style="margin-top:10px">已加载 ${num(customItems.length)} / ${num(total)} 个自制谱</div>`;
      grid.querySelectorAll('.shop-song-row').forEach((card) => {
        const open = () => openChartDetail(card.dataset.chartId, { name: card.dataset.chartName, type: 'custom' }, ctx);
        card.addEventListener('click', open);
        card.querySelector('[data-shop-buy]')?.addEventListener('click', (event) => {
          event.stopPropagation();
          open();
        });
        card.querySelector('[data-shop-preview]')?.addEventListener('click', (event) => {
          event.stopPropagation();
          openChartPreview(card.dataset.chartId, { name: card.dataset.chartName, ctx });
        });
        card.querySelector('[data-shop-fav]')?.addEventListener('click', async (event) => {
          event.stopPropagation();
          if (!ctx.requireLogin('收藏谱面需要先登录')) return;
          const btn = event.currentTarget;
          setButtonLoading(btn, true, '收藏中');
          try {
            await api.call('api-200782772', { musicId: card.dataset.chartId });
            toast('已加入收藏', 'success');
          } catch (err) {
            toast(err.message, 'error');
          } finally {
            setButtonLoading(btn, false);
          }
        });
        card.querySelector('[data-shop-rank]')?.addEventListener('click', (event) => {
          event.stopPropagation();
          const item = customItems.find((entry) => String(entry.MusicID || entry.GoodsID) === String(card.dataset.chartId));
          openRankModal(card.dataset.chartId, item || null, { name: card.dataset.chartName });
        });
      });
      if (sentinel) {
        sentinel.innerHTML = customHasMore
          ? `<div class="loading-inline"><span class="spinner"></span>继续上滑加载更多</div>`
          : `<div class="fs-11 faint" style="text-align:center;padding:16px 0">已经到底了 · 共 ${num(total)} 个自制谱</div>`;
      }
      setupObserver(sentinel);
    };
    const setupObserver = (sentinel) => {
      customObserver?.disconnect();
      if (!customHasMore || !sentinel || typeof IntersectionObserver === 'undefined') return;
      customObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load(true);
      }, { rootMargin: '420px 0px' });
      customObserver.observe(sentinel);
    };
    let timer;
    const resetAndLoad = () => {
      customObserver?.disconnect();
      customPage = 1;
      customTotal = 0;
      customItems = [];
      customHasMore = true;
      customLoading = false;
      load(false);
    };
    panel.querySelector('#shopMusicSearch')?.addEventListener('input', (event) => {
      clearTimeout(timer);
      timer = setTimeout(() => { customKeyword = event.target.value.trim(); resetAndLoad(); }, 420);
    });
    panel.querySelector('#shopMusicSearch')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { clearTimeout(timer); customKeyword = event.target.value.trim(); resetAndLoad(); }
    });
    panel.querySelector('#shopMusicLanguage')?.addEventListener('change', (event) => { customLanguage = event.target.value; resetAndLoad(); });
    panel.querySelector('#shopMusicOrder')?.addEventListener('change', (event) => { customOrder = event.target.value; resetAndLoad(); });
    panel.querySelector('[data-action="shop-music-refresh"]')?.addEventListener('click', () => resetAndLoad());
    load(false);
  };

  renderTab();
  return () => {
    customObserver?.disconnect();
    customObserver = null;
  };
}

function openGoodsDetail(item, ctx, onBought) {
  const resources = Array.isArray(item.ResourceList) ? item.ResourceList : [];
  const modal = openModal({
    title: item.GoodsName || '商品详情',
    subtitle: `GOODS ID ${item.GoodsID} · ${item.AccountItemTypeText || '金币'}`,
    size: 'wide',
    content: `<div class="stack" style="gap:16px">
      <div class="row" style="align-items:flex-start;gap:18px">
        <div style="width:150px;height:150px;border-radius:16px;background:var(--surface-3);display:grid;place-items:center;flex:none;overflow:hidden">
          ${item.PicPath ? `<img src="${esc(item.PicPath)}" alt="" style="width:100%;height:100%;object-fit:contain;padding:10px" referrerpolicy="no-referrer">` : icon('gift', '', 42)}
        </div>
        <div style="min-width:0;flex:1">
          <div class="row" style="gap:6px">${item.IsNew ? badge('NEW', 'lime', 'spark') : ''}${item.IsPurchased ? badge('已拥有', 'cyan', 'check') : ''}${item.BuyLimit ? badge(`限购 ${item.BuyLimit}`, 'amber', 'alert') : ''}</div>
          <div style="font-size:22px;font-weight:900;margin-top:6px">${esc(item.GoodsName)}</div>
          <div class="goods-card__price" style="font-size:20px;margin-top:8px">${icon('coins')}${esc(priceText(item))}</div>
          <div class="fs-11 muted" style="margin-top:6px">${esc(item.ExpireUnitTypeText || '')} ${item.LikeCount ? `· ${num(item.LikeCount)} 人喜欢` : ''} ${item.SaleCount ? `· 已售 ${num(item.SaleCount)}` : ''}</div>
        </div>
      </div>
      ${item.GoodsIntro ? `<div class="card card--tight" style="font-size:12px;line-height:1.8;color:var(--text-soft);white-space:pre-wrap">${esc(item.GoodsIntro)}</div>` : ''}
      ${resources.length ? `<div><div class="section-title" style="font-size:13px;margin-bottom:8px">${icon('layers')}包含资源</div><div class="section-grid grid-2">${resources.map((r) => `<div class="card card--tight row" style="gap:8px">${r.ResourcePath ? `<img src="${esc(r.ResourcePath)}" alt="" style="width:38px;height:38px;object-fit:contain;border-radius:8px" referrerpolicy="no-referrer">` : `<span class="avatar avatar--sm">${icon('gift', '', 14)}</span>`}<div style="min-width:0"><div class="fs-12" style="font-weight:700">${esc(r.ResourceName || '资源')}</div><div class="fs-11 faint">${esc(r.ResourceTypeText || '')} ${r.PropValue ? `× ${num(r.PropValue)}` : ''}</div></div></div>`).join('')}</div></div>` : ''}
      ${notice('商品购买会直接扣除账号资产。请在确认价格与接收者后再提交。', 'warn', 'alert')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button><button class="btn btn--primary" data-action="goods-buy">${icon('bag')}购买</button>`,
  });
  modal.footer.querySelector('[data-action="goods-buy"]')?.addEventListener('click', () => {
    openBuyGoodsForm(item, ctx, () => { modal.close(); onBought?.(); });
  });
}

function openBuyGoodsForm(item, ctx, onDone) {
  if (!ctx.requireLogin('购买商品需要先登录')) return;
  const prices = Array.isArray(item.ListPrice) ? item.ListPrice.filter((p) => p.IsEnabled !== false) : [];
  const priceOptions = prices.length ? prices.map((p) => {
    const unit = p.ExpireUnitType === 6 ? '年' : p.ExpireUnitType === 4 ? '个月' : '天';
    const value = p.ValueGold || p.ValueStarCoin || 0;
    return `<option value="${p.GoodsPriceID}" data-unit="${p.ExpireUnitType}">${esc(p.ExpireDuration)} ${unit} · ${num(value)} 金币</option>`;
  }).join('') : `<option value="-2" data-unit="6">1 年</option>`;
  const modal = openModal({
    title: '购买商品',
    subtitle: `${item.GoodsName} · 赠送或自购`,
    className: 'buy-modal',
    content: `<div class="stack">
      ${notice('接收者留空即为自己的账号购买，填写玩家 ID 则赠送给对方。购买会直接扣除账号资产。', 'warn', 'alert')}
      <div class="card card--tight"><div class="row row--between"><span class="muted">商品价格</span><span class="mono amber" style="font-size:18px;font-weight:800">${esc(priceText(item))}</span></div></div>
      <div class="form-grid">
        <div class="field field--full"><label class="field__label">购买时长</label><select class="select" id="buyGoodsPrice">${priceOptions}</select></div>
        <div class="field"><label class="field__label">数量 <span class="faint">（按天档位可改）</span></label><input class="input" id="buyGoodsAmount" value="1" inputmode="numeric"></div>
        <div class="field"><label class="field__label">赠送给谁 <span class="faint">（玩家 ID）</span></label><input class="input" id="buyGoodsReceiver" placeholder="留空 = 自己购买" inputmode="numeric"></div>
      </div>
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--danger" data-action="goods-buy-confirm">${icon('bag')}确认购买</button>`,
  });
  modal.footer.querySelector('[data-action="goods-buy-confirm"]')?.addEventListener('click', async (event) => {
    const priceEl = modal.body.querySelector('#buyGoodsPrice');
    const priceItemId = Number(priceEl.value);
    const unit = Number(priceEl.selectedOptions[0]?.dataset.unit || 0);
    let amount = Number(modal.body.querySelector('#buyGoodsAmount').value) || 1;
    if (unit === 6) amount = 2;
    else if (unit === 4) amount = 1;
    const query = {
      goodsId: item.GoodsID,
      payType: 3,
      priceItemId,
      itemType: 2,
      amount,
    };
    const receiver = modal.body.querySelector('#buyGoodsReceiver').value.trim();
    if (receiver) query.receiverId = receiver;
    const receiverText = receiver ? `赠送给玩家 ${esc(receiver)}` : '为自己购买';
    const ok = await confirmDialog({ title: '最后确认', message: `确认购买 <b>${esc(item.GoodsName)}</b>，${receiverText}？这会立即扣除账号资产。`, confirmText: '确认扣款', danger: true });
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
