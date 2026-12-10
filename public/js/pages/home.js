import { api } from '../api.js';
import {
  esc, icon, avatar, num, compact, badge,
} from '../ui.js';

const FEATURES = [
  { route: 'player', icon: 'user', title: '玩家档案', desc: '积分、战力、背包、偏移、战绩与全连率一屏掌握', color: 'var(--lime)', bg: 'var(--lime-soft)' },
  { route: 'charts', icon: 'disc', title: '谱面库', desc: '自制谱检索，评分、评论、试听与谱面信息', color: 'var(--cyan)', bg: 'var(--cyan-soft)' },
  { route: 'rankings', icon: 'trophy', title: '排行榜', desc: '全国歌曲榜、单曲榜、战队积分榜与历史战力', color: 'var(--amber)', bg: 'rgba(255,200,87,.1)' },
  { route: 'shop', icon: 'bag', title: '商店', desc: '商品浏览、自制谱购买与价格档位说明', color: 'var(--violet)', bg: 'var(--violet-soft)' },
  { route: 'machines', icon: 'machine', title: '机台地图', desc: '自动定位、高德地图找机台、在线状态与扫码登录', color: 'var(--pink)', bg: 'rgba(255,115,181,.1)' },
  { route: 'community', icon: 'chat', title: '社区', desc: '话题圈、点赞、发帖、全民星与线下赛事', color: 'var(--green)', bg: 'rgba(74,222,128,.1)' },
  { route: 'team', icon: 'shield', title: '战队中心', desc: '战队资料、成员、贡献明细、金币捐献与排行', color: 'var(--blue)', bg: 'rgba(124,184,255,.1)' },
  { route: 'maker', icon: 'wand', title: '谱师中心', desc: '创作者数据、上架谱面、发码与剩余次数', color: 'var(--lime)', bg: 'var(--lime-soft)' },
];

function featureCard(f) {
  return `<a class="feature-card" href="#/${f.route}" data-nav="${f.route}" style="--icon-color:${f.color};--icon-bg:${f.bg};--accent-glow:${f.bg}">
    <span class="feature-card__icon">${icon(f.icon)}</span>
    <span class="feature-card__arrow">${icon('arrow-up-right')}</span>
    <div class="feature-card__title">${esc(f.title)}</div>
    <div class="feature-card__desc">${esc(f.desc)}</div>
  </a>`;
}

function heroPanel(session) {
  const user = session.user;
  if (session.authenticated && user) {
    return `<div class="hero__panel">
      <div class="glass-console">
        <div class="console__bar">
          <span class="console__dot"></span><span class="console__dot"></span><span class="console__dot"></span>
          <span class="console__title">PLAYER_LINK / ONLINE</span>
          <span class="signal-bars" style="margin-left:auto"><span></span><span></span><span></span><span></span><span></span></span>
        </div>
        <div class="console__body">
          <div class="console__status">
            <div class="console__user">
              <span class="avatar-frame">
                ${avatar(user.avatar, user.name, 'md', user.headimgBox ? '' : 'avatar--ring')}
                ${user.headimgBox ? `<img class="avatar-frame__img" src="${esc(user.headimgBox)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
              </span>
              <div class="console__user-meta">
                <div class="console__name-row">
                  <span class="console__name">${esc(user.name || '舞立方玩家')}</span>
                </div>
                <div class="console__id">UID ${esc(user.id || '—')} ${user.teamName ? `· ${esc(user.teamName)}` : ''}</div>
              </div>
            </div>
            <div class="console__status-side">
              ${user.rankNation ? `<span class="console__rank">全国排名 #${num(user.rankNation)}</span>` : ''}
              ${badge(user.vip ? 'VIP' : '已连接', user.vip ? 'amber' : 'lime', user.vip ? 'star' : 'wifi')}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }
  return `<div class="hero__panel">
    <div class="glass-console">
      <div class="console__bar">
        <span class="console__dot"></span><span class="console__dot"></span><span class="console__dot"></span>
        <span class="console__title">PLAYER_LINK / GUEST</span>
        <span class="console__title" style="margin-left:auto;color:var(--amber)">NOT_CONNECTED</span>
      </div>
      <div class="console__body">
        <div class="console__status">
          <div class="console__user">
            <span class="avatar avatar--md" style="border-style:dashed">${icon('user')}</span>
            <div>
              <div class="console__name">访客模式</div>
              <div class="console__id">登录后解锁个人数据与操作功能</div>
            </div>
          </div>
          ${badge('未登录', 'amber', 'lock')}
        </div>
        <div class="row" style="margin-top:10px;gap:8px">
          <a class="btn btn--ghost btn--sm" href="#/login" data-nav="login" style="flex:1">${icon('qr')}扫码 / 手机号登录</a>
          <a class="btn btn--soft btn--sm" href="#/charts" data-nav="charts">${icon('disc')}浏览谱面</a>
        </div>
      </div>
    </div>
  </div>`;
}

