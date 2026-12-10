/* 轻量 SVG 折线图 / 迷你条形图，无外部依赖 */

export function lineChart(points, options = {}) {
  const {
    width = 860,
    height = 270,
    color = 'var(--lime)',
    fill = 'rgba(182,255,59,.16)',
    valueFormat = (v) => Number(v).toLocaleString('zh-CN'),
    labelFormat = (v) => String(v),
    yTicks = 4,
  } = options;

  const list = (points || [])
    .map((p, i) => ({ label: p.label ?? i, value: Number(p.value) }))
    .filter((p) => Number.isFinite(p.value));
  if (!list.length) {
    return '<div class="empty" style="padding:36px"><div class="empty__title">暂无可绘制的数据</div></div>';
  }

  const pad = { top: 22, right: 26, bottom: 38, left: 62 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const values = list.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const niceMin = min - span * 0.12;
  const niceMax = max + span * 0.12;
  const x = (i) => pad.left + (list.length === 1 ? innerW / 2 : (i / (list.length - 1)) * innerW);
  const y = (v) => pad.top + (1 - (v - niceMin) / (niceMax - niceMin)) * innerH;

  const linePath = list.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ');
  const areaPath = `${linePath} L${x(list.length - 1).toFixed(2)},${pad.top + innerH} L${pad.left},${pad.top + innerH} Z`;
  const uid = `g-${Math.random().toString(36).slice(2, 8)}`;

  const grid = [];
  for (let i = 0; i <= yTicks; i += 1) {
    const value = niceMin + ((niceMax - niceMin) * i) / yTicks;
    const yy = y(value);
    grid.push(`<line x1="${pad.left}" y1="${yy.toFixed(1)}" x2="${width - pad.right}" y2="${yy.toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 6"/>`);
    grid.push(`<text x="${pad.left - 10}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" fill="var(--faint)" font-size="10" font-family="var(--mono)">${valueFormat(Math.round(value))}</text>`);
  }

  const labelIndexes = new Set([0, list.length - 1]);
  if (list.length > 4) {
    labelIndexes.add(Math.floor((list.length - 1) / 2));
    labelIndexes.add(Math.floor((list.length - 1) / 3));
    labelIndexes.add(Math.floor(((list.length - 1) * 2) / 3));
  }
  const xLabels = [...labelIndexes].sort((a, b) => a - b).map((i) => `<text x="${x(i).toFixed(1)}" y="${height - 10}" text-anchor="${i === 0 ? 'start' : i === list.length - 1 ? 'end' : 'middle'}" fill="var(--faint)" font-size="9.5">${labelFormat(list[i].label)}</text>`);

  const dots = list.map((p, i) => {
    if (list.length > 40 && i % Math.ceil(list.length / 40) !== 0 && i !== list.length - 1) return '';
    return `<g class="chart-dot">
      <circle cx="${x(i).toFixed(2)}" cy="${y(p.value).toFixed(2)}" r="9" fill="transparent"/>
      <circle cx="${x(i).toFixed(2)}" cy="${y(p.value).toFixed(2)}" r="3.2" fill="var(--bg)" stroke="${color}" stroke-width="2"/>
      <title>${labelFormat(p.label)} · ${valueFormat(p.value)}</title>
    </g>`;
  }).join('');

  return `<div class="chart-box">
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="趋势图">
      <defs>
        <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${fill}"/>
          <stop offset="1" stop-color="transparent"/>
        </linearGradient>
      </defs>
      ${grid.join('')}
      <path d="${areaPath}" fill="url(#${uid})"/>
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      ${xLabels.join('')}
    </svg>
  </div>`;
}

export function sparkline(values, options = {}) {
  const { width = 120, height = 34, color = 'var(--lime)' } = options;
  const list = values.map(Number).filter(Number.isFinite);
  if (list.length < 2) return '';
  const min = Math.min(...list);
  const max = Math.max(...list);
  const span = max - min || 1;
  const pts = list.map((v, i) => `${(i / (list.length - 1)) * width},${height - ((v - min) / span) * (height - 6) - 3}`).join(' ');
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function distributionBars(items, options = {}) {
  const { max = Math.max(...items.map((i) => Number(i.value) || 0), 1) } = options;
  return `<div class="stack stack--sm">${items.map((item) => {
    const v = Number(item.value) || 0;
    return `<div style="display:grid;grid-template-columns:72px minmax(0,1fr) 56px;align-items:center;gap:10px">
      <span style="font-size:10.5px;color:var(--muted)">${item.label}</span>
      <span style="height:6px;border-radius:6px;background:var(--surface-3);overflow:hidden"><span style="display:block;height:100%;width:${Math.max(2, (v / max) * 100)}%;background:${item.color || 'var(--lime)'};border-radius:6px"></span></span>
      <span class="mono" style="font-size:10.5px;text-align:right">${v.toLocaleString('zh-CN')}</span>
    </div>`;
  }).join('')}</div>`;
}
