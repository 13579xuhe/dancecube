import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, emptyState, errorState, loadingBlock,
  pagination, avatar, notice, sectionHead, dateText, createDropdown,
} from '../ui.js';
import { openRankModal } from './charts.js';
import { levelPillsHtml } from '../levels.js';

const LEVELS = [
  { value: 15, label: '经典 · 传奇' }, { value: 14, label: '经典 · 大师' }, { value: 13, label: '经典 · 专家' },
  { value: 12, label: '经典 · 进阶' }, { value: 11, label: '经典 · 基础' },
  { value: 105, label: '秀 · 传奇' }, { value: 104, label: '秀 · 大师' }, { value: 103, label: '秀 · 专家' },
  { value: 102, label: '秀 · 进阶' }, { value: 101, label: '秀 · 基础' },
];

const MUSIC_INDEX = [
  { value: 1, label: '最新' }, { value: 2, label: '国语' },
  { value: 3, label: '粤语' }, { value: 4, label: '韩文' }, { value: 5, label: '欧美' }, { value: 6, label: '其他' },
  { value: 100, label: '网易云' }, { value: 101, label: '尘音' },
];

const TABS = [
  { key: 'nation', label: '全国歌曲榜', icon: 'globe' },
  { key: 'song', label: '单曲排行', icon: 'disc' },
  { key: 'teamMonth', label: '战队月榜', icon: 'calendar' },
  { key: 'teamAll', label: '战队总榜', icon: 'shield' },
];

function tabsHtml(active) {
  return `<div class="tabs rank-tabs" style="margin-bottom:10px">${TABS.map((t) => `<button class="tab ${active === t.key ? 'active' : ''}" data-rank-tab="${t.key}">${icon(t.icon)}${t.label}</button>`).join('')}</div>`;
}

function loginPrompt() {
  return `<div class="card card--pad" style="padding:44px 20px">
    <div class="empty" style="padding:0">
      <div class="empty__icon">${icon('lock')}</div>
      <div class="empty__title">全国歌曲榜需要登录</div>
      <div class="empty__desc">全国歌曲榜需要登录后查看。登录即可看到每个难度的全国前几名。</div>
      <div class="empty__action"><a class="btn btn--primary" href="#/login" data-nav="login">${icon('key')}登录账号</a></div>
    </div>
  </div>`;
}

function teamRow(item, rank) {
  return `<tr>
    <td class="table__rank ${rank <= 3 ? `top${rank}` : ''}">${esc(rank)}</td>
    <td><div class="table__user">${avatar(item.Logo, item.TeamName, 'sm')}<div style="min-width:0"><a class="table__user-name link-btn" href="#/team?teamId=${encodeURIComponent(item.TeamID)}" data-nav="team">${esc(item.TeamName)}</a><div class="table__user-sub mono">TEAM ${esc(item.TeamID)}</div></div></div></td>
    <td>${badge(`Lv.${esc(item.TeamLv ?? '?')}`, 'violet', 'medal')}</td>
    <td class="table__num">${num(item.CurrentCount)} / ${num(item.MaxMember)}</td>
    <td class="table__num" style="color:var(--lime)">${num(item.TeamPointMonth ?? item.TeamPoint)}</td>
    <td class="fs-11 faint truncate" style="max-width:260px">${esc(item.Intro || '')}</td>
  </tr>`;
}