function goodsMini(item) {
  const id = item.GoodsID || item.MusicID;
  const name = item.GoodsName || item.Name || '未命名谱面';
  const cover = item.PicPath || item.Cover || '';
  const price = item.PriceSale ?? item.PriceOrigin;
  return `<a class="music-card music-card--home" href="#/charts?id=${encodeURIComponent(item.MusicID || id)}" data-nav="charts">
    <div class="music-card__cover">${cover ? `<img src="${esc(cover)}" alt="${esc(name)}" loading="lazy" referrerpolicy="no-referrer">` : ''}
      ${item.LikeCount != null ? `<span class="music-card__likes">${icon('heart', '', 10)} ${num(item.LikeCount)}</span>` : ''}
    </div>
    <span class="music-card__tag music-card__tag--home">${badge('自制谱', 'cyan')}</span>
    <div class="music-card__body">
      <div class="music-card__name">${esc(name)}</div>
      <div class="music-card__artist">${esc(item.OwnerName || '社区谱师作品')}</div>
      <div class="row row--between" style="margin-top:8px">
        <span class="music-card__artist" style="margin:0">${item.AccountItemTypeText ? esc(item.AccountItemTypeText) : '金币'}</span>
        <span class="mono" style="font-size:12px;color:var(--amber);font-weight:800">${price != null ? esc(price) : '—'}</span>
      </div>
    </div>
  </a>`;
}

export async function render(view, ctx) {
  const session = ctx.session();

  view.innerHTML = `
    <section class="profile-overview rise">
      ${heroPanel(session)}
    </section>

    <div class="stat-grid rise" style="animation-delay:.06s">
      <div class="stat-card stat-card--accent">
        <div class="stat-card__top"><span class="stat-card__label">功能模块</span><span class="stat-card__icon" style="color:var(--lime)">${icon('grid')}</span></div>
        <div class="stat-card__num">8</div>
        <div class="stat-card__foot"><span class="stat-card__delta">FULL</span> 玩家 / 谱面 / 排行 / 机台 / 社区</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__top"><span class="stat-card__label">数据服务状态</span><span class="stat-card__icon" style="color:var(--cyan)">${icon('wifi')}</span></div>
        <div class="stat-card__num" id="statHealth">检测中</div>
        <div class="stat-card__foot" id="statHealthFoot">正在连接官方数据服务…</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__top"><span class="stat-card__label">我的战力值</span><span class="stat-card__icon" style="color:var(--amber)">${icon('zap')}</span></div>
        <div class="stat-card__num">${session.authenticated ? num(session.user?.lvRatio) : '—'}</div>
        <div class="stat-card__foot">${session.authenticated ? '战力值实时同步' : '<a class="link-btn" data-nav="login" href="#/login">登录后查看</a>'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__top"><span class="stat-card__label">自制谱商品</span><span class="stat-card__icon" style="color:var(--violet)">${icon('bag')}</span></div>
        <div class="stat-card__num" id="statGoods">—</div>
        <div class="stat-card__foot">商店实时在售谱面</div>
      </div>
    </div>

    <section class="section">
      <div class="section-head">
        <div><div class="section-title">${icon('grid')}工作流</div><div class="section-sub">八个高频入口，覆盖玩家、谱师与机台场景</div></div>
        <a class="link-btn" href="#/player" data-nav="player">从玩家档案开始 ${icon('arrow-right')}</a>
      </div>
      <div class="feature-grid">${FEATURES.map(featureCard).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head">
        <div><div class="section-title">${icon('disc')}社区新谱</div><div class="section-sub">实时在售的社区自制谱 · 点击卡片查看详情</div></div>
        <a class="link-btn" href="#/shop?tab=music" data-nav="shop">前往商店 ${icon('arrow-right')}</a>
      </div>
      <div id="homeGoods">${'<div class="section-grid grid-auto">' + Array.from({ length: 4 }, () => '<div class="skeleton" style="height:220px;border-radius:16px"></div>').join('') + '</div>'}</div>
    </section>

    <div class="notice notice--lime" style="margin-top:36px">
      ${icon('shield')}
      <div><b>隐私与安全：</b>登录凭证只保存在本机服务的私有会话中，前端无法读取。所有个人数据请求只在本机与官方服务之间完成。请勿在公共电脑上登录。</div>
    </div>
  `;

  api.health().then((h) => {
    if (!view.isConnected) return;
    const el = view.querySelector('#statHealth');
    const foot = view.querySelector('#statHealthFoot');
    if (!el) return;
    if (h.upstreamOk) {
      el.textContent = `${h.upstreamLatency}ms`;
      el.style.color = 'var(--lime)';
      foot.innerHTML = '<span class="stat-card__delta">ONLINE</span> 数据服务响应正常';
    } else {
      el.textContent = '异常';
      el.style.color = 'var(--red)';
      foot.textContent = h.upstreamMessage || '无法连接数据服务';
    }
  }).catch(() => {
    const foot = view.querySelector('#statHealthFoot');
    if (foot) foot.textContent = '本地服务健康检查失败';
  });

  api.proxy('api-200762619', { page: 1, pagesize: 8, orderby: 1, ordertype: 2 }).then((res) => {
    if (!view.isConnected) return;
    const box = view.querySelector('#homeGoods');
    const list = Array.isArray(res.data?.List) ? res.data.List : [];
    const countEl = view.querySelector('#statGoods');
    if (countEl && res.ok) countEl.textContent = compact(res.data?.RecordCount ?? list.length);
    if (!box) return;
    if (!res.ok || !list.length) {
      box.innerHTML = `<div class="empty" style="padding:26px"><div class="empty__title">暂时无法加载自制谱</div><div class="empty__desc">请稍后重试。</div></div>`;
      return;
    }
    box.innerHTML = `<div class="section-grid grid-4">${list.slice(0, 8).map(goodsMini).join('')}</div>`;
  }).catch(() => {
    const box = view.querySelector('#homeGoods');
    if (box) box.innerHTML = '<div class="empty" style="padding:26px"><div class="empty__title">暂时无法加载自制谱</div></div>';
  });

  return () => {};
}
