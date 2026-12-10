import { openModal, toast } from './ui.js';

/**
 * 打开 look.html 预览引擎（embed 模式）。
 * 谱面自动通过 /api/proxy 载入，不再使用简化的 Canvas 预览。
 */
export function openChartPreview(input, { name = '' } = {}) {
  const musicId = input && typeof input === 'object'
    ? (input.MusicID ?? input.GoodsID)
    : input;
  if (!/^\d+$/.test(String(musicId ?? ''))) {
    toast('谱面 ID 格式不正确', 'warn');
    return;
  }
  const title = name
    || (input && typeof input === 'object' ? input.GoodsName : '')
    || '谱面预览';
  openModal({
    title: `谱面预览 · ${title}`,
    subtitle: 'DanceCube Studio 谱面播放引擎 · 自动载入 · 难度 / 速度 / 进度 / 播放暂停',
    size: 'full',
    className: 'chart-preview-modal',
    content: `<iframe class="chart-preview-frame" src="/dancecube/preview.html?musicId=${encodeURIComponent(String(musicId))}" title="谱面预览" allow="autoplay; fullscreen"></iframe>`,
    footer: '<button class="btn btn--soft" data-modal-close>关闭</button>',
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    if (backdrop.querySelector('.chart-preview-modal')) backdrop.classList.add('modal-backdrop--plain');
  });
}
