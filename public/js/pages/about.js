import { api } from '../api.js';
import {
  esc, icon, pageHead, notice, sectionHead, dateText, badge,
} from '../ui.js';

const FEATURES = [
  { icon: 'code', title: '一站式', desc: '玩家、谱面、排行、机台、社区、战队与谱师工具收进同一个工作台。', color: 'var(--lime)' },
  { icon: 'shield', title: '本地会话', desc: '登录凭证只保存在本机服务的私有会话中，浏览器脚本无法读取。', color: 'var(--cyan)' },
  { icon: 'sliders', title: '响应式', desc: '桌面侧栏 + 手机底部导航，一套界面适配全部屏幕。', color: 'var(--violet)' },
  { icon: 'moon', title: '明暗主题', desc: '深色霓虹与浅色清爽两套设计，跟随系统或手动切换。', color: 'var(--amber)' },
];

const FLOW = [
  ['玩家档案', '资料、背包、记录、战力、偏移、收藏与设置', 'user', 'player'],
  ['谱面库', '自制谱详情、评分、评论、试听、下载与兑换', 'disc', 'charts'],
  ['排行榜', '全国歌曲榜、单曲榜、战队月榜与总榜', 'trophy', 'rankings'],
  ['商店', '商品、自制谱与购买参数说明', 'bag', 'shop'],
  ['机台地图', '自动定位、高德底图、在线状态与扫码登录', 'machine', 'machines'],
  ['社区', '话题、点赞、发帖、回复、赛事与搜索', 'chat', 'community'],
  ['战队中心', '资料、成员、贡献、账户明细与捐献', 'shield', 'team'],
  ['谱师中心', '上架谱面、发码、评分与兑换', 'wand', 'maker'],
];

