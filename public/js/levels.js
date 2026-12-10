/*
 * 舞立方谱面等级解析
 *
 * 官方数据里：
 *   MusicLevNew：难度档位编码。11~15 = 经典基础~传奇；101~105 = 秀基础~传奇
 *   MusicLevel ：该档位对应的实际等级（例如 16 / 17 / 18 / 秀 17）
 *
 * 不能直接把 MusicLevNew 当等级显示，否则会出现 Lv.117、Lv.15 之类的问题。
 */

export const TIER_LABELS = {
  11: '经典 · 基础',
  12: '经典 · 进阶',
  13: '经典 · 专家',
  14: '经典 · 大师',
  15: '经典 · 传奇',
  101: '秀 · 基础',
  102: '秀 · 进阶',
  103: '秀 · 专家',
  104: '秀 · 大师',
  105: '秀 · 传奇',
};

export function tierLabel(code) {
  return TIER_LABELS[Number(code)] || '未知档位';
}

function rawLevelList(item) {
  if (!item || typeof item !== 'object') return [];
  for (const key of ['LevelList', 'MusicDataItemList', 'MusicLevelList', 'Levels']) {
    if (Array.isArray(item[key]) && item[key].length) return item[key];
  }
  return [];
}

/**
 * @returns {{entries: Array<{code:number, level:number, mode:'classic'|'show', tier:string}>, classic:number[], show:number[]}}
 */
export function parseChartLevels(item) {
  const entries = [];
  const seen = new Set();
  for (const raw of rawLevelList(item)) {
    const code = Number(raw?.MusicLevNew ?? raw?.MusicLev);
    const level = Number(raw?.MusicLevel);
    if (!Number.isFinite(code) || code <= 0) continue;
    if (!Number.isFinite(level) || level <= 0) continue;
    const mode = code >= 100 && code < 200 ? 'show' : 'classic';
    const key = `${mode}:${level}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ code, level, mode, tier: tierLabel(code) });
  }
  const classic = entries.filter((e) => e.mode === 'classic').map((e) => e.level).sort((a, b) => b - a);
  const show = entries.filter((e) => e.mode === 'show').map((e) => e.level).sort((a, b) => b - a);
  return { entries, classic, show };
}

export function levelPillsHtml(item, options = {}) {
  const { hot = 17, empty = '难度待定' } = options;
  const { classic, show } = parseChartLevels(item);
  if (!classic.length && !show.length) return `<span class="level-pill">${empty}</span>`;
  return [
    ...classic.map((lv) => `<span class="level-pill classic ${lv >= hot ? 'hot' : ''}" title="经典难度 ${lv}">${lv}</span>`),
    ...show.map((lv) => `<span class="level-pill show ${lv >= hot ? 'hot' : ''}" title="秀谱难度 ${lv}">秀${lv}</span>`),
  ].join('');
}

export function levelSummary(item, empty = '—') {
  const { classic, show } = parseChartLevels(item);
  const parts = [];
  if (classic.length) parts.push(`经典 ${classic.join(' / ')}`);
  if (show.length) parts.push(`秀 ${show.join(' / ')}`);
  return parts.length ? parts.join(' · ') : empty;
}

export function hasLevelCode(item, code) {
  const target = Number(code);
  return parseChartLevels(item).entries.some((e) => e.code === target);
}

export function hasLevelMode(item, mode) {
  const parsed = parseChartLevels(item);
  return mode === 'show' ? parsed.show.length > 0 : parsed.classic.length > 0;
}

/** 给单曲排行使用：value 必须是接口需要的 MusicLevNew 编码 */
export function rankLevelOptions(item) {
  const parsed = parseChartLevels(item);
  const options = [];
  const seen = new Set();
  for (const entry of parsed.entries) {
    const key = entry.code;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      value: entry.code,
      label: entry.mode === 'show' ? `秀 ${entry.level}` : `经典 ${entry.level}`,
    });
  }
  if (options.length) return options;
  // 只有档位、没有实际等级时的兜底
  for (const code of [15, 14, 13, 12, 11, 105, 104, 103, 102, 101]) {
    options.push({ value: code, label: tierLabel(code) });
  }
  return options;
}