export async function render(view, ctx) {
  const session = ctx.session();
  let tab = TABS.some((t) => t.key === ctx.params.get('tab')) ? ctx.params.get('tab') : 'nation';
  let nationPage = 1;
  let nationTotal = 1;
  let nationFilter = { musicIndex: 1, keyword: '', isStrict: false };
  let teamPage = 1;
  let teamTotal = 1;

  view.innerHTML = `${tabsHtml(tab)}
  <div id="rankPanel"></div>`;

  const panel = view.querySelector('#rankPanel');

  const setTab = (next) => {
    tab = next;
    view.querySelectorAll('[data-rank-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rankTab === next));
    const url = new URL(location.href);
    url.hash = `#/rankings?tab=${next}`;
    history.replaceState(null, '', url);
    renderTab();
  };
  view.querySelectorAll('[data-rank-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.rankTab)));

  const renderTab = () => {
    if (tab === 'nation') renderNation();
    else if (tab === 'song') renderSong();
    else renderTeam(tab);
  };

  const renderNation = async () => {
    if (!session.authenticated) { panel.innerHTML = loginPrompt(); return; }
    panel.innerHTML = `<div class="rank-search-row">
      <div class="search-field">${icon('search')}<input class="input" id="nationKeyword" placeholder="搜索歌曲名 / 谱师" value="${esc(nationFilter.keyword)}"></div>
      <div class="row-slot" id="nationIndexSlot"></div>
      <label class="check rank-strict"><input type="checkbox" id="nationStrict" ${nationFilter.isStrict ? 'checked' : ''}> 专业模式</label>
      <button class="btn btn--primary btn--sm" data-action="nation-load">${icon('search')}查询</button>
    </div>
    <div id="nationList">${loadingBlock('正在加载全国歌曲榜')}</div>
    <div id="nationPager"></div>`;
    const indexPicker = createDropdown({
      options: MUSIC_INDEX,
      value: nationFilter.musicIndex,
      ariaLabel: '歌曲分类',
      onChange: (next) => { nationFilter.musicIndex = next; nationPage = 1; load(); },
    });
    panel.querySelector('#nationIndexSlot')?.appendChild(indexPicker.el);
    const load = async () => {
      const box = panel.querySelector('#nationList');
      if (!box) return;
      box.innerHTML = loadingBlock(nationFilter.isStrict ? '正在加载专业模式榜单' : '正在加载全国歌曲榜');
      const query = { page: nationPage, pagesize: 12 };
      if (nationFilter.musicIndex !== '') query.musicIndex = nationFilter.musicIndex;
      if (nationFilter.keyword) query.keyword = nationFilter.keyword;
      // 官方接口用 isStrict 区分「专业模式」；未勾选时不传，走默认普通榜
      if (nationFilter.isStrict) query.isStrict = true;
      const res = await api.proxy('api-200751003', query).catch((err) => ({ ok: false, error: err.message }));
      if (!box.isConnected) return;
      if (!res.ok) {
        box.innerHTML = errorState(res.needLogin ? '登录已过期，请重新登录' : (res.error || '无法获取全国歌曲榜'));
        return;
      }
      const list = Array.isArray(res.data?.List) ? res.data.List : [];
      const total = Number(res.data?.RecordCount) || 0;
      nationTotal = Math.max(1, Math.ceil(total / 12));
      if (!list.length) { box.innerHTML = emptyState('没有找到榜单数据', '换一个分类或关键词。', '', 'globe'); return; }
      box.innerHTML = `<div class="section-grid grid-3">${list.map((song) => {
        const levels = Array.isArray(song.MusicDataItemList) ? song.MusicDataItemList : [];
        return `<div class="card card--tight card--hover" style="cursor:pointer" data-nation-song="${esc(song.MusicID)}" data-nation-name="${esc(song.Name)}" data-nation-cover="${esc(song.Cover || '')}">
          <div class="row" style="align-items:center;gap:10px">
            ${song.Cover ? `<img src="${esc(song.Cover)}" alt="" style="width:48px;height:48px;border-radius:9px;object-fit:cover;flex:none" loading="lazy" referrerpolicy="no-referrer">` : `<span class="avatar avatar--md">${icon('disc')}</span>`}
            <div style="min-width:0;flex:1">
              <div class="truncate" style="font-weight:800;font-size:12px">${esc(song.Name || `Music ${song.MusicID}`)}</div>
              <div class="mono fs-11 faint">ID ${esc(song.MusicID)}</div>
              <div class="row" style="margin-top:4px;gap:3px">${levelPillsHtml({ MusicDataItemList: levels }, { hot: 99 })}</div>
            </div>
          </div>
        </div>`;
      }).join('')}</div>
      <div class="fs-11 faint" style="margin-top:10px">${nationFilter.isStrict ? '<b style="color:var(--lime)">专业模式</b> · ' : ''}共 ${num(total)} 首歌曲 · 第 ${nationPage} / ${nationTotal} 页</div>`;
      panel.querySelector('#nationPager').innerHTML = pagination(nationPage, nationTotal, 'nation-page');
      panel.querySelectorAll('[data-action="nation-page"]').forEach((btn) => btn.addEventListener('click', () => { nationPage = Number(btn.dataset.page); load(); }));
      panel.querySelectorAll('[data-nation-song]').forEach((card) => card.addEventListener('click', () => {
        const song = list.find((s) => String(s.MusicID) === String(card.dataset.nationSong));
        openRankModal(card.dataset.nationSong, {
          GoodsName: card.dataset.nationName,
          MusicDataItemList: song?.MusicDataItemList || [],
        }, { name: card.dataset.nationName });
      }));
    };
    const readFilter = () => {
      nationFilter.keyword = panel.querySelector('#nationKeyword')?.value.trim() || '';
      nationFilter.isStrict = Boolean(panel.querySelector('#nationStrict')?.checked);
      nationPage = 1;
    };
    panel.querySelector('[data-action="nation-load"]')?.addEventListener('click', () => { readFilter(); load(); });
    panel.querySelector('#nationKeyword')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { readFilter(); load(); } });
    panel.querySelector('#nationStrict')?.addEventListener('change', () => { readFilter(); load(); });
    load();
  };

  const renderSong = () => {
    const preset = ctx.params.get('musicId') || '11932';
    panel.innerHTML = `<div class="card card--pad" style="background:linear-gradient(120deg,var(--cyan-soft),transparent 60%)">
      <div class="row row--between">
        <div><div class="section-title" style="font-size:15px">${icon('disc')}单曲全国排行</div><div class="section-sub">任意歌曲 / 任意难度，无需登录</div></div>
        <span class="badge badge--cyan">${icon('wifi')}无需登录</span>
      </div>
      <div class="song-search-row">
        <input class="input" id="songId" inputmode="numeric" value="${esc(preset)}" placeholder="歌曲 / 谱面 ID">
        <div class="row-slot" id="songLevelSlot"></div>
        <button class="btn btn--primary btn--sm" data-action="song-load">${icon('search')}查询</button>
      </div>
      <div class="song-flags">
        <label class="check"><input type="checkbox" id="songStrict"> 专业模式</label>
        <label class="check"><input type="checkbox" id="songMachine"> 机台排行</label>
      </div>
    </div>
    <div id="songList" style="margin-top:16px"></div>`;
    const levelPicker = createDropdown({
      options: LEVELS,
      value: LEVELS[0].value,
      ariaLabel: '难度',
    });
    panel.querySelector('#songLevelSlot')?.appendChild(levelPicker.el);
    const load = async () => {
      const box = panel.querySelector('#songList');
      const musicId = panel.querySelector('#songId').value.trim();
      if (!/^\d+$/.test(musicId)) { toast('请输入数字歌曲 ID', 'warn'); return; }
      const lv = levelPicker.value;
      const machine = panel.querySelector('#songMachine').checked;
      const strict = Boolean(panel.querySelector('#songStrict')?.checked);
      box.innerHTML = loadingBlock(strict ? '正在加载专业模式排行' : '正在加载单曲排行');
      // 专业模式走官方专用接口 GetStrictRankByMusicID
      const endpoint = strict ? 'api-strict-rank' : 'api-200751285';
      const res = await api.proxy(endpoint, { musicId, lvNew: lv, machineRank: machine }).catch((err) => ({ ok: false, error: err.message }));
      if (!box.isConnected) return;
      if (!res.ok) { box.innerHTML = errorState(res.error); return; }
      const list = Array.isArray(res.data) ? res.data : [];
      if (!list.length) {
        box.innerHTML = strict
          ? emptyState('这个难度还没有专业模式成绩', '该排行只统计开启专业模式后的成绩，换一个难度或取消专业模式试试。', '', 'trophy')
          : emptyState('这个难度还没有上榜成绩', '换一个难度、歌曲 ID，或确认该谱面存在。', '', 'trophy');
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
      </tbody></table></div><div class="fs-11 faint" style="margin-top:8px">${strict ? '<b style="color:var(--lime)">专业模式</b> · ' : ''}共 ${list.length} 条成绩</div>`;
    };
    panel.querySelector('#songStrict')?.addEventListener('change', load);
    panel.querySelector('#songMachine')?.addEventListener('change', load);
    panel.querySelector('[data-action="song-load"]')?.addEventListener('click', load);
    panel.querySelector('#songId')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
    load();
  };

  const renderTeam = (which) => {
    const month = which === 'teamMonth';
    teamPage = 1;
    let teamSortKey = '';
    let teamSortDir = 1;
    panel.innerHTML = `<div class="row row--between mb-2" style="align-items:flex-end">
      <div><div class="section-title">${icon('shield')}${month ? '战队月积分榜' : '战队总积分榜'}</div><div class="section-sub">${month ? '本月实时积分 · 按战队月榜排序' : '历史累计积分 · 按战队总榜排序'}</div></div>
      <button class="btn btn--soft btn--sm" data-action="team-refresh">${icon('refresh')}刷新</button>
    </div>
    <div id="teamList">${loadingBlock('正在加载战队排行')}</div><div id="teamPager"></div>`;
    const load = async () => {
      const box = panel.querySelector('#teamList');
      box.innerHTML = loadingBlock('正在加载战队排行');
      const id = month ? 'api-200777718' : 'api-200777737';
      const res = await api.proxy(id, { page: teamPage, pagesize: 20 }).catch((err) => ({ ok: false, error: err.message }));
      if (!box.isConnected) return;
      if (!res.ok) { box.innerHTML = errorState(res.error); return; }
      const list = Array.isArray(res.data?.List) ? res.data.List : [];
      const total = Number(res.data?.RecordCount) || 0;
      teamTotal = total > 0 ? Math.max(1, Math.ceil(total / 20)) : Math.max(1, teamPage + (list.length ? 1 : 0));
      if (!list.length) { box.innerHTML = emptyState('没有战队排行数据', '暂时没有列表。', '', 'shield'); return; }
      const sortValue = (item, key) => key === 'point'
        ? Number(month ? (item.TeamPointMonth ?? item.TeamPoint) : item.TeamPoint) || 0
        : key === 'TeamName'
          ? String(item.TeamName || '')
          : Number(item[key]) || 0;
      const header = (key, label) => `<th class="th-sortable" data-team-sort="${key}">${label}${teamSortKey === key ? (teamSortDir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
      const draw = () => {
        const rows = teamSortKey
          ? [...list].sort((a, b) => {
            const av = sortValue(a, teamSortKey);
            const bv = sortValue(b, teamSortKey);
            const result = typeof av === 'string' ? av.localeCompare(bv, 'zh') : av - bv;
            return result * teamSortDir;
          })
          : list;
        box.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>#</th>${header('TeamName', '战队')}${header('TeamLv', '等级')}${header('CurrentCount', '成员')}${header('point', month ? '月积分' : '总积分')}<th>简介</th></tr></thead><tbody>
          ${rows.map((item, idx) => teamRow(item, (teamPage - 1) * 20 + idx + 1)).join('')}
        </tbody></table></div>`;
        box.querySelectorAll('[data-team-sort]').forEach((th) => th.addEventListener('click', () => {
          const key = th.dataset.teamSort;
          if (teamSortKey === key) teamSortDir *= -1;
          else { teamSortKey = key; teamSortDir = 1; }
          draw();
        }));
        panel.querySelector('#teamPager').innerHTML = pagination(teamPage, teamTotal, 'team-page');
        panel.querySelectorAll('[data-action="team-page"]').forEach((btn) => btn.addEventListener('click', () => { teamPage = Number(btn.dataset.page); load(); }));
      };
      draw();
    };
    panel.querySelector('[data-action="team-refresh"]')?.addEventListener('click', load);
    load();
  };

  renderTab();
  return () => {};
}
