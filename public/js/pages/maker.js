import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, pageHead, emptyState, errorState, loadingBlock,
  avatar, openModal, confirmDialog, setButtonLoading, notice, sectionHead, jsonView,
  copyText, dateText, levelPills,
} from '../ui.js';
import { levelPillsHtml, levelSummary } from '../levels.js';

const EXPIRE_UNITS = [
  { value: 0, label: '永久' }, { value: 2, label: '天' }, { value: 3, label: '周' },
  { value: 4, label: '月' }, { value: 5, label: '季' }, { value: 6, label: '年' },
];

const STATUS = {
  0: { label: '草稿 / 待审核', tone: 'amber' },
  1: { label: '审核中', tone: 'cyan' },
  2: { label: '已上架', tone: 'lime' },
  3: { label: '已下架', tone: '' },
  4: { label: '审核未通过', tone: 'red' },
};

function chartLevels(item) {
  const list = Array.isArray(item?.MusicDataItemList) ? item.MusicDataItemList : Array.isArray(item?.LevelList) ? item.LevelList : [];
  return [...new Set(list.map((i) => Number(i.MusicLevNew ?? i.MusicLevel ?? i.MusicLev)).filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => a - b);
}

function makerChartCard(item, ctx, onCode) {
  const id = item.MusicID || item.GoodsID;
  const status = STATUS[Number(item.Status)] || { label: '未知', tone: '' };
  return `<div class="card card--pad card--hover">
    <div class="row" style="align-items:flex-start;gap:12px">
      ${item.PicPath ? `<img src="${esc(item.PicPath)}" alt="" style="width:66px;height:66px;border-radius:13px;object-fit:cover;flex:none" loading="lazy" referrerpolicy="no-referrer">` : `<span class="avatar avatar--lg">${icon('disc')}</span>`}
      <div style="min-width:0;flex:1">
        <div class="row" style="gap:5px">${badge(status.label, status.tone, 'disc')}${item.IsOnSale ? badge('在售', 'lime', 'check') : ''}${item.IsBad ? badge('异常', 'red', 'alert') : ''}</div>
        <div style="font-weight:800;font-size:13.5px;margin-top:3px" class="truncate">${esc(item.Name || `Music ${id}`)}</div>
        <div class="mono fs-11 faint">MUSIC ${esc(id)} · GOODS ${esc(item.GoodsID ?? '—')}</div>
        <div class="row" style="gap:4px;margin-top:6px">${levelPillsHtml(item, { hot: 99 })}</div>
      </div>
      <div class="maker-card-actions">
        <button class="btn btn--xs btn--primary" data-action="maker-code" data-id="${esc(id)}" data-name="${esc(item.Name || '')}">${icon('key')}发码</button>
        <button class="btn btn--xs btn--ghost" data-action="maker-score" data-id="${esc(id)}">${icon('star')}评分</button>
        <button class="btn btn--xs ${item.IsOnSale ? 'btn--danger' : 'btn--soft'}" data-action="maker-toggle-sale" data-id="${esc(id)}" data-onsale="${item.IsOnSale ? '1' : '0'}" data-name="${esc(item.Name || '')}">${item.IsOnSale ? '下架' : '上架'}</button>
      </div>
    </div>
    <div class="section-grid grid-4 maker-four" style="margin-top:12px;gap:8px">
      <div style="text-align:center"><div class="mono" style="font-weight:800">${num(item.DownloadCount)}</div><div class="fs-11 faint">下载</div></div>
      <div style="text-align:center"><div class="mono" style="font-weight:800">${num(item.ClicksRatio)}</div><div class="fs-11 faint">点击</div></div>
      <div style="text-align:center"><div class="mono" style="font-weight:800">${num(item.LikeCount)}</div><div class="fs-11 faint">点赞</div></div>
      <div style="text-align:center"><div class="mono" style="font-weight:800;color:var(--amber)">${num(item.PriceSale)}</div><div class="fs-11 faint">金币</div></div>
    </div>
  </div>`;
}

export async function render(view, ctx) {
  const session = ctx.session();
  let maker = null;
  let charts = [];
  let remain = null;
  let tab = ['charts', 'codes', 'scores'].includes(ctx.params.get('tab')) ? ctx.params.get('tab') : 'charts';
  let codesState = { selected: new Set(), onecode: true, duration: 1, unit: 6 };

  view.innerHTML = `${pageHead({
    kicker: 'CREATOR STUDIO',
    title: '谱师中心',
    desc: '创作者资料、上架谱面数据、单码 / 组合码生成、剩余发码次数与谱面评分。',
    actions: `<a class="btn btn--soft btn--sm" href="#/charts?tab=custom" data-nav="charts">${icon('disc')}谱面库</a>`,
  })}
  <div id="makerRoot"><div class="loading-block"><div class="skeleton" style="height:180px;border-radius:24px"></div><div class="skeleton" style="height:280px;border-radius:20px"></div></div></div>`;
  const root = view.querySelector('#makerRoot');

  if (!session.authenticated) {
    root.innerHTML = emptyState('谱师中心需要登录', '创作者信息与发码功能需要谱师账号登录。', `<a class="btn btn--primary" href="#/login" data-nav="login">${icon('key')}登录账号</a>`, 'lock');
    return;
  }

  const load = async () => {
    root.innerHTML = `<div class="loading-block"><div class="skeleton" style="height:180px;border-radius:24px"></div><div class="skeleton" style="height:280px;border-radius:20px"></div></div>`;
    const [makerRes, chartsRes, remainRes] = await Promise.all([
      api.proxy('api-200735183', { getProfit: true }).catch((err) => ({ ok: false, error: err.message })),
      api.proxy('api-211872408', { page: 1, pagesize: 9999 }).catch((err) => ({ ok: false, error: err.message })),
      api.proxy('api-211860138').catch((err) => ({ ok: false, error: err.message })),
    ]);
    if (!view.isConnected) return;
    if (!makerRes.ok) {
      root.innerHTML = emptyState('无法获取创作者信息', makerRes.needLogin ? '登录已过期，请重新登录。' : (makerRes.error || '该账号可能还不是谱师。'), '', 'wand');
      return;
    }
    maker = makerRes.data || {};
    charts = chartsRes.ok && Array.isArray(chartsRes.data?.List) ? chartsRes.data.List : [];
    remain = remainRes.ok ? Number(remainRes.data?.Remain ?? remainRes.data?.RemainTimes ?? 0) : null;
    renderPage();
  };

  const renderPage = () => {
    const totalDownloads = charts.reduce((s, c) => s + (Number(c.DownloadCount) || 0), 0);
    const totalClicks = charts.reduce((s, c) => s + (Number(c.ClicksRatio) || 0), 0);
    const onSale = charts.filter((c) => c.IsOnSale).length;
    const makerExp = Number(maker.MakerExp) || 0;
    const makerGrade = Number(maker.MakerGrade) || 0;
    const expMax = Math.max(1, (makerGrade + 1) * 200000);
    const expPercent = Math.min(100, (makerExp / expMax) * 100);
    const monthIncome = Math.round((Number(maker.BalaceProfit) || 0) * 0.8);
    root.innerHTML = `<div class="maker-banner">
      ${avatar(maker.HeadimgURL, maker.UserName, 'lg', 'avatar--ring')}
      <div style="min-width:0;flex:1">
        <div class="row" style="gap:6px">${badge(`谱师等级 ${esc(maker.MakerGrade ?? '—')}`, 'lime', 'wand')}${maker.AuthStatus ? badge('已认证', 'cyan', 'check') : badge('未认证', 'amber', 'alert')}${maker.Company ? badge(maker.Company, '', 'globe') : ''}</div>
        <div style="font-size:22px;font-weight:900;margin-top:4px">${esc(maker.UserName || '谱师')}</div>
        <div class="fs-11 muted">UID ${esc(maker.UserID)} ${maker.Intro ? `· ${esc(maker.Intro)}` : ''}</div>
        <div class="maker-exp">
          <div class="maker-exp__top"><span>谱师经验 ${num(makerExp)}</span><span>Lv.${esc(makerGrade || '—')}</span></div>
          <div class="maker-exp__track"><span style="width:${expPercent.toFixed(1)}%"></span></div>
        </div>
      </div>
      <div class="row" style="gap:18px;flex-wrap:wrap">
        <div class="maker-stat"><span class="maker-stat__num">${num(charts.length)}</span><span class="maker-stat__label">上架谱面</span></div>
        <div class="maker-stat"><span class="maker-stat__num">${maker.SlotTest == null ? '—' : `${num(maker.SlotTest)}/${num(maker.SlotTestTotal)}`}</span><span class="maker-stat__label">测试槽位</span></div>
        <div class="maker-stat"><span class="maker-stat__num">${remain == null ? '—' : num(remain)}</span><span class="maker-stat__label">今日剩余发码</span></div>
      </div>
    </div>
    <div class="section-grid grid-3 maker-overview" style="margin-top:14px">
      <div class="stat-card"><span class="stat-card__label">总下载</span><span class="stat-card__num">${num(totalDownloads)}</span><span class="stat-card__foot">全部谱面累计</span></div>
      <div class="stat-card"><span class="stat-card__label">总点击</span><span class="stat-card__num">${num(totalClicks)}</span><span class="stat-card__foot">玩家浏览次数</span></div>
      <div class="stat-card"><span class="stat-card__label">在售谱面</span><span class="stat-card__num">${num(onSale)}</span><span class="stat-card__foot">共 ${num(charts.length)} 个</span></div>
    </div>
    <div class="card card--tight maker-profit" style="margin-top:8px">
      <div class="row row--between"><span class="muted">累计收益</span><span class="mono amber" style="font-size:16px;font-weight:800">${num(maker.TotalProfit)}</span></div>
      <div class="row row--between" style="margin-top:4px"><span class="muted">本月到账（预估 80%）</span><span class="mono lime" style="font-size:14px;font-weight:800">${num(monthIncome)}</span></div>
    </div>
    <div class="tabbar">
      <button class="tabbar__item ${tab === 'charts' ? 'active' : ''}" data-maker-tab="charts">${icon('disc')}我的谱面</button>
      <button class="tabbar__item ${tab === 'codes' ? 'active' : ''}" data-maker-tab="codes">${icon('key')}发码中心</button>
      <button class="tabbar__item ${tab === 'scores' ? 'active' : ''}" data-maker-tab="scores">${icon('star')}评分数据</button>
    </div>
    <div id="makerTabBody"></div>`;
    root.querySelectorAll('[data-maker-tab]').forEach((btn) => btn.addEventListener('click', () => {
      tab = btn.dataset.makerTab;
      root.querySelectorAll('[data-maker-tab]').forEach((b) => b.classList.toggle('active', b.dataset.makerTab === tab));
      renderTab();
    }));
    renderTab();
  };

  const renderTab = () => {
    const body = root.querySelector('#makerTabBody');
    if (!body) return;
    if (tab === 'charts') renderChartsTab(body);
    else if (tab === 'codes') renderCodesTab(body);
    else renderScoresTab(body);
  };

  const renderChartsTab = (body) => {
    if (!charts.length) {
      body.innerHTML = emptyState('还没有发布谱面', '在官方谱师平台创建并上架谱面后，会出现在这里。', '', 'disc');
      return;
    }
    body.innerHTML = `<div class="music-grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">${charts.map((item) => makerChartCard(item, ctx)).join('')}</div>`;
    body.querySelectorAll('[data-action="maker-code"]').forEach((btn) => btn.addEventListener('click', () => openQuickCode(btn.dataset.id, btn.dataset.name, ctx, load)));
    body.querySelectorAll('[data-action="maker-score"]').forEach((btn) => btn.addEventListener('click', () => openScore(btn.dataset.id)));
    body.querySelectorAll('[data-action="maker-toggle-sale"]').forEach((btn) => btn.addEventListener('click', async () => {
      const chart = charts.find((item) => String(item.MusicID) === String(btn.dataset.id));
      if (!chart) return;
      const nextOnSale = btn.dataset.onsale !== '1';
      const ok = await confirmDialog({
        title: nextOnSale ? '上架谱面' : '下架谱面',
        message: `确认${nextOnSale ? '上架' : '下架'} <b>${esc(chart.Name || chart.MusicID)}</b>？`,
        confirmText: nextOnSale ? '确认上架' : '确认下架',
        danger: !nextOnSale,
      });
      if (!ok) return;
      setButtonLoading(btn, true, '处理中');
      try {
        const res = await api.proxy('api-set-music-onsale', {
          musicId: chart.MusicID,
          onSale: nextOnSale,
        });
        if (!res.ok) throw new Error(res.error || `官方接口返回 ${res.status}`);
        toast(nextOnSale ? '已上架' : '已下架', 'success');
        load();
      } catch (err) {
        toast(err?.data?.Message || err?.data?.message || err.message, 'error', 5000);
        setButtonLoading(btn, false);
      }
    }));
  };

  const renderCodesTab = (body) => {
    body.innerHTML = `<div class="section-grid grid-2">
      <div class="card card--pad">
        <div class="section-head"><div><div class="section-title" style="font-size:14px">${icon('key')}单曲发码</div><div class="section-sub">选择一首歌，通过组合码接口生成单曲兑换码</div></div><span class="badge badge--lime">剩余 ${remain == null ? '—' : num(remain)} 次</span></div>
        <div class="field" style="margin-top:14px"><label class="field__label">选择谱面</label><select class="select" id="singleChart">${charts.map((c) => `<option value="${esc(c.MusicID)}">${esc(c.Name || c.MusicID)}</option>`).join('')}</select></div>
        <div class="form-grid" style="margin-top:10px">
          <div class="field"><label class="field__label">有效期长度</label><input class="input" id="singleDuration" value="1" inputmode="numeric"></div>
          <div class="field"><label class="field__label">单位</label><select class="select" id="singleUnit">${EXPIRE_UNITS.map((u) => `<option value="${u.value}" ${u.value === 6 ? 'selected' : ''}>${u.label}</option>`).join('')}</select></div>
        </div>
        <button class="btn btn--primary btn--block" style="margin-top:12px" data-action="single-code-gen" ${charts.length ? '' : 'disabled'}>${icon('key')}生成单曲兑换码</button>
        <div id="singleCodeResult" style="margin-top:12px"></div>
        ${notice('单曲发码只会选择当前选中的这一首歌，其他谱面不会被加入兑换码。', '', 'info')}
      </div>
      <div class="card card--pad">
        <div class="section-head"><div><div class="section-title" style="font-size:14px">${icon('layers')}组合码</div><div class="section-sub">勾选多个谱面，可生成一码通兑</div></div></div>
        <div class="stack stack--sm" style="max-height:220px;overflow:auto;margin-top:12px">
          ${charts.map((c) => `<label class="check" style="padding:5px 0"><input type="checkbox" data-code-chart="${esc(c.MusicID)}" value="${esc(c.MusicID)}"> ${esc(c.Name || c.MusicID)} <span class="mono fs-11 faint">${esc(c.MusicID)}</span></label>`).join('')}
        </div>
        <div class="form-grid" style="margin-top:12px">
          <div class="field"><label class="field__label">有效期长度</label><input class="input" id="codeDuration" value="1" inputmode="numeric"></div>
          <div class="field"><label class="field__label">单位</label><select class="select" id="codeUnit">${EXPIRE_UNITS.map((u) => `<option value="${u.value}" ${u.value === 6 ? 'selected' : ''}>${u.label}</option>`).join('')}</select></div>
          <div class="field field--full"><label class="check"><input type="checkbox" id="codeOneCode" checked> 一个码兑换全部选中谱面</label></div>
        </div>
        <button class="btn btn--primary btn--block" style="margin-top:12px" data-action="combo-code-gen" ${charts.length ? '' : 'disabled'}>${icon('layers')}生成组合码</button>
        <div id="comboCodeResult" style="margin-top:12px"></div>
      </div>
    </div>
    <div class="card card--pad" style="margin-top:16px">
      <div class="section-head"><div><div class="section-title" style="font-size:14px">${icon('gift')}兑换自制谱</div><div class="section-sub">输入玩家侧兑换码，将谱面加入账号</div></div></div>
      <div class="row" style="gap:8px;margin-top:12px">
        <input class="input" id="redeemCode" placeholder="输入兑换码，例如 3D0k4Db50102FA0" style="flex:1;font-family:var(--mono);font-size:11px">
        <button class="btn btn--primary" data-action="redeem-code">${icon('gift')}兑换</button>
      </div>
      <div id="redeemResult" style="margin-top:10px"></div>
    </div>`;
    body.querySelector('[data-action="redeem-code"]')?.addEventListener('click', async (event) => {
      const input = body.querySelector('#redeemCode');
      const code = input.value.trim();
      if (!code) { toast('请输入兑换码', 'warn'); return; }
      setButtonLoading(event.currentTarget, true, '兑换中');
      try {
        await api.call('api-200782520', { code });
        body.querySelector('#redeemResult').innerHTML = `<div class="notice notice--lime">${icon('check')}<div>兑换成功，谱面已加入账号。</div></div>`;
        toast('兑换成功', 'success');
        input.value = '';
      } catch (err) {
        body.querySelector('#redeemResult').innerHTML = `<div class="notice notice--danger">${icon('alert')}<div>${esc(err.message)}</div></div>`;
        toast(err.message, 'error', 5000);
      } finally {
        setButtonLoading(event.currentTarget, false);
      }
    });
    body.querySelector('[data-action="single-code-gen"]')?.addEventListener('click', () => {
      const duration = Number(body.querySelector('#singleDuration').value) || 1;
      const unit = Number(body.querySelector('#singleUnit').value);
      openSingleCode(body.querySelector('#singleChart').value, '', ctx, null, body.querySelector('#singleCodeResult'), duration, unit);
    });
    body.querySelector('[data-action="combo-code-gen"]')?.addEventListener('click', async (event) => {
      const selected = [...body.querySelectorAll('[data-code-chart]:checked')].map((el) => Number(el.value));
      if (!selected.length) { toast('请至少勾选一个谱面', 'warn'); return; }
      const duration = Number(body.querySelector('#codeDuration').value) || 1;
      const unit = Number(body.querySelector('#codeUnit').value);
      const onecode = body.querySelector('#codeOneCode').checked;
      setButtonLoading(event.currentTarget, true, '生成中');
      try {
        const list = await api.call('api-211802506', { onecode }, selected.map((MusicID) => ({ MusicID, ExpireDuration: duration, ExpireUnitType: unit })));
        const rows = Array.isArray(list) ? list : [];
        body.querySelector('#comboCodeResult').innerHTML = rows.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>兑换码</th><th>谱面</th><th>有效期</th><th></th></tr></thead><tbody>${rows.map((c) => `<tr><td class="mono">${esc(c.Code)}</td><td>${esc(c.MusicName || c.MusicID)}</td><td class="fs-11">${esc(c.ExpireUnitTypeText || '')}</td><td><button class="btn btn--xs btn--soft" data-copy-code="${esc(c.Code)}">${icon('copy')}复制</button></td></tr>`).join('')}</tbody></table></div>`
          : '<div class="notice notice--warn">暂时没有返回兑换码，请检查剩余发码次数。</div>';
        body.querySelectorAll('[data-copy-code]').forEach((btn) => btn.addEventListener('click', () => copyText(btn.dataset.copyCode, '兑换码已复制')));
        toast('组合码生成完成', 'success');
      } catch (err) {
        toast(err.message, 'error', 5000);
      } finally {
        setButtonLoading(event.currentTarget, false);
      }
    });
  };

  const renderScoresTab = (body) => {
    if (!charts.length) { body.innerHTML = emptyState('还没有谱面评分', '发布谱面后即可查看评分数据。', '', 'star'); return; }
    body.innerHTML = `<div id="scoreTable">${loadingBlock('正在获取评分数据')}</div>`;
    const loadScores = async () => {
      const box = body.querySelector('#scoreTable');
      const results = [];
      const concurrency = 4;
      let index = 0;
      const worker = async () => {
        while (index < charts.length) {
          const item = charts[index++];
          const res = await api.proxy('api-200762229', { musicId: item.MusicID }).catch(() => ({ ok: false }));
          results.push({ item, score: res.ok ? res.data : null });
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, charts.length) }, worker));
      const rows = results.filter((r) => r.score).sort((a, b) => Number(b.score.Score) - Number(a.score.Score));
      if (!rows.length) { box.innerHTML = emptyState('暂时无法获取评分', '可能需要登录或该账号没有评分数据。', '', 'star'); return; }
      box.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>谱面</th><th>综合评分</th><th>评分人数</th><th>我的评分</th><th>难度</th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr>
          <td class="table__rank ${i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : ''}">${i + 1}</td>
          <td><div class="table__user">${r.item.PicPath ? `<img src="${esc(r.item.PicPath)}" alt="" style="width:32px;height:32px;border-radius:8px;object-fit:cover" loading="lazy" referrerpolicy="no-referrer">` : `<span class="avatar avatar--sm">${icon('disc', '', 14)}</span>`}<div><div class="table__user-name">${esc(r.item.Name)}</div><div class="table__user-sub mono">${esc(r.item.MusicID)}</div></div></div></td>
          <td class="table__num" style="color:var(--amber);font-size:14px">${Number(r.score.Score) > 0 ? Number(r.score.Score).toFixed(2) : '—'}</td>
          <td class="table__num">${num(r.score.Count)}</td>
          <td class="table__num">${r.score.MyScore || '—'}</td>
          <td>${levelPillsHtml(r.item, { hot: 99 })}</td>
        </tr>`).join('')}
      </tbody></table></div>`;
    };
    loadScores();
  };

  const openScore = async (musicId) => {
    const modal = openModal({
      title: '谱面评分',
      subtitle: `MUSIC ${musicId} · 综合评分与分布`,
      content: loadingBlock('正在加载评分'),
      size: 'wide',
      footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
    });
    const res = await api.proxy('api-200762229', { musicId }).catch((err) => ({ ok: false, error: err.message }));
    if (!modal.body.isConnected) return;
    if (!res.ok) { modal.body.innerHTML = errorState(res.error); return; }
    const s = res.data || {};
    modal.body.innerHTML = `<div class="section-grid grid-3 maker-score-grid">
      <div class="stat-card"><span class="stat-card__label">综合评分</span><span class="stat-card__num">${Number(s.Score) > 0 ? Number(s.Score).toFixed(2) : '—'}</span><span class="stat-card__foot">${num(s.Count)} 人</span></div>
      <div class="stat-card"><span class="stat-card__label">我的评分</span><span class="stat-card__num">${s.MyScore || '—'}</span><span class="stat-card__foot">最低 ${esc(s.Least ?? '—')} 分</span></div>
      <div class="stat-card"><span class="stat-card__label">评分分布</span><span class="stat-card__num">${Array.isArray(s.List) ? s.List.length : 0}</span><span class="stat-card__foot">档位</span></div>
    </div>${Array.isArray(s.List) && s.List.length ? `<div class="card card--pad" style="margin-top:14px"><div class="stack stack--sm">${s.List.map((row) => `<div style="display:grid;grid-template-columns:40px minmax(0,1fr) 50px;gap:10px;align-items:center"><span class="mono fs-11">${esc(row.Score)} 分</span><span style="height:6px;border-radius:6px;background:var(--surface-3);overflow:hidden"><span style="display:block;height:100%;width:${Math.max(1, Number(row.Percent) * 100)}%;background:linear-gradient(90deg,var(--amber),var(--lime))"></span></span><span class="mono fs-11 text-right">${(Number(row.Percent) * 100).toFixed(1)}%</span></div>`).join('')}</div></div>` : ''}`;
  };

  const openQuickCode = (musicId, name, ctx2, reload) => {
    if (!musicId) { toast('请选择谱面', 'warn'); return; }
    const modal = openModal({
      title: '生成兑换码',
      subtitle: name || musicId,
      content: `<div class="stack">
        <div class="form-grid">
          <div class="field"><label class="field__label">有效期长度</label><input class="input" id="quickDuration" value="1" inputmode="numeric"></div>
          <div class="field"><label class="field__label">单位</label><select class="select" id="quickUnit">${EXPIRE_UNITS.map((u) => `<option value="${u.value}" ${u.value === 6 ? 'selected' : ''}>${u.label}</option>`).join('')}</select></div>
        </div>
        <div id="quickCodeResult"></div>
      </div>`,
      footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="quick-code-gen">${icon('key')}生成兑换码</button>`,
    });
    modal.footer.querySelector('[data-action="quick-code-gen"]')?.addEventListener('click', async (event) => {
      const duration = Number(modal.body.querySelector('#quickDuration').value) || 1;
      const unit = Number(modal.body.querySelector('#quickUnit').value);
      const box = modal.body.querySelector('#quickCodeResult');
      setButtonLoading(event.currentTarget, true, '生成中');
      try {
        const res = await api.proxy('api-211802506', { onecode: true }, [{ MusicID: Number(musicId), ExpireDuration: duration, ExpireUnitType: unit }]);
        const list = Array.isArray(res.data) ? res.data : [];
        const code = list[0]?.Code || list[0]?.code;
        box.innerHTML = code
          ? `<div class="code-box"><span>${esc(code)}</span><button class="btn btn--xs btn--soft" data-copy-code3="${esc(code)}">${icon('copy')}复制</button></div>`
          : '<div class="notice notice--warn">暂时没有返回兑换码，请检查剩余发码次数。</div>';
        box.querySelector('[data-copy-code3]')?.addEventListener('click', () => copyText(code, '兑换码已复制'));
        toast('兑换码生成成功', 'success');
        reload?.();
      } catch (err) {
        toast(err.message, 'error', 5000);
      } finally {
        setButtonLoading(event.currentTarget, false);
      }
    });
  };

  const openSingleCode = async (musicId, name, ctx2, reload, target = null, duration = 1, unit = 6) => {
    if (!musicId) { toast('请选择谱面', 'warn'); return; }
    const modal = target ? null : openModal({
      title: '生成单曲兑换码',
      subtitle: `${name || musicId} · ${duration} ${EXPIRE_UNITS.find((u) => Number(u.value) === Number(unit))?.label || '年'}`,
      content: loadingBlock('正在生成兑换码'),
      footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
    });
    const box = target || modal.body;
    const res = await api.proxy('api-211802506', { onecode: true }, [{ MusicID: Number(musicId), ExpireDuration: duration, ExpireUnitType: unit }]).catch((err) => ({ ok: false, error: err.message }));
    if (!box.isConnected) return;
    if (!res.ok) { box.innerHTML = errorState(res.error); return; }
    const list = Array.isArray(res.data) ? res.data : [];
    const code = list[0]?.Code || list[0]?.code;
    if (!code) { box.innerHTML = '<div class="notice notice--warn">暂时没有返回兑换码，可能剩余次数不足。</div>'; return; }
    box.innerHTML = `<div class="stack stack--sm"><div class="code-box"><span>${esc(code)}</span><button class="btn btn--xs btn--soft" data-copy-code2="${esc(code)}">${icon('copy')}复制</button></div><div class="fs-11 faint">请妥善保管兑换码，泄露后可能被他人使用。</div></div>`;
    box.querySelector('[data-copy-code2]')?.addEventListener('click', () => copyText(code, '兑换码已复制'));
    toast('兑换码生成成功', 'success');
  };

  await load();
  return () => {};
}
