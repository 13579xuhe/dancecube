import { api } from '../api.js';
import {
  esc, icon, avatar, num, pct, badge, toast, emptyState, errorState,
  loadingBlock, sectionHead, dateText, relativeTime, levelPills,
  openModal, confirmDialog, setButtonLoading, copyText, notice, img,
} from '../ui.js';
import { levelPillsHtml } from '../levels.js';
import { lineChart } from '../chart.js';
import { followButtonHtml, dmButtonHtml, bindSocialButtons, relation as socialRelation, setFollowState } from '../social.js';

const TABS = [
  { key: 'overview', label: '资料', icon: 'user' },
  { key: 'bag', label: '背包', icon: 'bag' },
  { key: 'records', label: '记录', icon: 'chart' },
  { key: 'power', label: '战力', icon: 'zap' },
  { key: 'offset', label: '偏移', icon: 'sliders' },
  { key: 'favorites', label: '收藏', icon: 'heart' },
  { key: 'settings', label: '设置', icon: 'settings' },
];
const COVER_CACHE = new Map();
const SUIT_CACHE = new Map();
let BAG_MUSIC_CACHE = [];
let MUSIC_SELECT_CACHE = [];

const RESOURCE_TYPES = [
  { value: 1, label: 'VIP' }, { value: 2, label: '金币' }, { value: 3, label: '点券' },
  { value: 4, label: '队徽' }, { value: 5, label: '光标速度' }, { value: 6, label: '光标' },
  { value: 7, label: '皮肤' }, { value: 8, label: '头像框' }, { value: 9, label: '歌曲' },
  { value: 10, label: '谱面' }, { value: 11, label: '衍生品' }, { value: 12, label: '称号' },
  { value: 13, label: '奖励歌曲' }, { value: 14, label: '高级通行证' }, { value: 15, label: '扩展屏皮肤' },
  { value: 16, label: '判定字体' }, { value: 17, label: '碎片' }, { value: 18, label: '抽奖次数' },
  { value: 19, label: '边框' }, { value: 20, label: '滑条' }, { value: 21, label: '星券' },
  { value: 22, label: '宝箱' }, { value: 23, label: '角色' },
];

const MUSIC_INDEX = [
  { value: 1, label: '最新' }, { value: 2, label: '国语' }, { value: 3, label: '粤语' },
  { value: 4, label: '韩文' }, { value: 5, label: '欧美' }, { value: 6, label: '其他' },
];

async function tryCall(id, query = {}) {
  try {
    return { ok: true, data: await api.call(id, query) };
  } catch (err) {
    return { ok: false, error: err.message, needLogin: Boolean(err.needLogin), code: err.code, status: err.status };
  }
}

function sexText(value) {
  if (Number(value) === 1) return '男';
  if (Number(value) === 2) return '女';
  return '保密';
}

function percentText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  if (n > 1000) return `${(n / 100).toFixed(2)}%`;
  return `${n.toFixed(2)}%`;
}