export async function render(view, ctx) {
  const config = api.config || {};
  const session = ctx.session();

  view.innerHTML = `<div class="about-page">${pageHead({
    kicker: 'ABOUT',
    title: '关于灵韵',
    desc: '为谱师与玩家重新整理的舞立方工作台：把日常最常用的操作收进一个干净、顺手的界面。',
    actions: `<a class="btn btn--soft btn--sm" href="#/home" data-nav="home">${icon('home')}回到概览</a>`,
  })}
  <section class="hero rise" style="grid-template-columns:1.15fr .85fr">
    <div class="hero__copy">
      <div class="eyebrow"><span class="live-dot"></span> LINGYUN · DANCECUBE TOOLKIT</div>
      <h1 style="font-size:clamp(32px,4.2vw,54px)">为谱师与玩家<br><span class="grad-text">重新整理</span>舞立方。</h1>
      <p class="hero__desc">从“查一个玩家”到“发一组兑换码”，把散落在官方服务里的能力收进一个干净的工作台。桌面端专注效率，手机端专注随手可用。</p>
      <div class="hero__actions">
        <a class="btn btn--primary" href="#/home" data-nav="home">${icon('home')}回到概览</a>
        <a class="btn btn--ghost" href="#/charts" data-nav="charts">${icon('disc')}浏览谱面库</a>
      </div>
    </div>
    <div class="glass-console">
      <div class="console__bar"><span class="console__dot"></span><span class="console__dot"></span><span class="console__dot"></span><span class="console__title">SYSTEM_INFO</span></div>
      <div class="console__body">
        <div class="kv">
          <div class="kv__row"><span class="kv__key">应用版本</span><span class="kv__val mono">v${esc(config.version || '1.0.0')}</span></div>
          <div class="kv__row"><span class="kv__key">本地服务</span><span class="kv__val mono">运行中</span></div>
          <div class="kv__row"><span class="kv__key">工作流</span><span class="kv__val mono">8</span></div>
          <div class="kv__row"><span class="kv__key">登录状态</span><span class="kv__val">${session.authenticated ? '<span class="lime">● 已登录</span>' : '<span class="amber">● 未登录</span>'}</span></div>
          <div class="kv__row"><span class="kv__key">构建日期</span><span class="kv__val fs-11">${esc(dateText(new Date(), true))}</span></div>
        </div>
        <div class="console__hint" style="margin-top:14px">BOOT <b>OK</b> · NODE ${esc((navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '—')} · ${esc(navigator.platform || '')}</div>
      </div>
    </div>
  </section>

  <div class="section-grid grid-4" style="margin-top:18px">
    ${FEATURES.map((f) => `<div class="card card--pad card--hover">
      <span class="feature-card__icon" style="--icon-color:${f.color};--icon-bg:color-mix(in srgb, ${f.color} 12%, transparent)">${icon(f.icon)}</span>
      <div style="font-weight:800;margin-top:12px">${esc(f.title)}</div>
      <div class="fs-12 muted" style="margin-top:5px;line-height:1.7">${esc(f.desc)}</div>
    </div>`).join('')}
  </div>

  <section class="section">
    ${sectionHead('工作流', '八个高频入口 · 从左侧导航或下方卡片进入', '', 'grid')}
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>工作流</th><th>能做什么</th><th>入口</th></tr></thead>
        <tbody>${FLOW.map(([name, desc, ic, route]) => `<tr>
          <td><span class="row" style="gap:7px"><span class="lime">${icon(ic, '', 15)}</span><b>${esc(name)}</b></span></td>
          <td class="fs-11 muted">${esc(desc)}</td>
          <td><a class="link-btn" href="#/${route}" data-nav="${route}">打开 ${icon('chevron-right')}</a></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
  </section>

  <section class="section-grid grid-2">
    <div class="card card--pad">
      ${sectionHead('技术栈', '零运行时依赖，部署简单', '', 'code')}
      <div class="kv">
        <div class="kv__row"><span class="kv__key">运行时</span><span class="kv__val">Node.js 18+（原生 ESM）</span></div>
        <div class="kv__row"><span class="kv__key">服务端</span><span class="kv__val">node:http · 原生 fetch · 无第三方依赖</span></div>
        <div class="kv__row"><span class="kv__key">前端</span><span class="kv__val">原生 ES Modules · 自绘 SVG 图表</span></div>
        <div class="kv__row"><span class="kv__key">地图</span><span class="kv__val">高德栅格瓦片底图 · 自动定位</span></div>
        <div class="kv__row"><span class="kv__key">样式</span><span class="kv__val">CSS 变量设计系统 · 明暗主题</span></div>
        <div class="kv__row"><span class="kv__key">启动</span><span class="kv__val mono">npm start</span></div>
      </div>
    </div>
    <div class="card card--pad">
      ${sectionHead('快捷键与小贴士', '更快的使用方式', '', 'zap')}
      <div class="kv">
        <div class="kv__row"><span class="kv__key">全局搜索</span><span class="kv__val"><kbd class="level-pill mono">Ctrl</kbd> + <kbd class="level-pill mono">K</kbd></span></div>
        <div class="kv__row"><span class="kv__key">搜索玩家</span><span class="kv__val">顶部搜索框输入纯数字 ID</span></div>
        <div class="kv__row"><span class="kv__key">搜索谱面</span><span class="kv__val">顶部搜索框输入中文关键词</span></div>
        <div class="kv__row"><span class="kv__key">切换主题</span><span class="kv__val">右上角太阳 / 月亮图标</span></div>
        <div class="kv__row"><span class="kv__key">机台定位</span><span class="kv__val">进入机台页自动请求定位</span></div>
        <div class="kv__row"><span class="kv__key">拖动地图</span><span class="kv__val">鼠标拖动 / 手机手势 / 滚轮缩放</span></div>
      </div>
    </div>
  </section>

  <section class="section">
    ${sectionHead('安全与免责', '请在使用前阅读', '', 'shield')}
    <div class="section-grid grid-2">
      ${notice('<b>会话安全：</b>登录凭证只保存在运行本项目的本地服务中，浏览器仅持有随机 Session ID。退出登录会立即销毁。请勿在公共电脑上登录，或在使用后清理 <code>data/</code> 目录。', 'lime', 'shield')}
      ${notice('<b>非官方项目：</b>本项目是第三方工具，与胜骅、舞立方官方无隶属关系。所有数据版权归官方所有，请遵守官方用户协议，不要用于商业用途或高频滥用。', 'warn', 'alert')}
    </div>
  </section>

  <section class="section">
    ${sectionHead('赞赏支持', '如果这个工具帮到了你，可以请作者喝杯奶茶', '', 'heart')}
    <div class="card donation-card">
      <img src="/img/donation-qr.png" alt="赞赏码" loading="lazy">
      <div class="donation-card__copy">
        <div class="donation-card__title">感谢每一份支持</div>
        <div class="fs-12 muted">赞赏完全自愿，不影响任何功能使用。你的支持会用于服务器和后续维护。</div>
        <div class="badge badge--amber" style="margin-top:8px">${icon('heart')}灵韵工具箱</div>
      </div>
    </div>
  </section>

  <div class="card card--pad" style="margin-top:22px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">
    <div class="brand__mark" style="width:46px;height:46px;border-radius:13px">${icon('cube')}</div>
    <div style="min-width:0;flex:1"><div style="font-weight:800">灵韵 · 舞立方工具箱</div><div class="fs-11 muted">Built with Node.js · Designed for Dancers · ${esc(new Date().getFullYear())}</div></div>
    <div class="row" style="gap:8px"><span class="badge badge--lime">v${esc(config.version || '1.0.0')}</span><span class="badge">8 大工作流</span></div>
  </div>
  </div>`;
  return () => {};
}
