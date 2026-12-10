import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, pageHead, emptyState, errorState, loadingBlock,
  avatar, openModal, confirmDialog, setButtonLoading, notice, dateText, sectionHead,
  jsonView, pagination,
} from '../ui.js';

const MEMBER_TABS = [
  { key: 'members', label: '成员', icon: 'users' },
  { key: 'contribution', label: '贡献', icon: 'coins' },
  { key: 'account', label: '账户明细', icon: 'database' },
  { key: 'level', label: '战队等级', icon: 'medal' },
];

async function tryCall(id, query = {}) {
  try {
    return { ok: true, data: await api.call(id, query) };
  } catch (err) {
    return { ok: false, error: err.message, needLogin: Boolean(err.needLogin) };
  }
}

function teamLogo(logo, name) {
  return logo
    ? `<img src="${esc(logo)}" alt="${esc(name)}" style="width:96px;height:96px;object-fit:cover;border-radius:22px;border:1px solid var(--line-strong);box-shadow:var(--shadow)" referrerpolicy="no-referrer">`
    : `<div class="avatar avatar--xl" style="border-radius:22px">${icon('shield', '', 34)}</div>`;
}

function teamHero(info, session) {
  const own = String(info.TeamID) === String(session.user?.teamId);
  return `<div class="player-hero team-hero">
    <div class="player-hero__bg">${info.Logo ? `<img src="${esc(info.Logo)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
    <div class="player-hero__inner team-hero__inner">
      ${teamLogo(info.Logo, info.TeamName)}
      <div class="player-hero__info">
        <div class="row" style="gap:6px;margin-bottom:5px">
          ${badge('战队', 'violet', 'shield')}
          ${own ? badge('我的战队', 'lime', 'user-check') : ''}
          ${info.IsBelong ? badge('已加入', 'lime', 'check') : info.IsRequesting ? badge('审核中', 'amber', 'clock') : ''}
          ${info.TeamRank ? badge(`排名 #${info.TeamRank}`, 'amber', 'trophy') : ''}
        </div>
        <div class="team-name-row">
          <div class="player-hero__name">${esc(info.TeamName || '未命名战队')}</div>
          <span class="badge badge--cyan team-level-badge">${icon('medal')}Lv.${esc(info.TeamLv ?? '?')}</span>
        </div>
        <div class="player-hero__meta">
          <span class="mono fs-11 muted">TEAM ${esc(info.TeamID)}</span>
          <span class="fs-11 muted">${icon('users', '', 12)} ${num(info.CurrentCount)} / ${num(info.MaxMember)}</span>
          <span class="fs-11 muted">${icon('calendar', '', 12)} 创建于 ${esc(dateText(info.AddTime))}</span>
        </div>
      </div>
      <div class="player-hero__actions">
        <button class="btn btn--ghost btn--sm" data-action="team-copy">${icon('copy')}复制 ID</button>
        <button class="btn btn--soft btn--sm" data-action="team-refresh">${icon('refresh')}刷新</button>
        <button class="btn btn--primary btn--sm" data-action="team-donate">${icon('coins')}捐献金币</button>
      </div>
    </div>
  </div>`;
}

export async function render(view, ctx) {
  const session = ctx.session();
  let teamId = (ctx.params.get('teamId') || '').trim() || (session.user?.teamId ? String(session.user.teamId) : '');
  let activeTab = MEMBER_TABS.some((t) => t.key === ctx.params.get('tab')) ? ctx.params.get('tab') : 'members';
  let info = null;
  let levelInfo = null;
  let tabToken = 0;

  view.innerHTML = `${pageHead({
    kicker: 'TEAM CENTER',
    title: '战队中心',
    desc: '查看战队资料、等级、成员贡献与账户明细，向战队捐献金币。',
    actions: `<a class="btn btn--soft btn--sm" href="#/rankings?tab=teamMonth" data-nav="rankings">${icon('trophy')}战队排行</a>`,
  })}
  <div id="teamRoot"></div>`;
  const root = view.querySelector('#teamRoot');

  if (!teamId) {
    root.innerHTML = emptyState('搜索战队开始', '在顶部搜索栏输入战队 ID 或战队名称，即可查看战队资料。', `<a class="btn btn--primary" href="#/rankings?tab=teamMonth" data-nav="rankings">${icon('trophy')}查看战队榜</a>`, 'shield');
    return;
  }

  if (!session.authenticated) {
    root.innerHTML = emptyState('战队中心需要登录', '登录后可以查看战队资料、成员、贡献与账户明细。', `<a class="btn btn--primary" href="#/login" data-nav="login">${icon('key')}登录账号</a>`, 'lock');
    return;
  }

  const load = async () => {
    root.innerHTML = `<div class="loading-block"><div class="skeleton" style="height:220px;border-radius:28px"></div><div class="skeleton" style="height:300px;border-radius:20px"></div></div>`;
    const [infoRes, levelRes] = await Promise.all([
      tryCall('api-200774486', { teamId }),
      tryCall('api-200777518', { teamId }),
    ]);
    if (!view.isConnected) return;
    if (!infoRes.ok) {
      root.innerHTML = emptyState('无法获取战队资料', infoRes.needLogin ? '登录已过期，请重新登录。' : infoRes.error, '', 'shield');
      return;
    }
    info = infoRes.data;
    const levelData = levelRes.ok ? levelRes.data : null;
    levelInfo = Array.isArray(levelData) ? levelData[0] : levelData;
    renderTeam();
  };

  const renderTeam = () => {
    root.innerHTML = `${teamHero(info, session)}
      <div class="section-grid grid-4 team-stats" style="margin-top:14px">
        <div class="stat-card"><span class="stat-card__label">战队总积分</span><span class="stat-card__num">${num(info.TeamPoint)}</span><span class="stat-card__foot">历史累计</span></div>
        <div class="stat-card"><span class="stat-card__label">战队金币</span><span class="stat-card__num" style="color:var(--amber)">${num(info.TeamGold)}</span><span class="stat-card__foot">可用于捐献与升级</span></div>
        <div class="stat-card"><span class="stat-card__label">成员</span><span class="stat-card__num">${num(info.CurrentCount)}</span><span class="stat-card__foot">上限 ${num(info.MaxMember)}</span></div>
        <div class="stat-card"><span class="stat-card__label">战队等级</span><span class="stat-card__num">Lv.${esc(info.TeamLv ?? '?')}</span><span class="stat-card__foot">${info.TeamRank ? `全服 #${num(info.TeamRank)}` : '未上榜'}</span></div>
      </div>
      ${info.Intro ? `<div class="card card--pad" style="margin-top:14px"><div class="section-title" style="font-size:13px">${icon('info')}战队简介</div><div style="font-size:12px;line-height:1.8;color:var(--text-soft);white-space:pre-wrap;margin-top:8px">${esc(info.Intro)}</div></div>` : ''}
      <div class="tabbar">${MEMBER_TABS.map((t) => `<button class="tabbar__item ${activeTab === t.key ? 'active' : ''}" data-team-tab="${t.key}">${icon(t.icon)}${t.label}</button>`).join('')}</div>
      <div id="teamTabBody"></div>`;
    root.querySelector('[data-action="team-copy"]')?.addEventListener('click', () => import('../ui.js').then((u) => u.copyText(teamId, '战队 ID 已复制')));
    root.querySelector('[data-action="team-refresh"]')?.addEventListener('click', load);
    root.querySelector('[data-action="team-donate"]')?.addEventListener('click', () => openDonate(info, ctx, load));
    root.querySelectorAll('[data-team-tab]').forEach((btn) => btn.addEventListener('click', () => {
      activeTab = btn.dataset.teamTab;
      root.querySelectorAll('[data-team-tab]').forEach((b) => b.classList.toggle('active', b.dataset.teamTab === activeTab));
      loadTab();
    }));
    loadTab();
  };

  const loadTab = async () => {
    const body = root.querySelector('#teamTabBody');
    if (!body) return;
    const token = ++tabToken;
    body.innerHTML = loadingBlock('正在读取战队数据');
    let html = '';
    if (activeTab === 'members') html = await renderMembers(info);
    else if (activeTab === 'contribution') html = await renderContribution(info);
    else if (activeTab === 'account') html = await renderAccount(info);
    else html = renderLevel(levelInfo, info);
    if (token !== tabToken || !view.isConnected) return;
    body.innerHTML = html;
    bindTab();
  };

  const renderMembers = async (team) => {
    const res = await tryCall('api-200774539', { teamId, pagesize: 100, orderby: 1, ordertype: 2, getPointCurMonth: true });
    if (!res.ok) return errorState(res.error);
    const list = Array.isArray(res.data) ? res.data : [];
    if (!list.length) return emptyState('暂无成员数据', '战队还没有成员，或暂时没有数据。', '', 'users');
    const th = (key, label) => `<th class="th-sortable" data-member-sort="${key}" data-label="${label}">${label}</th>`;
    return `<div class="table-wrap"><table class="table" data-member-sort-table><thead><tr>${th('MemberType', '成员')}${th('PointTotal', '总积分')}${th('PointCurMonth', '本月积分')}${th('LvRatio', '战力')}${th('GoldTotal', '贡献金币')}${th('LastAccess', '最近活跃')}</tr></thead><tbody>
      ${list.map((m) => `<tr data-member-type="${esc(m.MemberType)}" data-user-name="${esc(m.UserName || '')}" data-point-total="${esc(m.PointTotal || 0)}" data-point-month="${esc(m.PointCurMonth || 0)}" data-lv-ratio="${esc(m.LvRatio || 0)}" data-gold-total="${esc(m.GoldTotal || 0)}" data-last-access="${esc(m.LastAccess || '')}">
        <td><div class="table__user">${avatar(m.HeadimgURL, m.UserName, 'sm')}<div style="min-width:0"><a class="table__user-name link-btn" href="#/player?userId=${encodeURIComponent(m.UserID)}" data-nav="player">${esc(m.UserName)}${m.IsVIP ? ' ★' : ''}</a><div class="table__user-sub mono">UID ${esc(m.UserID)}<span class="member-role-tag">${esc(m.MemberTypeText || `类型 ${m.MemberType}`)}</span></div></div></div></td>
        <td class="table__num">${num(m.PointTotal)}</td>
        <td class="table__num" style="color:var(--lime)">${num(m.PointCurMonth)}</td>
        <td class="table__num">${num(m.LvRatio)}</td>
        <td class="table__num" style="color:var(--amber)">${num(m.GoldTotal)}</td>
        <td class="fs-11 faint">${esc(m.LastAccessText || dateText(m.LastAccess))}</td>
      </tr>`).join('')}
    </tbody></table></div><div class="fs-11 faint" style="margin-top:8px">共 ${list.length} 名成员（最多展示 100 名）</div>`;
  };

  const renderContribution = async (team) => {
    const res = await tryCall('api-200777634', { orderby: 1 });
    if (!res.ok) return errorState(res.error);
    const list = Array.isArray(res.data) ? res.data : [];
    if (!list.length) return emptyState('暂无贡献数据', '', '', 'coins');
    return `<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>成员</th><th>职位</th><th>总捐献</th><th>本月捐献</th><th>积分</th></tr></thead><tbody>
      ${list.slice(0, 100).map((m, i) => `<tr>
        <td class="table__rank ${i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : ''}">${i + 1}</td>
        <td><div class="table__user">${avatar(m.HeadimgURL, m.UserName, 'sm')}<div style="min-width:0"><div class="table__user-name">${esc(m.UserName)}</div><div class="table__user-sub mono">UID ${esc(m.UserID)}</div></div></div></td>
        <td>${badge(m.MemberTypeText || '成员', Number(m.MemberType) === 1 ? 'amber' : '', 'user')}</td>
        <td class="table__num" style="color:var(--amber)">${num(m.GoldTotal)}</td>
        <td class="table__num">${num(m.GoldCurMonth)}</td>
        <td class="table__num">${num(m.PointTotal)}</td>
      </tr>`).join('')}
    </tbody></table></div>`;
  };

  const renderAccount = async (team) => {
    const res = await tryCall('api-200777697', { page: 1, pagesize: 50 });
    if (!res.ok) return errorState(res.error);
    const list = Array.isArray(res.data?.List) ? res.data.List : [];
    if (!list.length) return emptyState('暂无账户明细', '战队还没有资金流水。', '', 'database');
    return `<div class="table-wrap"><table class="table"><thead><tr><th>时间</th><th>来源</th><th>类型</th><th>金额</th><th>成员</th><th>备注</th></tr></thead><tbody>
      ${list.map((m) => `<tr>
        <td class="fs-11">${esc(dateText(m.DetailTime, true))}</td>
        <td>${esc(m.ComeFromText || m.ComeFrom || '—')}</td>
        <td>${badge(m.AccountItemTypeText || '金币', 'cyan', 'coins')}</td>
        <td class="table__num" style="color:${Number(m.AccountValue) >= 0 ? 'var(--lime)' : 'var(--red)'}">${Number(m.AccountValue) > 0 ? '+' : ''}${num(m.AccountValue)}</td>
        <td>${esc(m.UserName || m.ReceiverName || '—')}</td>
        <td class="fs-11 faint">${esc(m.GoodsName || '—')}</td>
      </tr>`).join('')}
    </tbody></table></div><div class="fs-11 faint" style="margin-top:8px">展示最近 ${list.length} 条 · 共 ${num(res.data?.RecordCount)} 条</div>`;
  };

  const renderLevel = (level, team) => {
    if (!level) return emptyState('无法获取战队等级数据', '', '', 'medal');
    const rows = [
      ['当前等级', `Lv.${num(level.TeamLv)}`], ['成员上限', num(level.MaxMember)],
      ['副队长名额', num(level.ViceCaptainCount)], ['升级所需积分', num(level.RequirePoint)],
      ['升级所需金币', num(level.RequireGold)], ['积分衰减', num(level.PointReduce)],
    ];
    const pointPct = level.RequirePoint ? Math.min(100, (Number(team.TeamPoint) / Number(level.RequirePoint)) * 100) : 0;
    const goldPct = level.RequireGold ? Math.min(100, (Number(team.TeamGold) / Number(level.RequireGold)) * 100) : 0;
    return `<div class="section-grid grid-2">
      <div class="card card--pad">
        <div class="section-title" style="font-size:13px">${icon('medal')}等级信息</div>
        <div class="kv" style="margin-top:8px">${rows.map(([k, v]) => `<div class="kv__row"><span class="kv__key">${k}</span><span class="kv__val">${v}</span></div>`).join('')}</div>
      </div>
      <div class="card card--pad">
        <div class="section-title" style="font-size:13px">${icon('chart')}升级进度</div>
        <div class="stack" style="margin-top:14px">
          <div><div class="row row--between fs-11"><span class="muted">战队积分</span><span class="mono">${num(team.TeamPoint)} / ${num(level.RequirePoint)}</span></div><div style="height:7px;border-radius:7px;background:var(--surface-3);margin-top:5px;overflow:hidden"><span style="display:block;height:100%;width:${pointPct.toFixed(1)}%;background:linear-gradient(90deg,var(--lime),var(--cyan))"></span></div></div>
          <div><div class="row row--between fs-11"><span class="muted">战队金币</span><span class="mono">${num(team.TeamGold)} / ${num(level.RequireGold)}</span></div><div style="height:7px;border-radius:7px;background:var(--surface-3);margin-top:5px;overflow:hidden"><span style="display:block;height:100%;width:${goldPct.toFixed(1)}%;background:linear-gradient(90deg,var(--amber),var(--lime))"></span></div></div>
          ${notice('进度按当前总积分 / 总金币与升级门槛估算，实际升级规则以官方为准。', '', 'info')}
        </div>
      </div>
    </div>`;
  };

  const bindTab = () => {
    // 战队级按钮在 renderTeam 中绑定，标签页切换时无需重复绑定
    const table = root.querySelector('[data-member-sort-table]');
    if (!table) return;
    const tbody = table.querySelector('tbody');
    const headers = [...table.querySelectorAll('[data-member-sort]')];
    const originalRows = [...tbody.rows];
    let sortKey = '';
    let sortDir = 1;
    const readValue = (row, key) => {
      const map = {
        MemberType: 'memberType',
        PointTotal: 'pointTotal',
        PointCurMonth: 'pointMonth',
        LvRatio: 'lvRatio',
        GoldTotal: 'goldTotal',
        LastAccess: 'lastAccess',
      };
      const attr = map[key];
      if (key === 'LastAccess') return String(row.dataset[attr] || '');
      return Number(row.dataset[attr]) || 0;
    };
    const updateHeaders = () => {
      headers.forEach((th) => {
        const base = th.dataset.label || th.textContent.replace(/[ ↑↓]+$/, '');
        th.textContent = `${base}${sortKey === th.dataset.memberSort ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}`;
      });
    };
    headers.forEach((th) => th.addEventListener('click', () => {
      const key = th.dataset.memberSort;
      if (sortKey !== key) { sortKey = key; sortDir = 1; }
      else if (sortDir === 1) sortDir = -1;
      else { sortKey = ''; sortDir = 1; }
      const rows = sortKey
        ? [...originalRows].sort((a, b) => {
          const av = readValue(a, sortKey);
          const bv = readValue(b, sortKey);
          const result = typeof av === 'string' ? av.localeCompare(bv) : av - bv;
          return result * sortDir;
        })
        : originalRows;
      tbody.replaceChildren(...rows);
      updateHeaders();
    }));
    updateHeaders();
  };

  await load();
  return () => { tabToken += 1; };
}

function openDonate(team, ctx, onDone) {
  if (!ctx.requireLogin('捐献战队金币需要先登录')) return;
  const modal = openModal({
    title: '捐献战队金币',
    subtitle: `${team.TeamName} · 当前战队金币 ${num(team.TeamGold)}`,
    content: `<div class="stack">
      ${notice('捐献会从你的个人金币中扣除，并计入战队金币。请确认金额，操作不可撤销。', 'warn', 'alert')}
      <div class="field"><label class="field__label">捐献数量 <span class="req">*</span></label><input class="input" id="donateGold" inputmode="numeric" placeholder="请输入金币数量" autofocus></div>
      <div class="row" style="gap:6px">${[100, 500, 1000, 5000].map((n) => `<button class="chip" data-donate-quick="${n}">${n}</button>`).join('')}</div>
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="donate-submit">${icon('coins')}确认捐献</button>`,
  });
  modal.body.querySelectorAll('[data-donate-quick]').forEach((btn) => btn.addEventListener('click', () => {
    modal.body.querySelector('#donateGold').value = btn.dataset.donateQuick;
  }));
  modal.footer.querySelector('[data-action="donate-submit"]')?.addEventListener('click', async (event) => {
    const gold = modal.body.querySelector('#donateGold').value.trim();
    if (!/^\d+$/.test(gold) || Number(gold) <= 0) { toast('请输入正确的金币数量', 'warn'); return; }
    const ok = await confirmDialog({ title: '确认捐献', message: `确认向 <b>${esc(team.TeamName)}</b> 捐献 <b>${num(gold)}</b> 金币？`, confirmText: '确认捐献', danger: true });
    if (!ok) return;
    setButtonLoading(event.currentTarget, true, '捐献中');
    try {
      await api.call('api-200777646', { gold });
      toast('捐献成功', 'success');
      modal.close();
      onDone?.();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(event.currentTarget, false);
    }
  });
}
