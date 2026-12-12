/* 标题图制作 —— 纯前端 Canvas 编辑器（舞立方官方 384×128 标题图规格）
 * 特性：实时预览 / 画布拖拽 / 多贴纸图层 / 字体与描边阴影 / 背景 / 多倍导出 / 撤销重做 / 草稿保存
 */
import { esc, icon, pageHead, toast } from '../ui.js';

const SPEC_W = 384;
const SPEC_H = 128;
const STORAGE_KEY = 'lingyun.title.draft.v1';
const SNAP = 4;                // 吸附阈值（逻辑像素）

const FONTS = [
  ['系统默认', '"HarmonyOS Sans SC","MiSans","PingFang SC","Microsoft YaHei",system-ui,sans-serif'],
  ['微软雅黑', '"Microsoft YaHei","PingFang SC",sans-serif'],
  ['思源黑体', '"Source Han Sans SC","Noto Sans SC","Microsoft YaHei",sans-serif'],
  ['黑体', 'SimHei,"Heiti SC",sans-serif'],
  ['宋体', 'SimSun,"Songti SC",serif'],
  ['楷体', 'KaiTi,"Kaiti SC",serif'],
  ['幼圆', 'YouYuan,"Yuanti SC",sans-serif'],
  ['华文行楷', '"STXingkai","华文行楷",serif'],
  ['Impact', 'Impact,"Arial Black",sans-serif'],
  ['Arial', 'Arial,Helvetica,sans-serif'],
];

const WEIGHTS = [[400, '常规'], [500, '中等'], [600, '加粗'], [700, '粗体'], [800, '特粗'], [900, '黑体']];

const TEMPLATES = {
  official: {
    name: '官方默认',
    texts: [
      { id: 'maker', label: '谱师', text: '谱面设计：谱师名称', x: 192, y: 32, size: 16, weight: 800, align: 'center', on: true },
      { id: 'title', label: '歌名', text: '歌曲名称', x: 192, y: 66, size: 26, weight: 600, align: 'center', on: true },
      { id: 'artist', label: '曲师', text: '曲师名称', x: 192, y: 100, size: 12, weight: 700, align: 'center', on: true },
    ],
  },
  big: {
    name: '大字冲击',
    texts: [
      { id: 'maker', label: '谱师', text: 'CHART BY 谱师名称', x: 192, y: 26, size: 12, weight: 700, align: 'center', on: true },
      { id: 'title', label: '歌名', text: '歌曲名称', x: 192, y: 66, size: 36, weight: 900, align: 'center', on: true },
      { id: 'artist', label: '曲师', text: '曲师名称', x: 192, y: 106, size: 11, weight: 500, align: 'center', on: true },
    ],
  },
  left: {
    name: '左对齐',
    texts: [
      { id: 'maker', label: '谱师', text: '谱面设计：谱师名称', x: 18, y: 34, size: 14, weight: 700, align: 'left', on: true },
      { id: 'title', label: '歌名', text: '歌曲名称', x: 18, y: 70, size: 28, weight: 800, align: 'left', on: true },
      { id: 'artist', label: '曲师', text: '曲师名称', x: 18, y: 104, size: 11, weight: 500, align: 'left', on: true },
    ],
  },
};

function defaultState() {
  return {
    scale: 2,
    fontIndex: 0,
    customFont: '',
    bgType: 'none',
    bgColor: '#0b1220',
    bgFrom: '#14243d',
    bgTo: '#050810',
    bgAngle: 135,
    bgImage: '',
    guides: true,
    snap: true,
    autoShrink: true,
    strokeWidth: 2,
    strokeAlpha: 0.54,
    shadowOn: true,
    shadowDistance: 5,
    shadowBlur: 5,
    shadowAngle: 130,
    shadowAlpha: 0.88,
    texts: TEMPLATES.official.texts.map((t) => ({ ...t, color: '#ffffff' })),
    stickers: [],
    selected: null,
  };
}