function heroHtml(profile, session, equippedTitle = '') {
  const user = profile;
  const own = String(user.UserID) === String(session.user?.id);
  const frame = user.HeadimgBoxPath || user.HeadimgBox || (own ? session.user?.headimgBox : '');
  return `<div class="player-hero">
    <div class="player-hero__bg">${user.HeadimgURL ? `<img src="${esc(user.HeadimgURL)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
    <div class="player-hero__inner">
      <span class="avatar-frame avatar-frame--lg">
        ${avatar(user.HeadimgURL, user.UserName, 'lg', frame ? '' : 'avatar--ring')}
        ${frame ? `<img class="avatar-frame__img" src="${esc(frame)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      </span>
      <div class="player-hero__info">
        <div class="player-hero__name-row">
          <div class="player-hero__name">${esc(user.UserName || '未命名玩家')}</div>
          <div class="player-hero__badges">
            ${badge(own ? '我的档案' : '玩家档案', 'lime', own ? 'user-check' : 'user')}
            ${!own ? '<span id="playerRelationBadge"></span>' : ''}
            ${user.TeamName ? `<span class="badge badge--cyan">${icon('shield')}${esc(user.TeamName)}</span>` : ''}
            ${user.IsVIP ? badge('VIP', 'amber', 'star') : ''}
            ${user.IsPrivate ? badge('隐私账号', 'violet', 'lock') : ''}
            ${user.DeleteStatus ? badge('已注销', 'red', 'alert') : ''}
          </div>
        </div>
        <div class="player-hero__meta">
          <span class="mono fs-11 muted player-hero__uid">UID ${esc(user.UserID)}</span>
          ${equippedTitle ? `<span class="badge badge--cyan player-title-badge">${icon('medal', '', 11)}${esc(equippedTitle)}</span>` : ''}
          ${user.CityName ? `<span class="fs-11 muted player-hero__location">${icon('pin', '', 12)}<span>${esc(user.CityName)}</span></span>` : ''}
          <span class="fs-11 muted player-hero__sex">${esc(sexText(user.Sex))}</span>
          ${user.GameLevName ? badge(user.GameLevName, 'violet', 'medal') : ''}
        </div>
      </div>
      <div class="player-hero__actions">
        ${!own ? `${followButtonHtml(user.UserID, { name: user.UserName, avatar: user.HeadimgURL })}${dmButtonHtml(user.UserID)}` : ''}
        <button class="btn btn--ghost btn--sm" data-action="player-copy">${icon('copy')}复制 ID</button>
        <button class="btn btn--soft btn--sm" data-action="player-refresh">${icon('refresh')}刷新</button>
        ${user.TeamID ? `<a class="btn btn--soft btn--sm" href="#/team?teamId=${encodeURIComponent(user.TeamID)}" data-nav="team">${icon('shield')}战队</a>` : ''}
      </div>
    </div>
  </div>`;
}

function statCards(profile, account = null, own = true) {
  const items = [
    { label: '战力值', value: num(profile.LvRatio), icon: 'zap', color: 'var(--lime)' },
    { label: '积分', value: num(profile.MusicScore), icon: 'disc', color: 'var(--cyan)' },
    { label: '全国排名', value: profile.RankNation ? `#${num(profile.RankNation)}` : '未上榜', icon: 'trophy', color: 'var(--amber)' },
    { label: '全连率', value: percentText(profile.ComboPercent), icon: 'check', color: 'var(--green)' },
    { label: '金币', value: num(account?.Gold ?? profile.Coins), icon: 'coins', color: 'var(--amber)' },
    { label: '最高光标速度', value: num(profile.MaxCursorSpeed), icon: 'sliders', color: 'var(--violet)' },
  ];
  const shown = own ? items : items.filter((item) => item.label !== '战力值');
  return `<div class="player-stats">${shown.map((item) => `<div class="player-stat">
    <div class="player-stat__label row" style="gap:5px">${icon(item.icon, '', 12)}${esc(item.label)}</div>
    <div class="player-stat__value" style="color:${item.color}">${esc(item.value)}</div>
  </div>`).join('')}</div>`;
}

function tabsHtml(active, own = true) {
  const tabs = own ? TABS : TABS.filter((tab) => tab.key === 'overview');
  return `<div class="tabbar" role="tablist">${tabs.map((tab) => `<button class="tabbar__item ${active === tab.key ? 'active' : ''}" data-action="player-tab" data-tab="${tab.key}" role="tab">${icon(tab.icon)}${esc(tab.label)}</button>`).join('')}</div>`;
}

function infoCell(label, value) {
  return `<div class="info-cell"><div class="info-cell__label">${esc(label)}</div><div class="info-cell__value">${value}</div></div>`;
}

function profileDetails(profile) {
  const qm = profile.QuanMinLevels || {};
  const rows = [
    ['玩家 ID', `<span class="mono">${esc(profile.UserID)}</span>`],
    ['昵称', esc(profile.UserName)],
    ['性别', esc(sexText(profile.Sex))],
    ['地区', esc(profile.CityName || '—')],
    ['战队', profile.TeamName ? `<a class="link-btn" href="#/team?teamId=${encodeURIComponent(profile.TeamID)}" data-nav="team">${esc(profile.TeamName)}</a>` : '未加入'],
    ['段位', esc(profile.GameLevName || (profile.GameLev ? `Lv.${profile.GameLev}` : '—'))],
    ['积分排名', profile.RankNation ? `#${num(profile.RankNation)}` : '未上榜'],
    ['全连率', percentText(profile.ComboPercent)],
    ['历史全明星胜场', num(profile.WinTimes)],
    ['当前光标速度', num(profile.MusicSpeed)],
    ['其他光标速度', esc(profile.OtherCursorSpeed || '—')],
    ['静音状态', profile.IsMuted ? '<span class="red">已静音</span>' : '正常'],
    ['称号 ID', num(profile.TitleID)],
    ['头像框', profile.HeadimgBoxPath ? '已装备' : '无'],
    ['严格模式', profile.StrictMode ? '开启' : '关闭'],
    ['镜像模式', profile.MirrorMode ? `开启（${esc(profile.MirrorModeVal)}）` : '关闭'],
    ['隐私等级', num(profile.PrivacyLevel)],
    ['账号状态', profile.IsInBlackList ? '<span class="red">黑名单</span>' : profile.DeleteStatus ? '<span class="red">已注销</span>' : '<span class="lime">正常</span>'],
  ];
  return `<div class="info-grid info-grid--compact">${rows.map(([k, v]) => infoCell(k, v)).join('')}</div>
    ${qm.Current || qm.Last || qm.First ? `<div class="card card--pad" style="margin-top:10px">
      <div class="section-title" style="font-size:13px">${icon('medal')}全明星等级</div>
      <div class="section-grid grid-3 allstar-grid" style="margin-top:8px">
        ${[['当前赛季', qm.Current], ['上赛季', qm.Last], ['首个赛季', qm.First]].map(([label, item]) => `<div class="stat-card allstar-card">
          <span class="stat-card__label">${esc(label)}</span>
          <span class="stat-card__num">${esc(item?.MatchName || '—')} · ${esc(item?.LevelGrade ?? '—')} 级</span>
          <span class="stat-card__foot">${item?.LevelPoint != null ? `积分 ${num(item.LevelPoint)}` : ''}</span>
        </div>`).join('')}
      </div>
    </div>` : ''}`;
}

async function renderOverview(profile, session, accountInfo = null) {
  const own = String(profile.UserID) === String(session.user?.id);
  const parts = [profileDetails(profile)];
  if (own) {
    const account = accountInfo ? { ok: true, data: accountInfo } : await tryCall('api-200750313', { userId: profile.UserID });
    if (account.ok) {
      const a = account.data || {};
      parts.push(`<div class="section">${sectionHead('账户资产', '金币、星券与战队金币', '', 'coins')}
        <div class="section-grid grid-4 account-grid">
          ${[['金币', a.Gold, 'coins', 'var(--amber)'], ['星券', a.StarCoin, 'star', 'var(--violet)'], ['点券 / 票券', a.Ticket, 'token', 'var(--cyan)'], ['战队金币', a.TeamGold, 'shield', 'var(--lime)']].map(([label, value, ic, color]) => `<div class="stat-card account-card">
            <div class="stat-card__top"><span class="stat-card__label">${label}</span><span class="stat-card__icon" style="color:${color}">${icon(ic)}</span></div>
            <div class="stat-card__num">${num(value)}</div>
          </div>`).join('')}
        </div>
      </div>`);
    }
    const resources = await tryCall('api-200734061', { resourceType: 6 });
    if (resources.ok && Array.isArray(resources.data) && resources.data.length) {
      const activeBag = await tryCall('api-200751501');
      const activeIds = new Set(
        activeBag.ok && Array.isArray(activeBag.data)
          ? activeBag.data.filter((item) => item.IsActive).map((item) => String(item.ResourceID))
          : [],
      );
      resources.data.forEach((item) => { item.IsActive = activeIds.has(String(item.ResourceID)); });
      parts.push(`<div class="section">${sectionHead('光标资源', '已解锁的光标资源', `<span class="badge badge--cyan">${resources.data.length} 件</span>`, 'layers')}
        <div class="resource-grid resource-grid--compact">${resources.data.slice(0, 8).map(resourceCard).join('')}</div>
      </div>`);
    }
  } else {
    parts.push(`<div class="section">${notice('账户、背包、收藏、偏移等数据只能读取当前登录账号。这里展示的是公开资料。', '', 'lock')}</div>`);
  }
  return parts.join('');
}

function resourceCard(item) {
  const canUse = !item.IsActive && item.ResourceID;
  return `<div class="resource-item">
    ${item.ResourcePath ? `<img class="resource-item__img" src="${esc(item.ResourcePath)}" alt="${esc(item.ResourceName)}" loading="lazy" referrerpolicy="no-referrer">` : `<div class="resource-item__img" style="display:grid;place-items:center">${icon('layers')}</div>`}
    <div class="resource-item__name">${esc(item.ResourceName || '未命名资源')}</div>
    <div class="resource-item__meta">${esc(item.ResourceTypeText || '')}</div>
    ${item.IsActive
      ? `<button class="btn btn--xs btn--soft resource-use-active" style="width:100%;margin-top:6px" disabled>${icon('check')}正在使用</button>`
      : canUse
        ? `<button class="btn btn--xs btn--soft" style="width:100%;margin-top:6px" data-action="use-resource" data-id="${esc(item.ResourceID)}" data-name="${esc(item.ResourceName || '')}">${icon('check')}使用</button>`
        : ''}
  </div>`;
}

async function renderBag(profile, session) {
  if (String(profile.UserID) !== String(session.user?.id)) {
    return emptyState('背包属于私有数据', '背包只能读取当前登录账号。', `<a class="btn btn--primary btn--sm" href="#/player" data-nav="player">返回我的档案</a>`, 'lock');
  }
  const [bag, suits] = await Promise.all([tryCall('api-200751501'), tryCall('api-200782479')]);
  if (!bag.ok) return errorState(bag.error, '重新加载', 'player-tab-reload');
  const items = Array.isArray(bag.data) ? bag.data : [];
  const bagMusic = await tryCall('api-200734641', { page: 1, pagesize: 100 });
  let myMusic = bagMusic.ok && Array.isArray(bagMusic.data?.List) ? bagMusic.data.List : [];
  const musicTotal = Number(bagMusic.data?.RecordCount) || 0;
  if (bagMusic.ok && myMusic.length < musicTotal) {
    for (let page = 2; page <= 10 && myMusic.length < musicTotal; page += 1) {
      const more = await tryCall('api-200734641', { page, pagesize: 100 });
      if (!more.ok || !Array.isArray(more.data?.List) || !more.data.List.length) break;
      myMusic = myMusic.concat(more.data.List);
    }
  }
  const groups = new Map();
  for (const item of items) {
    const key = item.ResourceTypeText || '其他';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const selectRes = await tryCall('api-user-music-select-list');
  MUSIC_SELECT_CACHE = selectRes.ok && Array.isArray(selectRes.data) ? selectRes.data : [];
  const selectMap = new Map(MUSIC_SELECT_CACHE.map((item) => [String(item.MusicID), item.Selected === true]));
  myMusic.forEach((music) => {
    const id = String(music.LocalID || music.ResourceID);
    if (selectMap.has(id)) music.Selected = selectMap.get(id);
  });
  const suitList = suits.ok && Array.isArray(suits.data) ? suits.data : [];
  suitList.forEach((suit) => SUIT_CACHE.set(String(suit.ResourceSuitID || suit.Name), suit));
  BAG_MUSIC_CACHE = myMusic;
  const titles = items.filter((item) => Number(item.ResourceType) === 12 || item.ResourceTypeText === '称号');
  return `<div class="section-grid grid-4 bag-summary">
    <div class="stat-card"><span class="stat-card__label">背包物品</span><span class="stat-card__num">${num(items.length)}</span></div>
    <div class="stat-card"><span class="stat-card__label">使用中</span><span class="stat-card__num">${num(items.filter((i) => i.IsActive).length)}</span></div>
    <div class="stat-card"><span class="stat-card__label">套装</span><span class="stat-card__num">${num(suitList.length)}</span></div>
    <div class="stat-card"><span class="stat-card__label">称号</span><span class="stat-card__num">${num(titles.length)}</span></div>
  </div>
  ${suitList.length ? `<div class="section">${sectionHead('套装', '拥有任意道具即点亮', '', 'layers')}
    <div class="bag-grid">${suitList.map((suit) => {
      const resources = Array.isArray(suit.ListResource) ? suit.ListResource : [];
      const ownedResources = resources.filter((item) => item.HasOwned === true || Number(item.UserResourceID) > 0);
      const owned = ownedResources.length > 0;
      return `<div class="bag-card ${owned ? '' : 'bag-card--locked'}" data-action="suit-open" data-suit-id="${esc(suit.ResourceSuitID || suit.Name)}">
        ${suit.PicPath ? `<img class="bag-card__img" src="${esc(suit.PicPath)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="bag-card__img">${icon('layers')}</div>`}
        <div class="bag-card__name">${esc(suit.Name || '未命名套装')}</div>
        <div class="bag-card__meta">${owned ? `已获得 ${ownedResources.length}/${resources.length}` : '未获得'}</div>
      </div>`;
    }).join('')}</div>
  </div>` : ''}
  ${myMusic.length ? `<div class="section">${sectionHead('自制谱', '全部已拥有谱面', `<span class="badge badge--cyan">${myMusic.length} 张</span>`, 'wand')}
    <div class="bag-music-search"><input class="input" id="bagMusicSearch" placeholder="搜索自制谱名 / ID"></div>
    <div class="bag-grid bag-music-grid">${myMusic.map((music) => {
      const id = music.LocalID || music.ResourceID;
      const selected = music.Selected !== false;
      music.Selected = selected;
      return `<div class="bag-card bag-card--music" data-action="bag-renew" data-id="${esc(id)}" data-name="${esc(music.ResourceName || '自制谱')}" data-search="${esc(`${music.ResourceName || ''} ${id}`.toLowerCase())}">
      ${music.ResourcePath ? `<img class="bag-card__img" src="${esc(music.ResourcePath)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="bag-card__img">${icon('disc')}</div>`}
      <div class="bag-card__name">${esc(music.ResourceName || '自制谱')}</div>
      <div class="bag-card__meta">${esc(music.RemainDaysText || '永久')}</div>
      <button class="bag-card__toggle ${selected ? 'is-on' : ''}" data-action="bag-toggle" data-id="${esc(id)}" data-selected="${selected ? '1' : '0'}">${selected ? '取消显示' : '显示在机台'}</button>
    </div>`;
    }).join('')}</div>
  </div>` : ''}
  ${titles.length ? `<div class="section">${sectionHead('称号', `${titles.length} 个`, '', 'medal')}
    <div class="bag-grid">${titles.map((title) => `<button class="bag-card title-card ${title.IsActive ? 'bag-card--active' : ''}" data-action="use-resource" data-id="${esc(title.ResourceID)}" data-name="${esc(title.ResourceName || '称号')}">
      ${title.ResourcePath ? `<img class="bag-card__img" src="${esc(title.ResourcePath)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="bag-card__img">${icon('medal')}</div>`}
      <div class="bag-card__name">${esc(title.ResourceName || '称号')}</div>
      <div class="bag-card__meta">${title.IsActive ? '使用中' : '点击使用'}</div>
    </button>`).join('')}</div>
  </div>` : ''}`;
}

function recentPlayRow(item) {
  const pctVal = Number(item.PlayerPercent);
  return `<div class="record-row">
    <div style="min-width:0">
      <div class="record-row__name">${esc(item.MusicName || `Music ${item.MusicID}`)}</div>
      <div class="record-row__sub">${esc(item.RecordTime || '')} · Lv.${esc(item.MusicLev ?? item.MusicLevOld ?? '?')} · ${esc(item.MachineID || '')}</div>
    </div>
    <div class="record-row__score">${num(item.PlayerScore)}</div>
    <div class="record-row__pct">${Number.isFinite(pctVal) ? `${(pctVal / 100).toFixed(2)}%` : '—'}</div>
    <div class="record-row__rank">COMBO ${num(item.ComboCount)}</div>
  </div>`;
}

function recordMusicCard(item) {
  const list = Array.isArray(item.ItemRankList) ? item.ItemRankList : [];
  return `<div class="card card--tight">
    <div class="row row--between" style="align-items:flex-start">
      <div style="min-width:0">
        <div style="font-size:13px;font-weight:800" class="truncate">${esc(item.Name || `Music ${item.MusicID}`)}</div>
        <div class="fs-11 faint mono">ID ${esc(item.MusicID)} · ${esc(item.OwnerType === 1 ? '官方谱面' : '自制谱面')}</div>
      </div>
      ${badge(`Best ${num(Math.max(0, ...list.map((l) => Number(l.PlayerScore) || 0)))}`, 'lime', 'star')}
    </div>
    <div class="table-wrap" style="margin-top:10px">
      <table class="table" style="min-width:0">
        <thead><tr><th>难度</th><th>分数</th><th>准确率</th><th>Miss</th><th>排名</th></tr></thead>
        <tbody>${list.map((l) => `<tr>
          <td><span class="level-pill">Lv.${esc(l.MusicLevOld ?? l.MusicLev ?? '?')}</span></td>
          <td class="table__num">${num(l.PlayerScore)}</td>
          <td class="table__pct">${Number.isFinite(Number(l.PlayerPercent)) ? `${(Number(l.PlayerPercent) / 100).toFixed(2)}%` : '—'}</td>
          <td class="table__num">${num(l.PlayerMiss)}</td>
          <td class="table__num">${l.MusicRank ? `#${num(l.MusicRank)}` : '—'}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
  </div>`;
}

function recordPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 100 ? n / 100 : n;
}

function recordCompactRow(item) {
  const percent = recordPercent(item.PlayerPercent);
  const miss = Number(item.PlayerMiss) || 0;
  const ap = percent != null && percent >= 100 && miss === 0;
  const fc = !ap && miss === 0;
  return `<div class="record-compact">
    <div class="record-compact__cover">${item.Cover ? `<img src="${esc(item.Cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('disc')}</div>
    <div class="record-compact__main">
      <div class="record-compact__name">${esc(item.MusicName || `Music ${item.MusicID}`)}</div>
      <div class="record-compact__sub">Lv.${esc(item.MusicLev ?? item.MusicLevOld ?? '?')} · ${esc(item.RecordTime || '')}</div>
    </div>
    <div class="record-compact__pct">${percent != null ? `${percent.toFixed(2)}%` : '—'}</div>
    <div class="record-compact__badges">
      ${ap ? badge('AP', 'lime', 'star') : fc ? badge('FC', 'cyan', 'check') : ''}
      <span class="mono fs-11 faint">${num(item.PlayerScore)}</span>
    </div>
  </div>`;
}

let COVER_LIBRARY_PROMISE = null;
async function getCoverLibrary() {
  if (!COVER_LIBRARY_PROMISE) {
    COVER_LIBRARY_PROMISE = api.covers().catch(() => null);
  }
  return COVER_LIBRARY_PROMISE;
}

async function fetchCoverMap(ids) {
  const map = new Map();
  const unique = [...new Set(ids.map((id) => String(id || '')).filter(Boolean))];
  const library = await getCoverLibrary();
  const localCovers = library?.covers || {};
  unique.forEach((id) => {
    const cover = localCovers[id];
    if (cover) {
      COVER_CACHE.set(id, cover);
      map.set(id, cover);
    }
  });
  const queue = unique.filter((id) => !map.has(id) && !COVER_CACHE.has(id)).slice(0, 30);
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      const res = await tryCall('api-200762373', { musicId: id }).catch(() => ({ ok: false }));
      if (res.ok && res.data?.PicPath) {
        COVER_CACHE.set(id, res.data.PicPath);
        map.set(id, res.data.PicPath);
        api.saveCovers({ [id]: res.data.PicPath }).catch(() => {});
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  unique.forEach((id) => { if (COVER_CACHE.has(id)) map.set(id, COVER_CACHE.get(id)); });
  return map;
}

async function renderRecords(profile, session) {
  const own = String(profile.UserID) === String(session.user?.id);
  const [recent, snapshot, ranks] = await Promise.all([
    own ? tryCall('api-200750094') : Promise.resolve({ ok: false }),
    own ? tryCall('api-200749995') : Promise.resolve({ ok: false }),
    tryCall('api-200749911', { userId: profile.UserID }),
  ]);
  const recentList = recent.ok && Array.isArray(recent.data) ? recent.data : [];
  const snapshotList = snapshot.ok && Array.isArray(snapshot.data) ? snapshot.data : [];
  const rankList = ranks.ok && Array.isArray(ranks.data) ? ranks.data : [];
  const apRows = [];
  for (const music of rankList) {
    for (const level of (music.ItemRankList || [])) {
      const percent = recordPercent(level.PlayerPercent);
      if (percent != null && percent >= 100 && Number(level.PlayerMiss) === 0) {
        apRows.push({ ...level, MusicName: music.Name, MusicID: music.MusicID, Cover: music.Cover });
      }
    }
  }
  const coverMap = await fetchCoverMap([...recentList.map((i) => i.MusicID), ...apRows.map((i) => i.MusicID)]);
  recentList.forEach((item) => { if (!item.Cover) item.Cover = coverMap.get(String(item.MusicID)) || ''; });
  apRows.forEach((item) => { if (!item.Cover) item.Cover = coverMap.get(String(item.MusicID)) || ''; });
  return `<div class="record-tabs">
      <button class="tab active" data-record-view="recent">最近游玩</button>
      <button class="tab" data-record-view="ap">AP 歌曲</button>
      <button class="tab" data-record-view="shots">游玩截图</button>
    </div>
    <div id="recordRecent">
      ${recentList.length ? `<div class="card card--tight">${recentList.slice(0, 30).map(recordCompactRow).join('')}</div>` : emptyState('还没有最近游玩记录', '去机台打一首歌，这里就会亮起来。', '', 'clock')}
    </div>
    <div id="recordAP" hidden>
      ${apRows.length ? `<div class="card card--tight">${apRows.slice(0, 30).map(recordCompactRow).join('')}</div>` : emptyState('还没有 AP 歌曲', '满分且 0 Miss 的成绩会出现在这里。', '', 'star')}
    </div>
    <div id="recordShots" hidden>
      ${snapshotList.length ? `<div class="snapshot-grid">${snapshotList.map((snap) => `<div class="snapshot-card" data-action="snapshot-open" data-url="${esc(snap.Url)}" data-name="${esc(snap.MusicName || '成绩截图')}">
        <img src="${esc(snap.Url)}" alt="${esc(snap.MusicName || '成绩截图')}" loading="lazy" referrerpolicy="no-referrer">
        <div class="snapshot-card__meta"><div class="snapshot-card__name">${esc(snap.MusicName || `Music ${snap.MusicID}`)}</div><div class="snapshot-card__time">${esc(dateText(snap.AddTime, true))} · Lv.${esc(snap.MusicLev ?? '?')}</div></div>
      </div>`).join('')}</div>` : emptyState('还没有成绩截图', '机台生成截图后会出现在这里。', '', 'eye')}
    </div>`;
}

async function renderPower(profile, session) {
  const res = await tryCall('api-200750709', { userId: profile.UserID });
  if (!res.ok) return errorState(res.needLogin ? '登录后才能查看历史战力' : res.error, '重新加载', 'player-tab-reload');
  const list = Array.isArray(res.data) ? res.data : [];
  if (!list.length) return emptyState('暂无历史战力', '官方暂时没有返回战力变化记录。', '', 'zap');
  const sorted = [...list].sort((a, b) => new Date(String(a.LogTime).replace(' ', 'T')) - new Date(String(b.LogTime).replace(' ', 'T')));
  const values = sorted.map((i) => Number(i.LvRatio) || 0);
  const current = values[values.length - 1];
  const first = values[0];
  const delta = current - first;
  const points = sorted.map((i) => ({ label: dateText(i.LogTime), value: i.LvRatio }));
  return `<div class="section-grid grid-4 power-stats">
    <div class="stat-card"><span class="stat-card__label">当前战力</span><span class="stat-card__num">${num(current)}</span></div>
    <div class="stat-card"><span class="stat-card__label">历史最高</span><span class="stat-card__num">${num(Math.max(...values))}</span></div>
    <div class="stat-card"><span class="stat-card__label">区间变化</span><span class="stat-card__num" style="color:${delta >= 0 ? 'var(--green)' : 'var(--red)'}">${delta >= 0 ? '+' : ''}${num(delta)}</span></div>
    <div class="stat-card"><span class="stat-card__label">记录条数</span><span class="stat-card__num">${num(list.length)}</span></div>
  </div>
  <div class="card card--pad" style="margin-top:10px">
    <div class="section-title" style="font-size:13px;margin-bottom:6px">${icon('chart')}战力趋势</div>
    ${lineChart(points, { height: 180, valueFormat: (v) => num(v) })}
  </div>
  <div class="section">${sectionHead('历史明细', '最近 5 条 · 可展开', '', 'list')}
    ${(() => {
      const rows = sorted.slice(-30).reverse();
      const rowsHtml = (items) => `<div class="table-wrap"><table class="table"><thead><tr><th>时间</th><th>战力</th><th>变化</th></tr></thead><tbody>${items.map((item, idx, arr) => {
        const prev = arr[idx + 1];
        const diff = prev ? Number(item.LvRatio) - Number(prev.LvRatio) : 0;
        return `<tr><td>${esc(dateText(item.LogTime, true))}</td><td class="table__num">${num(item.LvRatio)}</td><td class="table__num" style="color:${diff > 0 ? 'var(--green)' : diff < 0 ? 'var(--red)' : 'var(--faint)'}">${diff > 0 ? '+' : ''}${diff || '—'}</td></tr>`;
      }).join('')}</tbody></table></div>`;
      return rowsHtml(rows.slice(0, 5)) + (rows.length > 5 ? `<details class="fold"><summary>展开其余 ${rows.length - 5} 条</summary>${rowsHtml(rows.slice(5))}</details>` : '');
    })()}
  </div>`;
}

async function renderOffset(profile, session) {
  if (String(profile.UserID) !== String(session.user?.id)) {
    return emptyState('偏移配置是私有数据', '偏移只能读取当前登录账号。', `<a class="btn btn--primary btn--sm" href="#/player" data-nav="player">返回我的档案</a>`, 'lock');
  }
  return `<div class="card card--tight">
    <div class="offset-toolbar">
      <select class="select" id="offsetIndex"><option value="0">最新</option>${MUSIC_INDEX.map((m) => `<option value="${m.value}">${m.label}</option>`).join('')}</select>
      <input class="input" id="offsetKeyword" placeholder="搜索歌曲">
      <button class="btn btn--primary btn--sm" data-action="offset-load">${icon('search')}查询</button>
    </div>
    <div id="offsetList">${loadingBlock('正在加载偏移配置')}</div>
  </div>`;
}

async function loadOffsets(view) {
  const box = view.querySelector('#offsetList');
  if (!box) return;
  box.innerHTML = loadingBlock('正在加载偏移配置');
  const query = { musicIndex: view.querySelector('#offsetIndex')?.value || 0 };
  const keyword = view.querySelector('#offsetKeyword')?.value.trim();
  if (keyword) query.keyword = keyword;
  const res = await tryCall('api-200750553', query);
  if (!view.isConnected) return;
  if (!res.ok) { box.innerHTML = errorState(res.error); return; }
  const list = Array.isArray(res.data) ? res.data : [];
  if (!list.length) { box.innerHTML = emptyState('没有找到歌曲偏移', '换一个分类或关键词。', '', 'sliders'); return; }
  const coverMap = await fetchCoverMap(list.map((item) => item.MusicID));
  list.forEach((item) => { if (!item.Cover) item.Cover = coverMap.get(String(item.MusicID)) || ''; });
  box.innerHTML = `<div class="offset-list">${list.map((item) => `<div class="offset-row">
    <div class="offset-row__cover">${item.Cover ? `<img src="${esc(item.Cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('music')}</div>
    <div class="offset-row__main"><div class="offset-row__name">${esc(item.Name || `Music ${item.MusicID}`)}</div><div class="offset-row__sub mono">ID ${esc(item.MusicID)} · 分类 ${num(item.Index)}</div></div>
    <div class="offset-row__val" style="color:${Number(item.ValOffset) === 0 ? 'var(--muted)' : 'var(--lime)'}">${Number(item.ValOffset) > 0 ? '+' : ''}${esc(item.ValOffset)}</div>
    ${item.IsFavorite ? badge('已收藏', 'pink', 'heart') : ''}
  </div>`).join('')}</div><div class="fs-11 faint" style="margin-top:6px">共 ${list.length} 首歌曲</div>`;
}

async function renderFavorites(profile, session) {
  if (String(profile.UserID) !== String(session.user?.id)) {
    return emptyState('收藏是私有数据', '收藏只能读取当前登录账号。', `<a class="btn btn--primary btn--sm" href="#/player" data-nav="player">返回我的档案</a>`, 'lock');
  }
  return `<div class="card card--tight">
    <div class="fav-toolbar">
      <div class="section-title" style="font-size:13px">${icon('heart')}我的收藏</div>
      <input class="input" id="favSearch" placeholder="歌名或歌曲 ID">
      <button class="btn btn--primary btn--sm" data-action="fav-search">${icon('search')}搜索</button>
    </div>
    <div id="favCandidates"></div>
    <div id="favoritesList">${loadingBlock('正在加载收藏')}</div>
  </div>`;
}

async function loadFavorites(view) {
  const box = view.querySelector('#favoritesList');
  if (!box) return;
  box.innerHTML = loadingBlock('正在加载收藏');
  const res = await tryCall('api-200782733');
  if (!view.isConnected) return;
  if (!res.ok) { box.innerHTML = errorState(res.error); return; }
  const list = Array.isArray(res.data) ? res.data : [];
  if (!list.length) { box.innerHTML = emptyState('还没有收藏乐曲', '在上方搜索歌名或歌曲 ID 添加收藏。', '', 'heart'); return; }
  const enriched = await Promise.all(list.slice(0, 30).map(async (item) => {
    const detail = await tryCall('api-200762373', { musicId: item.MusicID }).catch(() => ({ ok: false }));
    return { ...item, detail: detail.ok ? detail.data : null };
  }));
  const coverMap = await fetchCoverMap(list.map((item) => item.MusicID));
  if (!view.isConnected) return;
  const renderRow = (item) => {
    const detail = item.detail || {};
    const name = detail.GoodsName || item.Name || `Music ${item.MusicID}`;
    const cover = detail.PicPath || item.Cover || coverMap.get(String(item.MusicID)) || '';
    return `<div class="fav-row">
      <div class="fav-row__cover">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('disc')}</div>
      <div class="fav-row__main">
        <div class="fav-row__name">${esc(name)}</div>
        <div class="fav-row__sub mono">ID ${esc(item.MusicID)}</div>
        <div class="row" style="margin-top:3px;gap:3px">${levelPillsHtml(detail.LevelList ? detail : { MusicDataItemList: detail.MusicDataItemList || [] })}</div>
      </div>
      <button class="btn btn--xs btn--danger" data-action="fav-del" data-id="${esc(item.MusicID)}">${icon('trash')}</button>
    </div>`;
  };
  const custom = enriched.filter((i) => i.detail?.GoodsID);
  const official = enriched.filter((i) => !i.detail?.GoodsID);
  box.innerHTML = `${custom.length ? `<div class="fav-group-title">自制谱</div><div class="fav-list">${custom.map(renderRow).join('')}</div>` : ''}
    ${official.length ? `<div class="fav-group-title">官方谱面</div><div class="fav-list">${official.map(renderRow).join('')}</div>` : ''}`;
}

async function searchFavorites(view) {
  const input = view.querySelector('#favSearch');
  const box = view.querySelector('#favCandidates');
  const value = input?.value.trim();
  if (!value) { box.innerHTML = ''; return; }
  box.innerHTML = loadingBlock('正在搜索歌曲');
  let items = [];
  if (/^\d+$/.test(value)) {
    const res = await tryCall('api-200762373', { musicId: value });
    if (res.ok && res.data) items = [res.data];
  } else {
    const res = await tryCall('api-200762619', { keyword: value, page: 1, pagesize: 8 });
    if (res.ok) items = Array.isArray(res.data?.List) ? res.data.List : [];
  }
  if (!view.isConnected) return;
  if (!items.length) { box.innerHTML = `<div class="fs-11 faint">没有找到匹配歌曲</div>`; return; }
  box.innerHTML = `<div class="fav-candidates">${items.map((item) => {
    const id = item.MusicID || item.GoodsID;
    const name = item.GoodsName || item.Name || `Music ${id}`;
    const cover = item.PicPath || item.Cover || '';
    return `<div class="fav-row">
      <div class="fav-row__cover">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('disc')}</div>
      <div class="fav-row__main"><div class="fav-row__name">${esc(name)}</div><div class="fav-row__sub mono">ID ${esc(id)}</div>
        <div class="row" style="margin-top:3px;gap:3px">${levelPillsHtml(item)}</div></div>
      <button class="btn btn--primary btn--xs" data-action="fav-add-id" data-id="${esc(id)}">${icon('heart')}收藏</button>
    </div>`;
  }).join('')}</div>`;
}

async function openRenewModal(item, ctx, onDone) {
  if (!ctx.requireLogin('续费自制谱需要先登录')) return;
  const musicId = item.dataset.id;
  const name = item.dataset.name || '该自制谱';
  const info = await tryCall('api-200762373', { musicId });
  if (!info.ok || !info.data) { toast('没有找到该自制谱的商品信息', 'warn'); return; }
  const detail = info.data;
  const goodsId = detail.GoodsID || detail.GoodsId;
  if (!goodsId) { toast('该谱面暂未上架，无法续费', 'warn'); return; }
  const price = detail.PriceSale ?? detail.PriceOrigin;
  const ok = await confirmDialog({
    title: '续费自制谱',
    message: `是否为 <b>${esc(name)}</b> 购买 <b>1 年</b>？<br><span class="faint">商品 ID ${esc(goodsId)}${price != null ? ` · ${esc(price)}` : ''}</span><br>确认后将按官方一年档位直接购买。`,
    confirmText: '是，购买一年',
  });
  if (!ok) return;
  const yearPrice = (detail.ListPrice || []).find((priceItem) => Number(priceItem.GoodsPriceID) === -2 || Number(priceItem.ExpireUnitType) === 6);
  const priceItemId = yearPrice?.GoodsPriceID ?? -2;
  const buy = (amount) => api.call('api-200737444', {
    goodsId,
    payType: 3,
    amount,
    priceItemId,
    itemType: 2,
  });
  try {
    try {
      await buy(2);
    } catch (firstError) {
      const message = firstError?.data?.Message || firstError?.data?.message || firstError?.message || '';
      const retryWithOne = /参数|数量|价格|price|amount/i.test(message) || Number(firstError?.status) === 400;
      if (!retryWithOne) throw firstError;
      await buy(1);
    }
    toast('续费成功，已购买 1 年', 'success');
    onDone?.();
  } catch (err) {
    const detailMessage = err?.data?.Message || err?.data?.message || err?.message || '官方购买接口返回异常';
    openModal({
      title: '续费失败',
      subtitle: '官方购买接口未完成扣款',
      content: `<div class="stack"><div class="notice notice--warn">${icon('alert')}<div>${esc(detailMessage)}</div></div><div class="fs-11 faint">商品 ID：${esc(goodsId)} · 价格档位：${esc(priceItemId)} · 数量：2（失败后已尝试 1）</div></div>`,
      footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
    });
  }
}

function bindGameSettings(view) {
  const errorText = (err) => err?.data?.Message || err?.data?.message || err?.message || '设置同步失败';
  view.querySelectorAll('[data-base-setting]').forEach((el) => {
    el.addEventListener('change', async () => {
      const payload = {
        resultPush: 'true',
        resultPushPic1: '1',
        resultPushPic2: '1',
        resultPushPic3: '1',
      };
      view.querySelectorAll('[data-base-setting]').forEach((item) => {
        const key = item.dataset.baseSetting === 'OffsetAutoAdjust' ? 'offsetAutoAdjust' : item.dataset.baseSetting;
        payload[key] = item.value;
      });
      el.disabled = true;
      try {
        await api.call('api-user-change-setting', payload);
        toast('设置已同步', 'success');
      } catch (err) {
        toast(errorText(err), 'error', 5000);
      } finally {
        el.disabled = false;
      }
    });
  });
  view.querySelectorAll('[data-advanced-setting]').forEach((el) => {
    el.addEventListener('change', async () => {
      el.disabled = true;
      try {
        await api.call('api-user-change-setting-new', {
          paramType: el.dataset.advancedSetting,
          value: el.value,
        });
        toast('设置已同步', 'success');
      } catch (err) {
        toast(errorText(err), 'error', 5000);
      } finally {
        el.disabled = false;
      }
    });
  });
  view.querySelectorAll('[data-speed-setting]').forEach((el) => {
    el.addEventListener('change', async () => {
      el.disabled = true;
      try {
        if (el.dataset.speedSetting === 'outer') {
          await api.call('api-user-change-speed', { speed: String(Math.round(Number(el.value) * 1000)) });
        } else {
          await api.call('api-user-change-setting-new', {
            paramType: el.dataset.speedSetting,
            value: String(Math.round(Number(el.value) * 1000)),
          });
        }
        toast('速度已同步', 'success');
      } catch (err) {
        toast(errorText(err), 'error', 5000);
      } finally {
        el.disabled = false;
      }
    });
  });
}

function gameSettingsForm(profile) {
  const speeds = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  const parseSpeed = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return 8.5;
    if (n >= 1000) return n / 1000;
    if (n >= 10) return n / 10;
    return n;
  };
  const param = (type) => profile.ParamValues?.find((item) => Number(item.ParamType) === Number(type))?.Value;
  const opts = (items, current) => items.map(([value, label]) => `<option value="${value}" ${String(current) === String(value) ? 'selected' : ''}>${label}</option>`).join('');
  const speedOpts = (current) => {
    const selected = Number(parseSpeed(current).toFixed(1));
    const list = speeds.includes(selected) ? speeds : [...speeds, selected].sort((a, b) => a - b);
    return list.map((value) => `<option value="${value}" ${value === selected ? 'selected' : ''}>${value}</option>`).join('');
  };
  const row = (label, control, note = '') => `<div class="game-setting-row"><div class="game-setting-label">${label}${note ? `<small>${note}</small>` : ''}</div>${control}</div>`;
  const select = (attr, options, cls = '') => `<select class="select game-setting-select ${cls}" ${attr}>${options}</select>`;
  const base = (key, items, current) => select(`data-base-setting="${key}"`, opts(items, current));
  const adv = (type, items, current) => select(`data-advanced-setting="${type}"`, opts(items, current));
  const speed = (type, current) => select(`data-speed-setting="${type}"`, speedOpts(current));
  const volume = (type, value) => select(`data-advanced-setting="${type}"`, opts(Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), Number(value) || 10));

  return `<div class="card card--tight game-settings">
    <div class="section-title" style="font-size:13px">${icon('sliders')}游戏设置</div>
    <div class="game-settings-list">
      <details class="settings-acc" open>
        <summary>音符速度</summary>
        <div class="settings-acc__body">
          ${row('长条样式', adv(26, [[0, 'SHOW 长条'], [1, '经典长条']], param(26) ?? 0))}
          ${row('外圈音符', speed('outer', profile.MusicSpeed))}
          ${row('内圈音符', speed('13', param(13)))}
          ${row('滑条音符', speed('20', param(20)))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>背景提示</summary>
        <div class="settings-acc__body">
          ${row('背景亮度', base('Brightness', [[0, '不显示 MV'], [1, '1（最暗）'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '全黑'], [7, '分区']], profile.Brightness ?? 1))}
          ${row('判定提示', base('JudgeTip', [[true, '开'], [false, '关']], Boolean(profile.JudgeTip)))}
          ${row('屏幕提示', base('TipsType', [[0, '连击数'], [1, '完成度'], [2, '关闭'], [3, '距离历史记录']], profile.TipsType ?? 0))}
          ${row('对方完成度', adv(31, [[1, '开'], [0, '关']], param(31) ?? 1))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>玩法设置</summary>
        <div class="settings-acc__body">
          ${row('判定难度', base('StrictMode', [[0, '正常'], [1, '专业'], [2, '休闲']], profile.StrictMode ?? 0))}
          ${row('生存模式', adv(4, [[0, '关'], [1, '开']], param(4) ?? 0))}
          ${row('镜像模式', base('MirrorModeVal', [[0, '关闭'], [1, '左右'], [2, '上下'], [3, '旋转']], profile.MirrorModeVal ?? 0))}
          ${row('音符隐藏', adv(3, [[0, '关闭'], [1, '前隐'], [2, '后隐'], [3, '全隐']], param(3) ?? 0))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>音量设置</summary>
        <div class="settings-acc__body">
          ${row('耳机音量', volume(11, param(11)), '1–10')}
          ${row('KEY 音音量', volume(14, param(14)), '1–10')}
          ${row('KEY 音开关', adv(15, [[1, '全部开启'], [0, '关闭'], [2, '仅内屏']], param(15) ?? 1))}
          ${row('KEY 音类型', adv(34, [[1, '类型一'], [2, '类型二'], [3, '类型三'], [4, '类型四'], [5, '类型五'], [6, '类型六'], [7, '类型七']], param(34) ?? 1))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>特效设置</summary>
        <div class="settings-acc__body">
          ${row('滑条亮度', adv(16, [[2, '高'], [1, '中'], [0, '低']], param(16) ?? 2))}
          ${row('特效亮度', adv(17, [[2, '高'], [1, '中'], [0, '低']], param(17) ?? 2))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>其它设置</summary>
        <div class="settings-acc__body">
          ${row('全局偏移量', adv(18, Array.from({ length: 11 }, (_, i) => [i, String(i)]), param(18) ?? 5), '0–10')}
          ${row('自动偏移量', base('OffsetAutoAdjust', [[true, '开'], [false, '关']], Boolean(profile.OffsetAutoAdjust)))}
          ${row('防误触', adv(19, [[0, '关'], [1, '开']], param(19) ?? 0))}
          ${row('隐私设置', base('PrivacyLevel', [[1, '公开'], [2, '战队内公开'], [3, '保密']], profile.PrivacyLevel ?? 1))}
          ${row('顶部段位信息框', adv(54, [[1, '开'], [0, '关']], param(54) ?? 1))}
          ${row('自制谱自动使用', adv(61, [[1, '开'], [0, '关']], param(61) ?? 1))}
        </div>
      </details>
      <details class="settings-acc">
        <summary>读谱辅助</summary>
        <div class="settings-acc__body">
          ${row('读谱引导', adv(24, [[1, '开'], [0, '关']], param(24) ?? 1))}
          ${row('内圈提示', adv(38, [[1, '开'], [0, '关']], param(38) ?? 1))}
        </div>
      </details>
    </div>
  </div>`;
}

function openSuitModal(suit) {
  const resources = Array.isArray(suit?.ListResource) ? suit.ListResource : [];
  const owned = resources.filter((item) => item.HasOwned === true || Number(item.UserResourceID) > 0);
  const modal = openModal({
    title: suit?.Name || '套装详情',
    subtitle: `已获得 ${owned.length} / ${resources.length} 件道具`,
    className: 'suit-modal',
    content: owned.length
      ? `<div class="suit-items">${owned.map((item) => `<div class="suit-item">
          ${item.ResourcePath ? `<img src="${esc(item.ResourcePath)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="suit-item__icon">${icon('layers')}</div>`}
          <div class="suit-item__name">${esc(item.ResourceTypeText || '道具')}</div>
        </div>`).join('')}</div>`
      : emptyState('还没有该套装道具', '拥有套装内任意一个道具后，套装图标会点亮。', '', 'layers'),
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });
  modal.el?.classList.add('suit-modal');
}

function settingsForm(profile) {
  return `<div class="card card--tight">
    <div class="section-title" style="font-size:13px">${icon('edit')}账号资料</div>
    <form id="settingsForm" style="margin-top:10px" class="stack">
      <div class="row" style="gap:10px;align-items:center">
        <span class="avatar-frame">
          ${avatar(profile.HeadimgURL, profile.UserName, 'md', profile.HeadimgBoxPath ? '' : 'avatar--ring')}
          ${profile.HeadimgBoxPath ? `<img class="avatar-frame__img" src="${esc(profile.HeadimgBoxPath)}" alt="" referrerpolicy="no-referrer">` : ''}
        </span>
        <div style="min-width:0;flex:1"><div style="font-weight:800;font-size:12.5px">${esc(profile.UserName)}</div><div class="fs-11 muted mono">UID ${esc(profile.UserID)}</div></div>
        <label class="btn btn--soft btn--sm" for="setAvatarFile">${icon('image')}上传头像</label>
        <input type="file" id="setAvatarFile" accept="image/*" hidden>
      </div>
      <div id="setAvatarPreview" class="fs-11 faint">选择本地图片后会预览，保存时提交。</div>
      <div class="form-grid settings-grid">
        <div class="field"><label class="field__label" for="setName">昵称 <span class="req">*</span></label><input class="input" id="setName" maxlength="24" value="${esc(profile.UserName || '')}" required></div>
        <div class="field"><label class="field__label" for="setSex">性别</label><select class="select" id="setSex"><option value="1" ${Number(profile.Sex) === 1 ? 'selected' : ''}>男</option><option value="2" ${Number(profile.Sex) === 2 ? 'selected' : ''}>女</option></select></div>
        <div class="field"><label class="field__label" for="setCity">地区</label><input class="input" id="setCity" value="${esc(profile.CityName || '')}" placeholder="例如 上海浦东新区"></div>
        <div class="field"><label class="field__label" for="setAvatar">头像 URL</label><input class="input" id="setAvatar" value="${esc(profile.HeadimgURL || '')}" placeholder="https://..."></div>
      </div>
      <div class="row row--end"><button class="btn btn--primary" type="submit" data-action="settings-save">${icon('check')}保存资料</button></div>
    </form>
  </div>${gameSettingsForm(profile)}`;
}

export async function render(view, ctx) {
  const session = ctx.session();
  let userId = (ctx.params.get('userId') || '').trim();
  if (!userId && session.authenticated && session.user?.id) userId = String(session.user.id);
  let activeTab = TABS.some((t) => t.key === ctx.params.get('tab')) ? ctx.params.get('tab') : 'overview';
  let profile = null;
  let accountInfo = null;
  let equippedTitle = '';
  let tabToken = 0;

  view.innerHTML = `<div id="playerRoot"></div>`;
  const root = view.querySelector('#playerRoot');

  if (!userId) {
    root.innerHTML = emptyState(
      '尚未打开玩家档案',
      session.authenticated ? '顶部搜索栏可以查找玩家，或从排行榜、战队成员中打开档案。' : '登录后即可查看自己的档案。',
      session.authenticated ? `<a class="btn btn--primary" href="#/player" data-nav="player">${icon('user')}查看我的档案</a>` : `<a class="btn btn--primary" href="#/login" data-nav="login">${icon('key')}登录账号</a>`,
      'user',
    );
    return;
  }

  const loadProfile = async () => {
    root.innerHTML = `<div class="loading-block"><div class="skeleton" style="height:220px;border-radius:28px"></div><div class="skeleton" style="height:110px;border-radius:20px"></div><div class="skeleton" style="height:300px;border-radius:20px"></div></div>`;
    const res = await tryCall('api-200731379', { userId, getNationRank: true });
    if (!view.isConnected) return;
    if (!res.ok) {
      root.innerHTML = `<div class="empty" style="padding:56px 20px">
        <div class="empty__icon">${icon(res.needLogin ? 'lock' : 'alert')}</div>
        <div class="empty__title">${res.needLogin ? '需要登录后查询玩家资料' : '没有找到这位玩家'}</div>
        <div class="empty__desc">${esc(res.error || '请确认玩家 ID 是否正确。')}</div>
        <div class="empty__action">${res.needLogin ? `<a class="btn btn--primary" href="#/login" data-nav="login">${icon('key')}登录</a>` : `<button class="btn btn--soft" data-action="player-refresh">${icon('refresh')}重试</button>`}</div>
      </div>`;
      root.querySelector('[data-action="player-refresh"]')?.addEventListener('click', loadProfile);
      return;
    }
    profile = res.data;
    if (!profile || typeof profile !== 'object') {
      root.innerHTML = emptyState('没有找到玩家资料', '可能该账号已注销或 ID 不存在。', '', 'user');
      return;
    }
    accountInfo = null;
    if (String(profile.UserID) === String(session.user?.id)) {
      const [account, bag] = await Promise.all([
        tryCall('api-200750313', { userId: profile.UserID }),
        tryCall('api-200751501'),
      ]);
      if (account.ok) accountInfo = account.data || null;
      if (bag.ok && Array.isArray(bag.data)) {
        const activeTitle = bag.data.find((item) => Number(item.ResourceType) === 12 && item.IsActive)
          || bag.data.find((item) => Number(item.ResourceType) === 12 && String(item.ResourceID) === String(profile.TitleID));
        equippedTitle = activeTitle?.ResourceName || '';
      }
    }
    renderProfile();
  };

  const renderProfile = () => {
    const own = String(profile.UserID) === String(session.user?.id);
    if (!TABS.some((t) => t.key === activeTab)) activeTab = 'overview';
    if (!own && activeTab !== 'overview') activeTab = 'overview';
    root.innerHTML = `${heroHtml(profile, session, equippedTitle)}
      ${statCards(profile, accountInfo, own)}
      ${tabsHtml(activeTab, own)}
      <div id="playerTabBody"></div>`;
    bindProfileEvents();
    loadTab(activeTab);
  };

  const bindProfileEvents = () => {
    view.querySelector('[data-action="player-copy"]')?.addEventListener('click', () => copyText(profile.UserID, '玩家 ID 已复制'));
    view.querySelector('[data-action="player-refresh"]')?.addEventListener('click', loadProfile);
    const own = String(profile.UserID) === String(session.user?.id);
    if (!own) {
      const socialRoot = view.querySelector('.player-hero');
      bindSocialButtons(socialRoot, {
        requireLogin: ctx.requireLogin,
        onChanged: (_userId, rel) => setPlayerRelation(rel),
      });
      socialRelation(profile.UserID)
        .then((rel) => {
          const follow = view.querySelector('.player-hero [data-action="social-follow"]');
          if (follow && follow.dataset.socialTouched !== '1') setFollowState(follow, Boolean(rel.following));
          setPlayerRelation(rel);
        })
        .catch(() => { /* 未登录或网络异常时保持默认 */ });
    }
    view.querySelectorAll('[data-action="player-tab"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.tab;
        if (next === activeTab) return;
        activeTab = next;
        const url = new URL(location.href);
        url.hash = `#/player?userId=${encodeURIComponent(userId)}&tab=${next}`;
        history.replaceState(null, '', url);
        view.querySelectorAll('[data-action="player-tab"]').forEach((b) => b.classList.toggle('active', b.dataset.tab === next));
        loadTab(next);
      });
    });
  };

  const setPlayerRelation = (rel) => {
    const box = view.querySelector('#playerRelationBadge');
    if (!box) return;
    if (rel?.mutual) box.innerHTML = badge('互相关注', 'lime', 'users');
    else if (rel?.followedBy) box.innerHTML = badge('关注了你', 'cyan', 'user');
    else box.innerHTML = '';
  };

  const loadTab = async (tab) => {
    const body = view.querySelector('#playerTabBody');
    if (!body) return;
    const token = ++tabToken;
    body.innerHTML = loadingBlock('正在读取官方数据');
    let html = '';
    try {
      if (tab === 'overview') html = await renderOverview(profile, session, accountInfo);
      else if (tab === 'bag') html = await renderBag(profile, session);
      else if (tab === 'records') html = await renderRecords(profile, session);
      else if (tab === 'power') html = await renderPower(profile, session);
      else if (tab === 'offset') html = await renderOffset(profile, session);
      else if (tab === 'favorites') html = await renderFavorites(profile, session);
      else if (tab === 'settings') html = settingsForm(profile);
    } catch (err) {
      html = errorState(err.message, '重新加载', 'player-tab-reload');
    }
    if (token !== tabToken || !view.isConnected) return;
    body.innerHTML = html;
    bindTab(tab);
  };

  const bindTab = (tab) => {
    if (tab === 'bag') {
      const summary = view.querySelector('.bag-summary');
      const sections = [...view.querySelectorAll('.section')].filter((section) => section.querySelector('.section-title'));
      if (summary && sections.length) {
        const tabs = document.createElement('div');
        tabs.className = 'record-tabs bag-tabs';
        tabs.innerHTML = sections.map((section, index) => {
          const title = section.querySelector('.section-title')?.textContent.trim() || `分类 ${index + 1}`;
          const count = section.querySelectorAll('.bag-card').length;
          return `<button class="tab ${index === 0 ? 'active' : ''}" data-bag-index="${index}">${esc(title)} ${count}</button>`;
        }).join('');
        summary.after(tabs);
        sections.forEach((section, index) => { section.hidden = index !== 0; });
        tabs.querySelectorAll('[data-bag-index]').forEach((btn) => btn.addEventListener('click', () => {
          const index = Number(btn.dataset.bagIndex);
          tabs.querySelectorAll('[data-bag-index]').forEach((b) => b.classList.toggle('active', b === btn));
          sections.forEach((section, i) => { section.hidden = i !== index; });
        }));
      }
      view.querySelector('#bagMusicSearch')?.addEventListener('input', (event) => {
        const keyword = event.target.value.trim().toLowerCase();
        view.querySelectorAll('.bag-card--music').forEach((card) => {
          card.hidden = Boolean(keyword) && !String(card.dataset.search || '').includes(keyword);
        });
      });
    }
    if (tab === 'records') {
      const tabs = view.querySelectorAll('[data-record-view]');
      const panes = { recent: view.querySelector('#recordRecent'), ap: view.querySelector('#recordAP'), shots: view.querySelector('#recordShots') };
      tabs.forEach((btn) => btn.addEventListener('click', () => {
        tabs.forEach((b) => b.classList.toggle('active', b === btn));
        Object.entries(panes).forEach(([key, pane]) => { if (pane) pane.hidden = key !== btn.dataset.recordView; });
      }));
      view.querySelectorAll('[data-action="snapshot-open"]').forEach((el) => el.addEventListener('click', () => {
        const url = el.dataset.url;
        openModal({
          title: el.dataset.name || '成绩截图',
          subtitle: '官方成绩截图',
          size: 'wide',
          content: `<img src="${esc(url)}" alt="成绩截图" style="width:100%;border-radius:12px" referrerpolicy="no-referrer">`,
          footer: `<a class="btn btn--primary btn--sm" href="${api.download(url, `${el.dataset.name || '成绩截图'}.jpg`)}" target="_blank" rel="noopener">${icon('download')}下载原图</a>`,
        });
      }));
    }
    if (tab === 'offset') {
      loadOffsets(view);
      view.querySelector('[data-action="offset-load"]')?.addEventListener('click', () => loadOffsets(view));
      view.querySelector('#offsetKeyword')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') loadOffsets(view); });
    }
    if (tab === 'favorites') {
      loadFavorites(view);
      view.querySelector('[data-action="fav-search"]')?.addEventListener('click', () => searchFavorites(view));
      view.querySelector('#favSearch')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') searchFavorites(view); });
      if (!view.dataset.favBound) {
        view.dataset.favBound = '1';
        view.addEventListener('click', async (event) => {
        const add = event.target.closest('[data-action="fav-add-id"]');
        if (add) {
          setButtonLoading(add, true, '收藏中');
          try {
            await api.call('api-200782772', { musicId: add.dataset.id });
            toast('已收藏', 'success');
            view.querySelector('#favCandidates').innerHTML = '';
            loadFavorites(view);
          } catch (err) { toast(err.message, 'error'); setButtonLoading(add, false); }
          return;
        }
        const del = event.target.closest('[data-action="fav-del"]');
        if (del) {
          const ok = await confirmDialog({ title: '移除收藏', message: `确定取消收藏歌曲 ${del.dataset.id} 吗？`, confirmText: '移除', danger: true });
          if (!ok) return;
          try {
            await api.call('api-200782788', { musicId: del.dataset.id });
            toast('已移除收藏', 'success');
            loadFavorites(view);
          } catch (err) { toast(err.message, 'error'); }
        }
        });
      }
    }
    if (tab === 'settings') bindSettings();
  };

  const bindSettings = () => {
    let avatarData = '';
    const file = view.querySelector('#setAvatarFile');
    file?.addEventListener('change', () => {
      const picked = file.files?.[0];
      if (!picked) return;
      const reader = new FileReader();
      reader.onload = () => {
        avatarData = String(reader.result || '');
        const preview = view.querySelector('#setAvatarPreview');
        if (preview) preview.innerHTML = `<img src="${avatarData}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:10px;margin-right:6px">本地图片已选择，保存时提交`;
      };
      reader.readAsDataURL(picked);
    });
    const formEl = view.querySelector('#settingsForm');
    formEl?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = view.querySelector('#setName').value.trim();
      const city = view.querySelector('#setCity').value.trim();
      const avatarUrl = avatarData || view.querySelector('#setAvatar').value.trim();
      const sex = Number(view.querySelector('#setSex').value);
      if (!name) { toast('昵称不能为空', 'warn'); return; }
      if (!city) { toast('地区不能为空', 'warn'); return; }
      if (!avatarUrl) { toast('请上传头像或填写头像 URL', 'warn'); return; }
      if (!/^(https?:\/\/|data:image\/)/.test(avatarUrl)) { toast('头像必须是图片地址', 'warn'); return; }
      const ok = await confirmDialog({
        title: '确认修改官方资料',
        message: `将把昵称修改为 <b>${esc(name)}</b>，地区 <b>${esc(city)}</b>。该操作会直接写入官方账号。`,
        confirmText: '确认保存',
      });
      if (!ok) return;
      const btn = view.querySelector('[data-action="settings-save"]');
      setButtonLoading(btn, true, '保存中');
      try {
        await api.call('api-200782624', { userId: profile.UserID }, {
          HeadimgURL: avatarUrl,
          UserName: name,
          Sex: sex,
          CityName: city,
        });
        toast('资料已更新', 'success');
        await loadProfile();
        await ctx.refreshSession();
      } catch (err) {
        toast(err.message, 'error', 5000);
      } finally {
        setButtonLoading(btn, false);
      }
    });
    bindGameSettings(view);
  };

  if (!view.dataset.playerActionsBound) {
    view.dataset.playerActionsBound = '1';
    view.addEventListener('click', async (event) => {
    const toggleBtn = event.target.closest('[data-action="bag-toggle"]');
    if (toggleBtn) {
      event.preventDefault();
      event.stopPropagation();
      const nowSelected = toggleBtn.dataset.selected === '1';
      const targetSelected = !nowSelected;
      const music = BAG_MUSIC_CACHE.find((item) => String(item.LocalID || item.ResourceID) === String(toggleBtn.dataset.id));
      if (!music) return;
      const selectEntry = MUSIC_SELECT_CACHE.find((item) => String(item.MusicID) === String(toggleBtn.dataset.id));
      const selectedCount = (MUSIC_SELECT_CACHE.length ? MUSIC_SELECT_CACHE : BAG_MUSIC_CACHE)
        .filter((item) => item.Selected !== false).length;
      if (targetSelected && selectedCount >= 100) {
        toast('机台显示已达上限（100 个）', 'warn');
        return;
      }
      const apply = (selected) => {
        music.Selected = selected;
        if (selectEntry) selectEntry.Selected = selected;
        toggleBtn.dataset.selected = selected ? '1' : '0';
        toggleBtn.classList.toggle('is-on', selected);
        toggleBtn.textContent = selected ? '取消显示' : '显示在机台';
      };
      apply(targetSelected);
      const selectedIds = [...new Set((MUSIC_SELECT_CACHE.length ? MUSIC_SELECT_CACHE : BAG_MUSIC_CACHE)
        .filter((item) => item.Selected !== false)
        .map((item) => Number(item.MusicID || item.LocalID || item.ResourceID))
        .filter((id) => Number.isFinite(id) && id > 0))];
      toggleBtn.disabled = true;
      try {
        await api.call('api-user-save-music-selection', {}, selectedIds);
        toast(`已${targetSelected ? '开启' : '关闭'}机台显示（${selectedIds.length}/100）`, 'success');
      } catch (err) {
        apply(nowSelected);
        toast(err?.data?.Message || err?.data?.message || err.message, 'error', 5000);
      } finally {
        toggleBtn.disabled = false;
      }
      return;
    }
    const suitBtn = event.target.closest('[data-action="suit-open"]');
    if (suitBtn) {
      const suit = SUIT_CACHE.get(String(suitBtn.dataset.suitId));
      if (suit) openSuitModal(suit);
      return;
    }
    const renewBtn = event.target.closest('[data-action="bag-renew"]');
    if (renewBtn) {
      await openRenewModal(renewBtn, ctx, () => loadTab('bag'));
      return;
    }
    const useBtn = event.target.closest('[data-action="use-resource"]');
    if (!useBtn) return;
    event.preventDefault();
    if (!ctx.requireLogin('使用物品需要先登录')) return;
    const ok = await confirmDialog({
      title: '使用物品',
      message: `确认使用 <b>${esc(useBtn.dataset.name || '该物品')}</b>？物品效果会立即生效。`,
      confirmText: '确认使用',
    });
    if (!ok) return;
    setButtonLoading(useBtn, true, '使用中');
    try {
      await api.call('api-200783040', { resourceId: useBtn.dataset.id });
      toast('物品已使用', 'success');
      loadTab(activeTab);
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(useBtn, false);
    }
    });
  }

  view.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="player-tab-reload"]')) loadTab(activeTab);
  });

  await loadProfile();
  return () => { tabToken += 1; };
}