/* ---------------- 样式 ---------------- */
const STYLE_ID = 'tm-style';
const STYLE = `
.tm { display: grid; grid-template-columns: minmax(0,1fr) 430px; gap: 18px; align-items: start; }
@media (max-width: 1180px) { .tm { grid-template-columns: 1fr; } }
.tm__stage { display: flex; flex-direction: column; gap: 12px; }
.tm__card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; backdrop-filter: blur(12px); }
.tm__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.tm__badges { display: flex; gap: 6px; flex-wrap: wrap; }
.tm__badge { font-size: 11px; font-family: var(--mono); letter-spacing: .04em; color: var(--cyan); background: rgba(56,232,255,.1); border: 1px solid rgba(56,232,255,.28); border-radius: 999px; padding: 3px 9px; }
.tm__badge--lime { color: var(--lime); background: var(--lime-soft); border-color: rgba(182,255,59,.3); }
.tm__badge--pink { color: var(--pink); background: rgba(255,115,181,.12); border-color: rgba(255,115,181,.3); }
.tm__wrap { position: relative; border-radius: 14px; overflow: hidden; border: 1px solid var(--line-strong); box-shadow: 0 18px 40px rgba(0,0,0,.45); touch-action: none; cursor: default; background-color: var(--bg-elevated); background-image: linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%), linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%); background-size: 18px 18px; background-position: 0 0, 9px 9px; }
.tm__wrap canvas { display: block; width: 100%; height: auto; }
.tm__hint { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: var(--faint); background: rgba(5,8,13,.72); border: 1px solid var(--line); border-radius: 999px; padding: 2px 9px; pointer-events: none; transition: opacity .25s; }
.tm__wrap.is-dirty .tm__hint { opacity: 0; }
.tm__actions { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.tm__actions .btn { flex: 1 1 auto; justify-content: center; }
.tm__row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tm__scale { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.tm__panel { display: flex; flex-direction: column; gap: 12px; }
.tm__sec { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 14px 15px 16px; }
.tm__sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.tm__sec-title { font-size: 12px; font-weight: 800; letter-spacing: .12em; color: var(--lime); display: flex; align-items: center; gap: 7px; text-transform: uppercase; }
.tm__sec-title .ico { width: 15px; height: 15px; }
.tm__hint-text { font-size: 11px; color: var(--faint); }
.tm__field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.tm__field:last-child { margin-bottom: 0; }
.tm__label { font-size: 11px; color: var(--muted); font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tm__label b { color: var(--text-soft); font-family: var(--mono); font-weight: 700; }
.tm__grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 480px) { .tm__grid2 { grid-template-columns: 1fr; } }
.tm__text-row { border: 1px solid var(--line); border-radius: 12px; padding: 10px 11px; margin-bottom: 9px; transition: border-color .2s, background .2s; }
.tm__text-row:last-child { margin-bottom: 0; }
.tm__text-row.is-active { border-color: rgba(182,255,59,.5); background: rgba(182,255,59,.05); }
.tm__text-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.tm__text-name { font-size: 12px; font-weight: 800; color: var(--text-soft); min-width: 30px; }
.tm__text-top .input { flex: 1; padding: 8px 10px; font-size: 13px; }
.tm__switch { position: relative; width: 30px; height: 17px; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid transparent; cursor: pointer; flex: none; transition: background .2s; }
.tm__switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%; background: #fff; transition: transform .2s; }
.tm__switch.is-on { background: rgba(182,255,59,.85); }
.tm__switch.is-on::after { transform: translateX(13px); background: #08120a; }
.tm__range { -webkit-appearance: none; appearance: none; width: 100%; height: 22px; background: transparent; cursor: pointer; }
.tm__range::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, rgba(182,255,59,.65), rgba(56,232,255,.35)); }
.tm__range::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 50%; background: var(--lime); box-shadow: 0 0 0 4px rgba(182,255,59,.15); }
.tm__range::-moz-range-track { height: 4px; border-radius: 2px; background: rgba(255,255,255,.18); }
.tm__range::-moz-range-thumb { width: 14px; height: 14px; border: none; border-radius: 50%; background: var(--lime); }
.tm__color { width: 34px; height: 30px; padding: 2px; border-radius: 8px; border: 1px solid var(--line-strong); background: var(--surface-2); cursor: pointer; }
.tm__seg { display: inline-flex; padding: 3px; gap: 3px; background: rgba(255,255,255,.05); border: 1px solid var(--line); border-radius: 10px; }
.tm__seg button { border: 0; background: transparent; color: var(--muted); font-size: 11.5px; font-weight: 700; padding: 5px 10px; border-radius: 7px; cursor: pointer; font-family: inherit; }
.tm__seg button.is-on { background: var(--lime); color: #08120a; }
.tm__stickers { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.tm__sticker { position: relative; width: 60px; height: 60px; border-radius: 10px; border: 1px solid var(--line-strong); background: rgba(0,0,0,.28); cursor: pointer; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.tm__sticker img { max-width: 100%; max-height: 100%; object-fit: contain; pointer-events: none; }
.tm__sticker.is-active { border-color: var(--lime); box-shadow: 0 0 0 2px rgba(182,255,59,.25); }
.tm__sticker-add { width: 60px; height: 60px; border-radius: 10px; border: 1px dashed var(--line-strong); background: rgba(255,255,255,.03); color: var(--muted); font-size: 20px; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.tm__sticker-add:hover { border-color: var(--lime); color: var(--lime); }
.tm__tip { font-size: 11.5px; color: var(--faint); line-height: 1.7; margin-top: 10px; }
.tm__kbd { font-family: var(--mono); font-size: 10.5px; border: 1px solid var(--line-strong); border-radius: 5px; padding: 1px 5px; color: var(--text-soft); }
.tm__empty { font-size: 12px; color: var(--faint); padding: 6px 0; }
.tm__swatches { display: flex; gap: 6px; flex-wrap: wrap; }
.tm__swatch { width: 22px; height: 22px; border-radius: 6px; border: 1px solid rgba(255,255,255,.25); cursor: pointer; }
.tm__list { margin: 10px 0 0; padding-left: 16px; font-size: 12px; line-height: 1.8; color: var(--muted); }
.tm__list li { margin-bottom: 5px; }
.tm__list b { color: var(--text-soft); }
.tm__info { display: flex; flex-direction: column; gap: 2px; }
.tm__info .tm__sec-title { margin-bottom: 2px; }

/* 吸顶迷你预览：主预览滚出视口后从顶部滑出 */
.tm__float {
  position: fixed; left: 0; right: 0;
  top: var(--tm-top, 78px);
  z-index: 35;
  display: flex; justify-content: center;
  padding: 0 14px;
  pointer-events: none;
  opacity: 0;
  transform: translateY(-18px);
  transition: opacity .22s ease, transform .22s ease;
}
.tm__float.is-visible { opacity: 1; transform: translateY(0); pointer-events: auto; }
.tm__float-bar {
  width: 100%; max-width: 760px;
  display: flex; align-items: center; gap: 12px;
  padding: 9px 10px 9px 12px;
  border-radius: 16px;
  background: var(--surface-solid);
  border: 1px solid var(--line-strong);
  box-shadow: 0 22px 48px rgba(0,0,0,.55);
}
.tm__float-thumb {
  flex: none; width: 156px;
  border-radius: 9px; overflow: hidden;
  border: 1px solid var(--line);
  background-color: var(--bg-elevated);
  background-image: linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%), linear-gradient(45deg, var(--surface-3) 25%, transparent 25%, transparent 75%, var(--surface-3) 75%);
  background-size: 10px 10px; background-position: 0 0, 5px 5px;
  cursor: zoom-in;
}
.tm__float-thumb canvas { display: block; width: 100%; height: auto; }
.tm__float-text { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.tm__float-text b { font-size: 12.5px; color: var(--text); font-weight: 800; letter-spacing: .02em; }
.tm__float-text span { font-size: 11px; color: var(--faint); font-family: var(--mono); letter-spacing: .02em; }
.tm__float-actions { margin-left: auto; display: flex; gap: 6px; flex: none; }
.tm__float-actions .btn { padding: 6px 12px; font-size: 12px; }
@media (max-width: 620px) {
  .tm__float-bar { gap: 9px; padding: 7px 8px; }
  .tm__float-thumb { width: 104px; }
  .tm__float-text b { font-size: 11.5px; }
  .tm__float-text span { font-size: 10px; }
  .tm__float-actions .btn:first-child { display: none; }
}
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = STYLE;
  document.head.appendChild(el);
}

/* ---------------- 工具函数 ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 10) / 10;

function fontStack(state) {
  if (state.fontIndex === -1) return state.customFont ? `"${state.customFont}",sans-serif` : FONTS[0][1];
  return (FONTS[state.fontIndex] || FONTS[0])[1];
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let current = '';
  for (const ch of String(text)) {
    const test = current + ch;
    if (ctx.measureText(test).width <= maxWidth || !current) current = test;
    else { lines.push(current); current = ch; }
    if (maxLines && lines.length >= maxLines) break;
  }
  if (current) lines.push(current);
  return lines;
}

/* ---------------- 页面 ---------------- */
export function renderTitleMaker(view, ctx2) {
  ensureStyle();
  const state = loadState();
  let history = [];
  let future = [];
  let dragging = null;
  let rafId = 0;
  let saveTimer = 0;

  view.innerHTML = `${pageHead({
    kicker: 'MAKER TOOLKIT',
    title: '标题图制作',
    desc: '按舞立方官方 384×128 规格生成标题图：文字、描边、阴影、贴纸与背景全部在浏览器本地合成，不上传任何文件。',
    actions: `<a class="btn btn--soft btn--sm" href="#/toolkit" data-nav="toolkit">${icon('arrow-right')}返回工具栏</a>`,
  })}
  <div class="tm rise">
    <div class="tm__stage">
      <div class="tm__card">
        <div class="tm__head">
          <div class="tm__badges">
            <span class="tm__badge">384 × 128</span>
            <span class="tm__badge tm__badge--lime" id="tmScaleBadge">导出 768 × 256</span>
            <span class="tm__badge tm__badge--pink" id="tmStickerBadge" hidden>贴纸 0</span>
          </div>
          <div class="tm__row">
            <label class="check"><input type="checkbox" id="tmGuides" ${state.guides ? 'checked' : ''}> 参考线</label>
            <label class="check"><input type="checkbox" id="tmSnap" ${state.snap ? 'checked' : ''}> 吸附</label>
          </div>
        </div>
        <div class="tm__wrap" id="tmWrap">
          <canvas id="tmCanvas" width="${SPEC_W * state.scale}" height="${SPEC_H * state.scale}"></canvas>
          <div class="tm__hint" id="tmHint">拖动画布中的文字 / 贴纸即可移动</div>
        </div>
        <div class="tm__actions">
          <button class="btn btn--primary" type="button" id="tmDownload">${icon('download')}下载 PNG</button>
          <button class="btn btn--soft" type="button" id="tmCopy">${icon('copy')}复制</button>
          <button class="btn btn--ghost" type="button" id="tmReset">${icon('refresh')}重置</button>
        </div>
        <div class="tm__row" style="margin-top:12px;justify-content:space-between">
          <div class="tm__scale">
            <span>导出倍数</span>
            <div class="tm__seg" id="tmScaleSeg">
              ${[1, 2, 4].map((n) => `<button type="button" data-scale="${n}" class="${state.scale === n ? 'is-on' : ''}">${n}×</button>`).join('')}
            </div>
          </div>
          <span class="fs-11 faint" id="tmSizeHint">${SPEC_W * state.scale} × ${SPEC_H * state.scale} px</span>
        </div>
      </div>
      <div class="tm__card tm__info">
        <div class="tm__sec-title">${icon('info')}规格与快捷键</div>
        <ul class="tm__list">
          <li>官方标题图规格为 <b>384 × 128</b>，导出倍数决定实际像素：2× = 768×256，4× = 1536×512，避免在机台上发糊。</li>
          <li>文字默认居中，直接在画布上拖动即可；靠近中线会自动吸附并出现参考线。</li>
          <li><span class="tm__kbd">Ctrl</span> + <span class="tm__kbd">Z</span> 撤销 · <span class="tm__kbd">Ctrl</span> + <span class="tm__kbd">S</span> 导出 · <span class="tm__kbd">Delete</span> 删除贴纸 · 方向键微调 1px（按住 Shift 为 10px）。</li>
          <li>草稿自动保存在本机浏览器，换设备或清缓存后不会同步；贴纸与背景图都只留在本地。</li>
        </ul>
      </div>
    </div>

    <div class="tm__panel">
      <section class="tm__sec">
        <div class="tm__sec-head">
          <div class="tm__sec-title">${icon('edit')}文字内容</div>
          <div class="tm__seg" id="tmTemplateSeg">
            ${Object.entries(TEMPLATES).map(([key, t]) => `<button type="button" data-tpl="${key}">${esc(t.name)}</button>`).join('')}
          </div>
        </div>
        <div id="tmTextRows"></div>
      </section>

      <section class="tm__sec">
        <div class="tm__sec-head">
          <div class="tm__sec-title">${icon('sliders')}字体与效果</div>
          <span class="tm__hint-text">全局生效</span>
        </div>
        <div class="tm__field">
          <label class="tm__label">字体</label>
          <select class="select" id="tmFont">
            ${FONTS.map(([name], i) => `<option value="${i}" ${state.fontIndex === i ? 'selected' : ''}>${esc(name)}</option>`).join('')}
            <option value="-1" ${state.fontIndex === -1 ? 'selected' : ''}>自定义字体…</option>
          </select>
          <input class="input" id="tmCustomFont" placeholder="输入系统已安装的字体名，例如 华文行楷" value="${esc(state.customFont)}" style="${state.fontIndex === -1 ? '' : 'display:none'}">
        </div>
        <div class="tm__grid2">
          <div class="tm__field">
            <label class="tm__label">描边粗细 <b id="tmStrokeV">${state.strokeWidth}px</b></label>
            <input class="tm__range" type="range" id="tmStroke" min="0" max="6" step="0.5" value="${state.strokeWidth}">
          </div>
          <div class="tm__field">
            <label class="tm__label">描边不透明度 <b id="tmStrokeAV">${Math.round(state.strokeAlpha * 100)}%</b></label>
            <input class="tm__range" type="range" id="tmStrokeA" min="0" max="100" value="${Math.round(state.strokeAlpha * 100)}">
          </div>
        </div>
        <label class="check" style="margin:2px 0 10px"><input type="checkbox" id="tmShadowOn" ${state.shadowOn ? 'checked' : ''}> 文字投影</label>
        <div class="tm__grid2">
          <div class="tm__field">
            <label class="tm__label">投影距离 <b id="tmShadowDV">${state.shadowDistance}</b></label>
            <input class="tm__range" type="range" id="tmShadowD" min="0" max="14" value="${state.shadowDistance}">
          </div>
          <div class="tm__field">
            <label class="tm__label">投影模糊 <b id="tmShadowBV">${state.shadowBlur}</b></label>
            <input class="tm__range" type="range" id="tmShadowB" min="0" max="16" value="${state.shadowBlur}">
          </div>
          <div class="tm__field">
            <label class="tm__label">投影方向 <b id="tmShadowAV">${state.shadowAngle}°</b></label>
            <input class="tm__range" type="range" id="tmShadowA" min="0" max="360" value="${state.shadowAngle}">
          </div>
          <div class="tm__field">
            <label class="tm__label">投影浓度 <b id="tmShadowOV">${Math.round(state.shadowAlpha * 100)}%</b></label>
            <input class="tm__range" type="range" id="tmShadowO" min="0" max="100" value="${Math.round(state.shadowAlpha * 100)}">
          </div>
        </div>
        <label class="check"><input type="checkbox" id="tmShrink" ${state.autoShrink ? 'checked' : ''}> 超长文字自动缩小</label>
      </section>

      <section class="tm__sec">
        <div class="tm__sec-head">
          <div class="tm__sec-title">${icon('image')}背景</div>
          <span class="tm__hint-text">默认透明</span>
        </div>
        <div class="tm__seg" id="tmBgSeg" style="margin-bottom:10px">
          ${[['none', '透明'], ['color', '纯色'], ['gradient', '渐变'], ['image', '图片']].map(([k, n]) => `<button type="button" data-bg="${k}" class="${state.bgType === k ? 'is-on' : ''}">${n}</button>`).join('')}
        </div>
        <div id="tmBgColorRow" class="tm__field" style="${state.bgType === 'color' ? '' : 'display:none'}">
          <label class="tm__label">背景色</label>
          <input class="tm__color" type="color" id="tmBgColor" value="${state.bgColor}">
        </div>
        <div id="tmBgGradRow" style="${state.bgType === 'gradient' ? '' : 'display:none'}">
          <div class="tm__grid2">
            <div class="tm__field"><label class="tm__label">起始色</label><input class="tm__color" type="color" id="tmBgFrom" value="${state.bgFrom}"></div>
            <div class="tm__field"><label class="tm__label">结束色</label><input class="tm__color" type="color" id="tmBgTo" value="${state.bgTo}"></div>
          </div>
          <div class="tm__field">
            <label class="tm__label">渐变角度 <b id="tmBgAngleV">${state.bgAngle}°</b></label>
            <input class="tm__range" type="range" id="tmBgAngle" min="0" max="360" value="${state.bgAngle}">
          </div>
        </div>
        <div id="tmBgImageRow" style="${state.bgType === 'image' ? '' : 'display:none'}">
          <button class="btn btn--soft btn--sm" type="button" id="tmBgPick">${icon('upload')}选择背景图</button>
          <span class="fs-11 faint" style="margin-left:8px">自动铺满并居中裁切</span>
        </div>
      </section>

      <section class="tm__sec">
        <div class="tm__sec-head">
          <div class="tm__sec-title">${icon('layers')}贴纸图层</div>
          <span class="tm__hint-text">可拖拽 / 多图层</span>
        </div>
        <input type="file" id="tmStickerInput" accept="image/*" multiple hidden>
        <div class="tm__stickers" id="tmStickers"></div>
        <div id="tmStickerPanel" style="margin-top:12px;display:none">
          <div class="tm__grid2">
            <div class="tm__field">
              <label class="tm__label">大小 <b id="tmSv">100%</b></label>
              <input class="tm__range" type="range" id="tmSize" min="10" max="300" value="100">
            </div>
            <div class="tm__field">
              <label class="tm__label">旋转 <b id="tmRv">0°</b></label>
              <input class="tm__range" type="range" id="tmRotate" min="0" max="360" value="0">
            </div>
            <div class="tm__field">
              <label class="tm__label">不透明度 <b id="tmOv">100%</b></label>
              <input class="tm__range" type="range" id="tmOpacity" min="10" max="100" value="100">
            </div>
            <div class="tm__field">
              <label class="tm__label">图层操作</label>
              <div class="tm__seg" id="tmStickerActions" style="flex-wrap:wrap">
                <button type="button" data-act="up">上移</button>
                <button type="button" data-act="down">下移</button>
                <button type="button" data-act="dup">复制</button>
                <button type="button" data-act="del">删除</button>
              </div>
            </div>
          </div>
        </div>
        <div class="tm__tip">
          点击贴纸选中后可直接在画布上拖动；<span class="tm__kbd">Delete</span> 删除，<span class="tm__kbd">Ctrl</span>+<span class="tm__kbd">Z</span> 撤销。
        </div>
      </section>
    </div>
  </div>`;

  /* ---------- 元素引用 ---------- */
  const canvas = view.querySelector('#tmCanvas');
  const ctx = canvas.getContext('2d');
  const wrap = view.querySelector('#tmWrap');
  const hint = view.querySelector('#tmHint');

  /* ---------- 吸顶迷你预览：主预览滚出视口时吸附顶部 ---------- */
  const float = document.createElement('div');
  float.className = 'tm__float';
  float.setAttribute('aria-hidden', 'true');
  float.innerHTML = `<div class="tm__float-bar">
    <div class="tm__float-thumb" id="tmFloatThumb" title="点击回到编辑区">
      <canvas id="tmFloatCanvas" width="768" height="256"></canvas>
    </div>
    <div class="tm__float-text">
      <b>标题图预览</b>
      <span id="tmFloatMeta">${SPEC_W * state.scale} × ${SPEC_H * state.scale} px</span>
    </div>
    <div class="tm__float-actions">
      <button class="btn btn--soft" type="button" id="tmFloatBack">回到编辑</button>
      <button class="btn btn--primary" type="button" id="tmFloatDownload">下载</button>
    </div>
  </div>`;
  document.body.appendChild(float);
  const floatCanvas = float.querySelector('#tmFloatCanvas');
  const floatCtx = floatCanvas.getContext('2d');
  const floatMeta = float.querySelector('#tmFloatMeta');
  let floatShown = false;
  let floatRaf = 0;

  const backToEditor = () => {
    const rect = wrap.getBoundingClientRect();
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 24), behavior: 'smooth' });
  };

  function paintFloat() {
    if (!floatShown || !canvas.width) return;
    const w = floatCanvas.width;
    const h = floatCanvas.height;
    floatCtx.clearRect(0, 0, w, h);
    floatCtx.imageSmoothingQuality = 'high';
    floatCtx.drawImage(canvas, 0, 0, w, h);
  }

  function syncFloat() {
    const bar = document.querySelector('.topbar');
    const topH = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
    float.style.setProperty('--tm-top', `${Math.max(0, topH) + 8}px`);
    const rect = wrap.getBoundingClientRect();
    const visibleTop = Math.max(rect.top, topH);
    const visibleBottom = Math.min(rect.bottom, window.innerHeight);
    const ratio = rect.height > 0 ? Math.max(0, visibleBottom - visibleTop) / rect.height : 0;
    const show = ratio < 0.35 && window.scrollY > 120;
    if (show === floatShown) {
      if (show) paintFloat();
      return;
    }
    floatShown = show;
    float.classList.toggle('is-visible', show);
    float.setAttribute('aria-hidden', show ? 'false' : 'true');
    floatMeta.textContent = `${SPEC_W * state.scale} × ${SPEC_H * state.scale} px`;
    if (show) paintFloat();
  }

  const onFloatScroll = () => {
    if (floatRaf) return;
    floatRaf = requestAnimationFrame(() => { floatRaf = 0; syncFloat(); });
  };
  window.addEventListener('scroll', onFloatScroll, { passive: true });
  window.addEventListener('resize', onFloatScroll);
  float.querySelector('#tmFloatDownload')?.addEventListener('click', () => downloadPng());
  float.querySelector('#tmFloatBack')?.addEventListener('click', backToEditor);
  float.querySelector('#tmFloatThumb')?.addEventListener('click', backToEditor);

  /* ---------- 状态 ---------- */
  const snap = () => JSON.stringify({
    ...state,
    stickers: state.stickers.map((s) => ({ id: s.id, src: s.src, x: s.x, y: s.y, size: s.size, rotate: s.rotate, opacity: s.opacity })),
  });

  const restore = (json) => {
    const data = JSON.parse(json);
    Object.assign(state, data);
    state.stickers = (data.stickers || []).map((s) => ({ ...s, img: makeImage(s.src) }));
    state.selected = null;
    syncControls();
    draw();
  };

  const commit = () => {
    const current = snap();
    if (history[history.length - 1] !== current) {
      history.push(current);
      if (history.length > 20) history.shift();
      future = [];
    }
    scheduleSave();
  };

  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 600);
  };

  const saveDraft = () => {
    try {
      const data = snap();
      if (data.length > 3_500_000) return;
      localStorage.setItem(STORAGE_KEY, data);
    } catch { /* 忽略配额错误 */ }
  };

  /* ---------- 画布绘制 ---------- */
  function makeImage(src) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { scheduleDraw(); };
    img.src = src;
    return img;
  }

  function scheduleDraw() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; draw(); });
  }

  function textMetrics(item) {
    const font = fontStack(state);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let size = item.size;
    ctx.font = `${item.weight} ${size}px ${font}`;
    const maxWidth = SPEC_W - 24;
    let lines = wrapLines(ctx, item.text || '', maxWidth, 3);
    let width = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (state.autoShrink && width > maxWidth) {
      const ratio = maxWidth / width;
      size = Math.max(7, Math.floor(size * ratio));
      ctx.font = `${item.weight} ${size}px ${font}`;
      lines = wrapLines(ctx, item.text || '', maxWidth, 3);
      width = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    }
    ctx.restore();
    const lineHeight = size * 1.18;
    return { lines, width, height: lines.length * lineHeight, lineHeight, size, font };
  }

  function textBox(item) {
    const m = textMetrics(item);
    const left = item.align === 'center' ? item.x - m.width / 2 : item.align === 'right' ? item.x - m.width : item.x;
    const top = item.y - m.height / 2;
    return { x: left, y: top, w: m.width, h: m.height, m };
  }

  function drawTextItem(item) {
    if (!item.on) return;
    const m = textMetrics(item);
    ctx.save();
    ctx.font = `${item.weight} ${m.size}px ${m.font}`;
    ctx.textAlign = item.align;
    ctx.textBaseline = 'middle';
    if (state.shadowOn) {
      const rad = (state.shadowAngle * Math.PI) / 180;
      ctx.shadowColor = `rgba(0,0,0,${state.shadowAlpha})`;
      ctx.shadowBlur = state.shadowBlur;
      ctx.shadowOffsetX = Math.cos(rad) * state.shadowDistance;
      ctx.shadowOffsetY = Math.sin(rad) * state.shadowDistance;
    }
    const startY = item.y - ((m.lines.length - 1) * m.lineHeight) / 2;
    m.lines.forEach((line, index) => {
      const y = startY + index * m.lineHeight;
      if (state.strokeWidth > 0) {
        ctx.save();
        ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        ctx.strokeStyle = `rgba(0,0,0,${state.strokeAlpha})`;
        ctx.lineWidth = state.strokeWidth;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(line, item.x, y);
        ctx.restore();
      }
      ctx.fillStyle = item.color || '#ffffff';
      ctx.fillText(line, item.x, y);
    });
    ctx.restore();
  }

  function drawBackground() {
    if (state.bgType === 'color') {
      ctx.fillStyle = state.bgColor;
      ctx.fillRect(0, 0, SPEC_W, SPEC_H);
      return;
    }
    if (state.bgType === 'gradient') {
      const rad = (state.bgAngle * Math.PI) / 180;
      const cx = SPEC_W / 2, cy = SPEC_H / 2;
      const dx = Math.cos(rad) * SPEC_W / 2, dy = Math.sin(rad) * SPEC_W / 2;
      const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      g.addColorStop(0, state.bgFrom);
      g.addColorStop(1, state.bgTo);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, SPEC_W, SPEC_H);
      return;
    }
    if (state.bgType === 'image' && state.bgImage) {
      const img = imageCache.get(state.bgImage);
      if (img && img.complete && img.naturalWidth) {
        const scale = Math.max(SPEC_W / img.naturalWidth, SPEC_H / img.naturalHeight);
        const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
        ctx.drawImage(img, (SPEC_W - w) / 2, (SPEC_H - h) / 2, w, h);
      }
    }
  }

  const imageCache = new Map();
  function cachedImage(src) {
    let img = imageCache.get(src);
    if (!img) {
      img = makeImage(src);
      imageCache.set(src, img);
    }
    return img;
  }

  function stickerBox(sticker) {
    const img = sticker.img;
    if (!img || !img.complete || !img.naturalWidth) return { x: sticker.x - 10, y: sticker.y - 10, w: 20, h: 20 };
    const scale = sticker.size / 100;
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    return { x: sticker.x - w / 2, y: sticker.y - h / 2, w, h };
  }

  function drawSticker(sticker) {
    const img = sticker.img;
    if (!img || !img.complete || !img.naturalWidth) return;
    const scale = sticker.size / 100;
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.save();
    ctx.globalAlpha = sticker.opacity / 100;
    ctx.translate(sticker.x, sticker.y);
    ctx.rotate((sticker.rotate * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function drawSelection() {
    const sel = state.selected;
    if (!sel) return;
    let box = null;
    if (sel.type === 'text') {
      const item = state.texts.find((t) => t.id === sel.id);
      if (item && item.on) { const b = textBox(item); box = { x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 }; }
    } else {
      const st = state.stickers.find((s) => s.id === sel.id);
      if (st) { const b = stickerBox(st); box = { x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 }; }
    }
    if (!box) return;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(182,255,59,.95)';
    ctx.strokeRect(box.x, box.y, Math.max(6, box.w), Math.max(6, box.h));
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(182,255,59,.9)';
    [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]].forEach(([hx, hy]) => {
      ctx.fillRect(hx - 2, hy - 2, 4, 4);
    });
    ctx.restore();
  }

  function drawGuides() {
    if (!state.guides) return;
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    if (dragging?.guideX) { ctx.strokeStyle = 'rgba(56,232,255,.85)'; ctx.beginPath(); ctx.moveTo(SPEC_W / 2, 0); ctx.lineTo(SPEC_W / 2, SPEC_H); ctx.stroke(); }
    if (dragging?.guideY) { ctx.strokeStyle = 'rgba(56,232,255,.85)'; ctx.beginPath(); ctx.moveTo(0, SPEC_H / 2); ctx.lineTo(SPEC_W, SPEC_H / 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.strokeRect(1, 1, SPEC_W - 2, SPEC_H - 2);
    ctx.setLineDash([]);
    ctx.restore();
  }

  function draw() {
    const size = state.scale;
    if (canvas.width !== SPEC_W * size || canvas.height !== SPEC_H * size) {
      canvas.width = SPEC_W * size;
      canvas.height = SPEC_H * size;
      view.querySelector('#tmScaleBadge').textContent = `导出 ${SPEC_W * size} × ${SPEC_H * size}`;
      view.querySelector('#tmSizeHint').textContent = `${SPEC_W * size} × ${SPEC_H * size} px`;
    }
    ctx.setTransform(size, 0, 0, size, 0, 0);
    ctx.clearRect(0, 0, SPEC_W, SPEC_H);
    drawBackground();
    state.stickers.forEach(drawSticker);
    state.texts.forEach(drawTextItem);
    drawSelection();
    drawGuides();
    if (floatShown) paintFloat();
  }

  /* ---------- 控件同步 ---------- */
  function renderTextRows() {
    const box = view.querySelector('#tmTextRows');
    box.innerHTML = state.texts.map((item) => `
      <div class="tm__text-row ${state.selected?.type === 'text' && state.selected.id === item.id ? 'is-active' : ''}" data-text="${item.id}">
        <div class="tm__text-top">
          <span class="tm__text-name">${esc(item.label)}</span>
          <input class="input" data-field="text" data-id="${item.id}" value="${esc(item.text)}" maxlength="60" placeholder="${esc(item.label)}">
          <button class="tm__switch ${item.on ? 'is-on' : ''}" type="button" data-toggle="${item.id}" title="显示 / 隐藏"></button>
        </div>
        <div class="tm__grid2">
          <div class="tm__field" style="margin:0">
            <label class="tm__label">字号 <b>${item.size}px</b></label>
            <input class="tm__range" type="range" min="6" max="44" value="${item.size}" data-size="${item.id}">
          </div>
          <div class="tm__field" style="margin:0">
            <label class="tm__label">字重</label>
            <select class="select" data-weight="${item.id}" style="padding:6px 30px 6px 9px;font-size:12px">
              ${WEIGHTS.map(([w, n]) => `<option value="${w}" ${item.weight === w ? 'selected' : ''}>${n} ${w}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="tm__row" style="margin-top:8px">
          <input class="tm__color" type="color" data-color="${item.id}" value="${item.color}" title="文字颜色">
          <div class="tm__seg" data-align="${item.id}">
            ${[['left', '左'], ['center', '中'], ['right', '右']].map(([a, n]) => `<button type="button" data-align-val="${a}" class="${item.align === a ? 'is-on' : ''}">${n}</button>`).join('')}
          </div>
          <span class="fs-11 faint" style="margin-left:auto">X ${Math.round(item.x)} · Y ${Math.round(item.y)}</span>
        </div>
      </div>`).join('');
  }

  function renderStickers() {
    const box = view.querySelector('#tmStickers');
    const badge = view.querySelector('#tmStickerBadge');
    if (state.stickers.length) {
      badge.hidden = false;
      badge.textContent = `贴纸 ${state.stickers.length}`;
    } else {
      badge.hidden = true;
    }
    box.innerHTML = state.stickers.map((st, i) => `
      <div class="tm__sticker ${state.selected?.type === 'sticker' && state.selected.id === st.id ? 'is-active' : ''}" data-sticker="${st.id}" title="图层 ${i + 1}">
        <img src="${st.src}" alt="">
      </div>`).join('') + `<button class="tm__sticker-add" type="button" id="tmStickerAdd" title="添加贴纸">+</button>`;
    view.querySelector('#tmStickerAdd')?.addEventListener('click', () => view.querySelector('#tmStickerInput').click());
  }

  function syncStickerPanel() {
    const panel = view.querySelector('#tmStickerPanel');
    const st = state.selected?.type === 'sticker' ? state.stickers.find((s) => s.id === state.selected.id) : null;
    panel.style.display = st ? '' : 'none';
    if (!st) return;
    view.querySelector('#tmSize').value = st.size;
    view.querySelector('#tmRotate').value = st.rotate;
    view.querySelector('#tmOpacity').value = st.opacity;
    view.querySelector('#tmSv').textContent = `${Math.round(st.size)}%`;
    view.querySelector('#tmRv').textContent = `${Math.round(st.rotate)}°`;
    view.querySelector('#tmOv').textContent = `${Math.round(st.opacity)}%`;
  }

  function syncControls() {
    view.querySelector('#tmGuides').checked = state.guides;
    view.querySelector('#tmSnap').checked = state.snap;
    view.querySelector('#tmFont').value = String(state.fontIndex);
    view.querySelector('#tmCustomFont').value = state.customFont;
    view.querySelector('#tmCustomFont').style.display = state.fontIndex === -1 ? '' : 'none';
    view.querySelector('#tmStroke').value = state.strokeWidth;
    view.querySelector('#tmStrokeV').textContent = `${state.strokeWidth}px`;
    view.querySelector('#tmStrokeA').value = Math.round(state.strokeAlpha * 100);
    view.querySelector('#tmStrokeAV').textContent = `${Math.round(state.strokeAlpha * 100)}%`;
    view.querySelector('#tmShadowOn').checked = state.shadowOn;
    view.querySelector('#tmShadowD').value = state.shadowDistance;
    view.querySelector('#tmShadowDV').textContent = state.shadowDistance;
    view.querySelector('#tmShadowB').value = state.shadowBlur;
    view.querySelector('#tmShadowBV').textContent = state.shadowBlur;
    view.querySelector('#tmShadowA').value = state.shadowAngle;
    view.querySelector('#tmShadowAV').textContent = `${state.shadowAngle}°`;
    view.querySelector('#tmShadowO').value = Math.round(state.shadowAlpha * 100);
    view.querySelector('#tmShadowOV').textContent = `${Math.round(state.shadowAlpha * 100)}%`;
    view.querySelector('#tmShrink').checked = state.autoShrink;
    view.querySelector('#tmBgSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.bg === state.bgType));
    view.querySelector('#tmBgColorRow').style.display = state.bgType === 'color' ? '' : 'none';
    view.querySelector('#tmBgGradRow').style.display = state.bgType === 'gradient' ? '' : 'none';
    view.querySelector('#tmBgImageRow').style.display = state.bgType === 'image' ? '' : 'none';
    view.querySelector('#tmBgColor').value = state.bgColor;
    view.querySelector('#tmBgFrom').value = state.bgFrom;
    view.querySelector('#tmBgTo').value = state.bgTo;
    view.querySelector('#tmBgAngle').value = state.bgAngle;
    view.querySelector('#tmBgAngleV').textContent = `${state.bgAngle}°`;
    view.querySelectorAll('#tmScaleSeg button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.scale) === state.scale));
    renderTextRows();
    renderStickers();
    syncStickerPanel();
  }

  /* ---------- 交互：选择 / 拖拽 ---------- */
  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * SPEC_W,
      y: ((event.clientY - rect.top) / rect.height) * SPEC_H,
    };
  }

  function hitTest(point) {
    for (let i = state.stickers.length - 1; i >= 0; i--) {
      const st = state.stickers[i];
      const b = stickerBox(st);
      const rad = (-st.rotate * Math.PI) / 180;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const dx = point.x - cx, dy = point.y - cy;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(rx) <= b.w / 2 + 2 && Math.abs(ry) <= b.h / 2 + 2) return { type: 'sticker', id: st.id };
    }
    for (let i = state.texts.length - 1; i >= 0; i--) {
      const item = state.texts[i];
      if (!item.on) continue;
      const b = textBox(item);
      if (point.x >= b.x - 3 && point.x <= b.x + b.w + 3 && point.y >= b.y - 3 && point.y <= b.y + b.h + 3) return { type: 'text', id: item.id };
    }
    return null;
  }

  function selectTarget(target) {
    state.selected = target;
    renderTextRows();
    renderStickers();
    syncStickerPanel();
    scheduleDraw();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const point = pointFromEvent(event);
    const target = hitTest(point);
    if (!target) { selectTarget(null); return; }
    selectTarget(target);
    const item = target.type === 'text'
      ? state.texts.find((t) => t.id === target.id)
      : state.stickers.find((s) => s.id === target.id);
    if (!item) return;
    canvas.setPointerCapture(event.pointerId);
    dragging = { type: target.type, id: target.id, dx: item.x - point.x, dy: item.y - point.y, moved: false, guideX: false, guideY: false };
    wrap.classList.add('is-dirty');
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointFromEvent(event);
    if (!dragging) {
      const target = hitTest(point);
      canvas.style.cursor = target ? 'grab' : 'default';
      return;
    }
    const item = dragging.type === 'text'
      ? state.texts.find((t) => t.id === dragging.id)
      : state.stickers.find((s) => s.id === dragging.id);
    if (!item) return;
    let x = point.x + dragging.dx;
    let y = point.y + dragging.dy;
    dragging.guideX = false;
    dragging.guideY = false;
    if (state.snap) {
      if (Math.abs(x - SPEC_W / 2) <= SNAP) { x = SPEC_W / 2; dragging.guideX = true; }
      if (Math.abs(y - SPEC_H / 2) <= SNAP) { y = SPEC_H / 2; dragging.guideY = true; }
      if (Math.abs(x - 0) <= SNAP) x = 0;
      if (Math.abs(x - SPEC_W) <= SNAP) x = SPEC_W;
    }
    item.x = clamp(round1(x), 0, SPEC_W);
    item.y = clamp(round1(y), 0, SPEC_H);
    dragging.moved = true;
    canvas.style.cursor = 'grabbing';
    scheduleDraw();
    if (dragging.type === 'text') {
      const row = view.querySelector(`[data-text="${dragging.id}"] .fs-11`);
      if (row) row.textContent = `X ${Math.round(item.x)} · Y ${Math.round(item.y)}`;
    }
  });

  const endDrag = () => {
    if (!dragging) return;
    const moved = dragging.moved;
    dragging = null;
    canvas.style.cursor = 'grab';
    if (moved) { commit(); scheduleDraw(); }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { if (!dragging) canvas.style.cursor = 'default'; });

  /* ---------- 交互：表单 ---------- */
  view.querySelector('#tmTextRows').addEventListener('input', (event) => {
    const input = event.target.closest('[data-field="text"]');
    if (input) {
      const item = state.texts.find((t) => t.id === input.dataset.id);
      if (item) { item.text = input.value; scheduleDraw(); }
      return;
    }
    const size = event.target.closest('[data-size]');
    if (size) {
      const item = state.texts.find((t) => t.id === size.dataset.size);
      if (item) {
        item.size = Number(size.value);
        size.closest('.tm__field').querySelector('b').textContent = `${item.size}px`;
        scheduleDraw();
      }
    }
  });
  view.querySelector('#tmTextRows').addEventListener('change', (event) => {
    const weight = event.target.closest('[data-weight]');
    if (weight) {
      const item = state.texts.find((t) => t.id === weight.dataset.weight);
      if (item) { item.weight = Number(weight.value); scheduleDraw(); commit(); }
      return;
    }
    const color = event.target.closest('[data-color]');
    if (color) {
      const item = state.texts.find((t) => t.id === color.dataset.color);
      if (item) { item.color = color.value; scheduleDraw(); commit(); }
      return;
    }
    if (event.target.closest('[data-field="text"]')) commit();
  });
  view.querySelector('#tmTextRows').addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      const item = state.texts.find((t) => t.id === toggle.dataset.toggle);
      if (item) { item.on = !item.on; syncControls(); scheduleDraw(); commit(); }
      return;
    }
    const align = event.target.closest('[data-align-val]');
    if (align) {
      const holder = align.closest('[data-align]');
      const item = state.texts.find((t) => t.id === holder.dataset.align);
      if (item) { item.align = align.dataset.alignVal; syncControls(); scheduleDraw(); commit(); }
      return;
    }
    const row = event.target.closest('[data-text]');
    if (row && !event.target.closest('input,select,button')) {
      selectTarget({ type: 'text', id: row.dataset.text });
    }
  });

  const onRange = (id, key, after) => {
    const el = view.querySelector(id);
    el.addEventListener('input', () => {
      state[key] = Number(el.value);
      after?.();
      scheduleDraw();
    });
    el.addEventListener('change', () => commit());
  };
  onRange('#tmStroke', 'strokeWidth', () => { view.querySelector('#tmStrokeV').textContent = `${state.strokeWidth}px`; });
  view.querySelector('#tmStrokeA').addEventListener('input', (event) => {
    state.strokeAlpha = Number(event.target.value) / 100;
    view.querySelector('#tmStrokeAV').textContent = `${Math.round(state.strokeAlpha * 100)}%`;
    scheduleDraw();
  });
  view.querySelector('#tmStrokeA').addEventListener('change', commit);
  onRange('#tmShadowD', 'shadowDistance', () => { view.querySelector('#tmShadowDV').textContent = state.shadowDistance; });
  onRange('#tmShadowB', 'shadowBlur', () => { view.querySelector('#tmShadowBV').textContent = state.shadowBlur; });
  onRange('#tmShadowA', 'shadowAngle', () => { view.querySelector('#tmShadowAV').textContent = `${state.shadowAngle}°`; });
  view.querySelector('#tmShadowO').addEventListener('input', (event) => {
    state.shadowAlpha = Number(event.target.value) / 100;
    view.querySelector('#tmShadowOV').textContent = `${Math.round(state.shadowAlpha * 100)}%`;
    scheduleDraw();
  });
  view.querySelector('#tmShadowO').addEventListener('change', commit);
  onRange('#tmBgAngle', 'bgAngle', () => { view.querySelector('#tmBgAngleV').textContent = `${state.bgAngle}°`; });

  view.querySelector('#tmShadowOn').addEventListener('change', (event) => { state.shadowOn = event.target.checked; scheduleDraw(); commit(); });
  view.querySelector('#tmShrink').addEventListener('change', (event) => { state.autoShrink = event.target.checked; scheduleDraw(); commit(); });
  view.querySelector('#tmGuides').addEventListener('change', (event) => { state.guides = event.target.checked; scheduleDraw(); scheduleSave(); });
  view.querySelector('#tmSnap').addEventListener('change', (event) => { state.snap = event.target.checked; scheduleSave(); });

  view.querySelector('#tmFont').addEventListener('change', (event) => {
    state.fontIndex = Number(event.target.value);
    view.querySelector('#tmCustomFont').style.display = state.fontIndex === -1 ? '' : 'none';
    scheduleDraw(); commit();
  });
  view.querySelector('#tmCustomFont').addEventListener('input', (event) => {
    state.customFont = event.target.value.trim();
    scheduleDraw(); scheduleSave();
  });

  view.querySelector('#tmBgColor').addEventListener('input', (event) => { state.bgColor = event.target.value; scheduleDraw(); });
  view.querySelector('#tmBgFrom').addEventListener('input', (event) => { state.bgFrom = event.target.value; scheduleDraw(); });
  view.querySelector('#tmBgTo').addEventListener('input', (event) => { state.bgTo = event.target.value; scheduleDraw(); });
  ['#tmBgColor', '#tmBgFrom', '#tmBgTo'].forEach((sel) => view.querySelector(sel).addEventListener('change', commit));

  view.querySelector('#tmBgSeg').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-bg]');
    if (!btn) return;
    state.bgType = btn.dataset.bg;
    syncControls();
    scheduleDraw();
    if (state.bgType === 'image' && !state.bgImage) pickBackground();
    commit();
  });

  const bgInput = document.createElement('input');
  bgInput.type = 'file';
  bgInput.accept = 'image/*';
  bgInput.addEventListener('change', () => {
    const file = bgInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.bgImage = String(reader.result);
      state.bgType = 'image';
      cachedImage(state.bgImage).onload = () => scheduleDraw();
      syncControls();
      scheduleDraw();
      commit();
    };
    reader.readAsDataURL(file);
    bgInput.value = '';
  });
  function pickBackground() { bgInput.click(); }
  view.querySelector('#tmBgPick').addEventListener('click', pickBackground);

  /* 贴纸 */
  const stickerInput = view.querySelector('#tmStickerInput');
  stickerInput.addEventListener('change', () => {
    const files = Array.from(stickerInput.files || []).slice(0, 10);
    let pending = files.length;
    if (!pending) return;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const src = String(reader.result);
        const sticker = { id: `s${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, src, img: cachedImage(src), x: SPEC_W / 2, y: SPEC_H / 2, size: 100, rotate: 0, opacity: 100 };
        state.stickers.push(sticker);
        state.selected = { type: 'sticker', id: sticker.id };
        pending -= 1;
        if (pending === 0) {
          syncControls();
          scheduleDraw();
          commit();
        } else {
          renderStickers();
        }
      };
      reader.readAsDataURL(file);
    });
    stickerInput.value = '';
  });

  view.querySelector('#tmStickers').addEventListener('click', (event) => {
    const cell = event.target.closest('[data-sticker]');
    if (!cell) return;
    selectTarget({ type: 'sticker', id: cell.dataset.sticker });
  });

  view.querySelector('#tmSize').addEventListener('input', (event) => {
    const st = state.stickers.find((s) => s.id === state.selected?.id);
    if (!st) return;
    st.size = Number(event.target.value);
    view.querySelector('#tmSv').textContent = `${Math.round(st.size)}%`;
    scheduleDraw();
  });
  view.querySelector('#tmRotate').addEventListener('input', (event) => {
    const st = state.stickers.find((s) => s.id === state.selected?.id);
    if (!st) return;
    st.rotate = Number(event.target.value);
    view.querySelector('#tmRv').textContent = `${Math.round(st.rotate)}°`;
    scheduleDraw();
  });
  view.querySelector('#tmOpacity').addEventListener('input', (event) => {
    const st = state.stickers.find((s) => s.id === state.selected?.id);
    if (!st) return;
    st.opacity = Number(event.target.value);
    view.querySelector('#tmOv').textContent = `${Math.round(st.opacity)}%`;
    scheduleDraw();
  });
  ['#tmSize', '#tmRotate', '#tmOpacity'].forEach((sel) => view.querySelector(sel).addEventListener('change', commit));

  view.querySelector('#tmStickerActions').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    const index = state.stickers.findIndex((s) => s.id === state.selected?.id);
    if (index < 0) return;
    const st = state.stickers[index];
    const act = btn.dataset.act;
    if (act === 'del') state.stickers.splice(index, 1);
    if (act === 'dup') {
      const copy = { ...st, id: `s${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, x: clamp(st.x + 8, 0, SPEC_W), y: clamp(st.y + 8, 0, SPEC_H) };
      state.stickers.splice(index + 1, 0, copy);
      state.selected = { type: 'sticker', id: copy.id };
    }
    if (act === 'up' && index < state.stickers.length - 1) {
      [state.stickers[index], state.stickers[index + 1]] = [state.stickers[index + 1], state.stickers[index]];
    }
    if (act === 'down' && index > 0) {
      [state.stickers[index], state.stickers[index - 1]] = [state.stickers[index - 1], state.stickers[index]];
    }
    if (act === 'del' && !state.stickers.length) state.selected = null;
    syncControls();
    scheduleDraw();
    commit();
  });

  /* 模板 */
  view.querySelector('#tmTemplateSeg').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-tpl]');
    if (!btn) return;
    const tpl = TEMPLATES[btn.dataset.tpl];
    if (!tpl) return;
    state.texts = tpl.texts.map((t, i) => ({ ...t, color: state.texts[i]?.color || '#ffffff' }));
    state.selected = null;
    syncControls();
    scheduleDraw();
    commit();
    toast(`已套用模板：${tpl.name}`, 'success');
  });

  /* 导出 / 复制 / 重置 */
  const exportName = () => {
    const title = state.texts.find((t) => t.id === 'title')?.text?.trim() || 'title';
    const safe = title.replace(/[\\/:*?"<>|]/g, '').slice(0, 24) || 'title';
    return `${safe}_${SPEC_W * state.scale}x${SPEC_H * state.scale}.png`;
  };

  const renderExport = () => new Promise((resolve) => {
    draw();
    if (typeof canvas.toBlob === 'function') canvas.toBlob((blob) => resolve(blob), 'image/png');
    else resolve(null);
  });

  const downloadPng = async () => {
    const blob = await renderExport();
    if (!blob) { toast('导出失败', 'error'); return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportName();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('已导出 PNG', 'success');
  };

  view.querySelector('#tmDownload').addEventListener('click', downloadPng);

  view.querySelector('#tmCopy').addEventListener('click', async () => {
    try {
      const blob = await renderExport();
      if (!blob || !navigator.clipboard?.write) throw new Error('clipboard unavailable');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('已复制到剪贴板', 'success');
    } catch {
      toast('当前浏览器不支持复制图片，请用下载', 'warn');
    }
  });

  view.querySelector('#tmReset').addEventListener('click', () => {
    const fresh = defaultState();
    Object.keys(state).forEach((key) => { delete state[key]; });
    Object.assign(state, fresh);
    syncControls();
    scheduleDraw();
    commit();
    toast('已重置为默认样式', 'info');
  });

  view.querySelector('#tmScaleSeg').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-scale]');
    if (!btn) return;
    state.scale = Number(btn.dataset.scale);
    syncControls();
    draw();
    scheduleSave();
  });

  /* 键盘 */
  const onKeyDown = (event) => {
    const editing = /input|textarea|select/i.test(event.target?.tagName || '');
    if (editing) {
      if (event.key === 'Escape') event.target.blur();
      return;
    }
    const meta = event.ctrlKey || event.metaKey;
    if (meta && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) {
        const next = future.pop();
        if (next) { history.push(snap()); restore(next); }
      } else {
        const prev = history.pop();
        if (prev) { future.push(snap()); restore(prev); }
      }
      return;
    }
    if (meta && event.key.toLowerCase() === 's') {
      event.preventDefault();
      view.querySelector('#tmDownload').click();
      return;
    }
    const sel = state.selected;
    if (!sel) return;
    const item = sel.type === 'text' ? state.texts.find((t) => t.id === sel.id) : state.stickers.find((s) => s.id === sel.id);
    if (!item) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (sel.type === 'sticker') {
        event.preventDefault();
        state.stickers = state.stickers.filter((s) => s.id !== sel.id);
        state.selected = null;
        syncControls(); scheduleDraw(); commit();
      }
      return;
    }
    if (event.key === 'Escape') { selectTarget(null); return; }
    const step = event.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      item.x = clamp(item.x + moves[event.key][0], 0, SPEC_W);
      item.y = clamp(item.y + moves[event.key][1], 0, SPEC_H);
      scheduleDraw();
      commit();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  window.addEventListener('resize', scheduleDraw);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(scheduleDraw) : null;
  ro?.observe(wrap);

  syncControls();
  draw();
  commit();
  syncFloat();
  setTimeout(() => wrap.classList.add('is-dirty'), 3600);
  // 草稿里的贴纸 / 背景图是异步解码的，加载完成后补一帧
  state.stickers.forEach((st) => {
    if (st.img && !st.img.complete) st.img.addEventListener('load', scheduleDraw, { once: true });
  });
  if (state.bgImage) {
    const bg = cachedImage(state.bgImage);
    if (!bg.complete) bg.addEventListener('load', scheduleDraw, { once: true });
  }

  return () => {
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', scheduleDraw);
    window.removeEventListener('scroll', onFloatScroll);
    window.removeEventListener('resize', onFloatScroll);
    if (floatRaf) cancelAnimationFrame(floatRaf);
    float.remove();
    ro?.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
    clearTimeout(saveTimer);
    saveDraft();
  };
}

/* ---------------- 草稿 ---------------- */
function loadState() {
  const fresh = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const data = JSON.parse(raw);
    const merged = { ...fresh, ...data };
    merged.texts = fresh.texts.map((base) => ({ ...base, ...(data.texts || []).find((t) => t.id === base.id) }));
    merged.stickers = (data.stickers || []).map((s) => ({ ...s, img: makeDraftImage(s.src) }));
    merged.selected = null;
    return merged;
  } catch {
    return fresh;
  }
}

function makeDraftImage(src) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}
