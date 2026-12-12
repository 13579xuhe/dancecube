import { esc, icon, badge, pageHead, notice, toast, setButtonLoading } from '../ui.js';
import { renderTitleMaker } from './titlemaker.js';

const TOOLS = [
  {
    id: 'title-image',
    title: '标题图制作',
    desc: '按官方 384×128 规格生成谱面标题图：文字、描边、投影、贴纸与背景，全部在浏览器本地合成。',
    icon: 'edit',
    tags: ['384×128', 'PNG 导出', '本地处理'],
    client: true,
  },
  {
    id: 'image-cut',
    title: '图片剪裁',
    desc: '把封面居中剪裁为 700×808 的 JPG，适合谱面上传使用。',
    icon: 'image',
    tags: ['JPG / PNG / BMP / GIF', '700×808'],
    endpoint: '/api/tools/image-cut',
    limitKey: 'image',
    accept: 'image/jpeg,image/png,image/bmp,image/gif,.jpg,.jpeg,.png,.bmp,.gif',
    acceptLabel: '支持 JPG / PNG / BMP / GIF',
    multiple: false,
  },
  {
    id: 'mc-txt',
    title: 'MC / MCZ 转 TXT',
    desc: '解析 Malody 的 .mc / .mcz，转换谱面 TXT、SV、上传信息和打包文件。',
    icon: 'file',
    tags: ['MC / MCZ', 'TXT / ZIP'],
    endpoint: '/api/tools/mc-txt',
    limitKey: 'mc',
    accept: '.mc,.mcz',
    acceptLabel: '支持 .mc / .mcz',
    multiple: false,
  },
  {
    id: 'audio-convert',
    title: '音频格式转换',
    desc: '转换 MP3 / WAV / OGG / FLAC，支持常见音频输入格式。',
    icon: 'music',
    tags: ['MP3 / WAV / OGG / FLAC', '后台转换'],
    endpoint: '/api/tools/audio-convert',
    limitKey: 'audio',
    accept: '.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,audio/*',
    acceptLabel: '支持 WAV / MP3 / OGG / FLAC / M4A / AAC',
    multiple: false,
  },
  {
    id: 'zip-merge',
    title: 'ZIP 合并',
    desc: '把多个 ZIP 压缩包合并成一个，保持内部目录结构。',
    icon: 'layers',
    tags: ['多 ZIP', '保留目录'],
    endpoint: '/api/tools/zip-merge',
    limitKey: 'zip',
    accept: '.zip,application/zip',
    acceptLabel: '支持多个 .zip 文件',
    multiple: true,
  },
  {
    id: 'ncm-convert',
    title: 'NCM 转换',
    desc: '解密网易云 NCM 文件，输出原始 MP3 或 FLAC。',
    icon: 'key',
    tags: ['NCM', 'MP3 / FLAC'],
    endpoint: '/api/tools/ncm-convert',
    limitKey: 'ncm',
    accept: '.ncm',
    acceptLabel: '支持 .ncm',
    multiple: false,
  },
];

const SUMMARY_LABELS = {
  width: '宽度',
  height: '高度',
  size: '文件大小',
  target: '目标格式',
  sampleRate: '采样率',
  channels: '声道',
  duration: '时长',
  title: '歌曲名',
  artist: '曲师',
  bpm: 'BPM',
  offset: 'Offset',
  startTime: '起始时间',
  notes: '音符数',
  effects: 'SV 数量',
  level: '等级',
  files: '合并文件数',
  entries: 'ZIP 条目',
  uncompressed: '解压后大小',
  format: '输出格式',
};

function toolCard(tool) {
  return `<a class="card card--pad card--hover toolkit-card" href="#/toolkit?tool=${esc(tool.id)}" data-nav="toolkit">
    <span class="toolkit-card__icon">${icon(tool.icon)}</span>
    <div class="toolkit-card__body">
      <div class="toolkit-card__title">${esc(tool.title)}</div>
      <div class="toolkit-card__desc">${esc(tool.desc)}</div>
      <div class="toolkit-card__tags">${tool.tags.map((tag) => `<span class="chip">${esc(tag)}</span>`).join('')}</div>
    </div>
    <span class="toolkit-card__arrow">${icon('arrow-up-right')}</span>
  </a>`;
}

function formatBytes(value) {
  const n = Number(value) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function toolOptions(tool) {
  if (tool.id === 'audio-convert') {
    return `<div class="tool-options">
      <label class="field"><span class="field__label">目标格式</span>
        <select class="select" id="audioFormat">
          <option value="mp3">MP3</option><option value="wav">WAV</option>
          <option value="ogg">OGG</option><option value="flac">FLAC</option>
        </select>
      </label>
      <label class="field" id="bitrateField"><span class="field__label">MP3 码率</span>
        <select class="select" id="audioBitrate">
          <option value="128">128 kbps</option><option value="192" selected>192 kbps</option>
          <option value="256">256 kbps</option><option value="320">320 kbps</option>
        </select>
      </label>
    </div>`;
  }
  if (tool.id === 'zip-merge') {
    return `<div class="tool-options">
      <label class="field"><span class="field__label">输出文件名</span>
        <input class="input" id="zipName" value="merged_archives" maxlength="80" placeholder="merged_archives">
      </label>
    </div>`;
  }
  if (tool.id === 'mc-txt') {
    return `<div class="tool-options tool-options--mc">
      <label class="field"><span class="field__label">等级分类</span>
        <select class="select" id="mcLevel">
          <option value="A">A · 基础</option><option value="B">B · 进阶</option>
          <option value="C">C · 专家</option><option value="D">D · 大师</option>
          <option value="E">E · 传奇</option>
        </select>
      </label>
      <label class="field"><span class="field__label">等级数字</span>
        <input class="input" id="mcLevelNumber" type="number" min="1" max="999" value="1">
      </label>
      <label class="check tool-check"><input type="checkbox" id="mcMerge"> 合并同轨音符</label>
    </div>
    <div class="tool-extra">
      <label class="field"><span class="field__label">可选：音频</span><input class="input" id="toolAudio" type="file" accept=".mp3,.wav,.ogg,.flac,.m4a,.aac"></label>
      <label class="field"><span class="field__label">可选：封面</span><input class="input" id="toolImage" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"></label>
    </div>`;
  }
  return '';
}

function summaryRows(summary) {
  if (!summary || typeof summary !== 'object') return '';
  return Object.entries(summary)
    .filter(([key, value]) => value !== null && value !== undefined && value !== '' && key in SUMMARY_LABELS)
    .map(([key, value]) => {
      let text = value;
      if (key === 'size' || key === 'uncompressed') text = formatBytes(value);
      if (key === 'duration') text = `${Number(value).toFixed(2)} 秒`;
      if (key === 'sampleRate') text = `${value} Hz`;
      return `<div class="tool-summary__row"><span>${esc(SUMMARY_LABELS[key])}</span><b>${esc(text)}</b></div>`;
    }).join('');
}

function parseSummary(value) {
  if (!value) return null;
  try {
    const text = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = text + '='.repeat((4 - (text.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

function filenameFromDisposition(value) {
  if (!value) return 'result';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value);
  if (encoded) {
    try { return decodeURIComponent(encoded[1]); } catch { /* ignore */ }
  }
  const plain = /filename="([^"]+)"/i.exec(value);
  return plain ? plain[1] : 'result';
}

function renderIndex(view) {
  view.innerHTML = `${pageHead({
    kicker: 'MAKER TOOLKIT',
    title: '谱师工具',
    desc: '标题图、图片剪裁、MC/MCZ 转 TXT、音频转换、ZIP 合并与 NCM 转换。标题图在浏览器本地生成，其余在服务端完成。',
  })}
  <div class="toolkit rise">
    <div class="toolkit__bar">
      <div class="toolkit__bar-title">${icon('sliders')}工具栏</div>
      <span class="toolkit__bar-meta">${TOOLS.length} 个工具</span>
    </div>
    <div class="toolkit__grid">${TOOLS.map(toolCard).join('')}</div>
    <div class="notice notice--lime">${icon('shield')}<div>标题图制作完全在浏览器内完成，不会上传任何文件；其余工具的上传文件只用于本次处理，处理完成或失败后服务器会立即删除临时文件。所有工具都有文件大小、数量、频率和并发限制。</div></div>
  </div>`;
  return () => {};
}

function renderTool(view, ctx, tool) {
  const otherTools = TOOLS.filter((item) => item.id !== tool.id);
  view.innerHTML = `${pageHead({
    kicker: 'MAKER TOOLKIT',
    title: tool.title,
    desc: tool.desc,
    actions: `<a class="btn btn--soft btn--sm" href="#/toolkit" data-nav="toolkit">${icon('arrow-right')}返回工具栏</a>`,
  })}
  <div class="tool-runner rise">
    <div class="card card--pad">
      <div class="tool-runner__head">
        <div class="row" style="gap:6px;flex-wrap:wrap">${badge(tool.acceptLabel, 'cyan', tool.icon)}<span class="badge" id="toolLimitBadge">限制加载中…</span></div>
        <span class="fs-11 faint">处理完成后自动删除上传文件</span>
      </div>
      <form id="toolForm" class="tool-runner__form" novalidate>
        <div class="upload-zone tool-upload" id="toolDrop" role="button" tabindex="0">
          ${icon(tool.icon)}
          <b>点击选择或拖拽文件到此处</b>
          <span>${esc(tool.acceptLabel)}</span>
        </div>
        <input type="file" id="toolFiles" ${tool.multiple ? 'multiple' : ''} accept="${esc(tool.accept)}" hidden>
        <div class="tool-files" id="toolFilesList"></div>
        ${toolOptions(tool)}
        <div class="tool-runner__actions">
          <button class="btn btn--primary" type="submit" id="toolSubmit">${icon('play')}开始处理</button>
          <button class="btn btn--ghost" type="button" id="toolReset">重置</button>
        </div>
      </form>
      <div class="tool-status" id="toolStatus"></div>
      <div id="toolResult"></div>
    </div>
    <div class="notice notice--lime">${icon('shield')}<div>文件只发送到本站服务端处理，不会保存原文件；上传、处理和结果下载都有超时限制。处理完成后临时目录会被删除。</div></div>
    <div class="tool-more">
      <div class="section-title">${icon('grid')}其他工具</div>
      <div class="tool-more__links">${otherTools.map((item) => `<a class="chip" href="#/toolkit?tool=${esc(item.id)}" data-nav="toolkit">${icon(item.icon)}${esc(item.title)}</a>`).join('')}</div>
    </div>
  </div>`;

  let limits = null;
  let picked = [];
  let pickedAudio = null;
  let pickedImage = null;
  let resultUrl = '';
  let imagePreviewUrl = '';

  const form = view.querySelector('#toolForm');
  const input = view.querySelector('#toolFiles');
  const drop = view.querySelector('#toolDrop');
  const list = view.querySelector('#toolFilesList');
  const status = view.querySelector('#toolStatus');
  const resultBox = view.querySelector('#toolResult');
  const submit = view.querySelector('#toolSubmit');
  const reset = view.querySelector('#toolReset');
  const limitBadge = view.querySelector('#toolLimitBadge');

  const setStatus = (html, tone = '') => {
    status.className = `tool-status ${tone ? `tool-status--${tone}` : ''}`;
    status.innerHTML = html || '';
  };
  const clearResult = () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = '';
    resultBox.innerHTML = '';
  };
  const updateLimitBadge = () => {
    const limit = limits?.[tool.limitKey];
    if (!limit) {
      limitBadge.textContent = '单文件 ≤ 30 MB';
      return;
    }
    limitBadge.textContent = `单文件 ≤ ${formatBytes(limit.maxBytes)} · 最多 ${limit.files} 个`;
  };

  const renderPicked = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    imagePreviewUrl = '';
    if (!picked.length) {
      list.innerHTML = '';
      return;
    }
    let preview = '';
    if (tool.id === 'image-cut' && /\.(jpe?g|png|bmp|gif)$/i.test(picked[0]?.name || '')) {
      imagePreviewUrl = URL.createObjectURL(picked[0]);
      preview = `<img class="tool-file__preview" src="${imagePreviewUrl}" alt="预览">`;
    }
    list.innerHTML = `<div class="tool-file ${picked.length === 1 ? '' : 'tool-file--multi'}">
      ${preview}
      <div class="tool-file__meta">
        <b>${picked.length === 1 ? esc(picked[0].name) : `已选择 ${picked.length} 个文件`}</b>
        <span>${formatBytes(picked.reduce((sum, file) => sum + file.size, 0))}</span>
        ${picked.length > 1 ? `<small>${picked.map((file) => esc(file.name)).join(' · ')}</small>` : ''}
      </div>
    </div>`;
  };

  const setPicked = (files) => {
    const limit = limits?.[tool.limitKey];
    const maxFiles = limit?.files || (tool.multiple ? 20 : 1);
    let next = Array.from(files || []).filter(Boolean);
    if (!tool.multiple) next = next.slice(0, 1);
    if (next.length > maxFiles) {
      next = next.slice(0, maxFiles);
      toast(`最多只能选择 ${maxFiles} 个文件`, 'warn');
    }
    if (limit) {
      const tooBig = next.find((file) => file.size > limit.maxBytes);
      if (tooBig) {
        toast(`${tooBig.name} 超过 ${formatBytes(limit.maxBytes)} 限制`, 'error');
        return;
      }
      const total = next.reduce((sum, file) => sum + file.size, 0);
      if (limit.totalBytes && total > limit.totalBytes) {
        toast(`文件总大小超过 ${formatBytes(limit.totalBytes)} 限制`, 'error');
        return;
      }
    }
    picked = next;
    renderPicked();
  };

  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      input.click();
    }
  });
  input.addEventListener('change', () => setPicked(input.files));
  ['dragenter', 'dragover'].forEach((type) => drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.add('is-drag');
  }));
  ['dragleave', 'drop'].forEach((type) => drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.remove('is-drag');
  }));
  drop.addEventListener('drop', (event) => {
    const files = event.dataTransfer?.files;
    if (files?.length) setPicked(files);
  });

  if (tool.id === 'mc-txt') {
    const audioInput = view.querySelector('#toolAudio');
    const imageInput = view.querySelector('#toolImage');
    audioInput?.addEventListener('change', () => { pickedAudio = audioInput.files?.[0] || null; });
    imageInput?.addEventListener('change', () => { pickedImage = imageInput.files?.[0] || null; });
  }
  if (tool.id === 'audio-convert') {
    const format = view.querySelector('#audioFormat');
    const bitrateField = view.querySelector('#bitrateField');
    const sync = () => { bitrateField.style.display = format.value === 'mp3' ? '' : 'none'; };
    format?.addEventListener('change', sync);
    sync();
  }

  fetch('/api/tools/limits', { credentials: 'same-origin' })
    .then((res) => res.json())
    .then((data) => {
      if (!data?.ok) return;
      limits = data.limits || {};
      updateLimitBadge();
    })
    .catch(() => updateLimitBadge());

  reset?.addEventListener('click', () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    resultUrl = '';
    imagePreviewUrl = '';
    picked = [];
    pickedAudio = null;
    pickedImage = null;
    input.value = '';
    form.reset();
    list.innerHTML = '';
    resultBox.innerHTML = '';
    setStatus('');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!picked.length && tool.id !== 'mc-txt') {
      toast('请先选择文件', 'warn');
      return;
    }
    if (tool.id === 'mc-txt' && !picked.length) {
      toast('请先选择 .mc 或 .mcz 文件', 'warn');
      return;
    }
    const limit = limits?.[tool.limitKey];
    if (limit) {
      const total = picked.reduce((sum, file) => sum + file.size, 0);
      if (total > limit.totalBytes) {
        toast(`文件总大小超过 ${formatBytes(limit.totalBytes)} 限制`, 'error');
        return;
      }
    }

    const body = new FormData();
    if (tool.multiple) picked.forEach((file) => body.append('files', file));
    else body.append('file', picked[0]);

    if (tool.id === 'audio-convert') {
      body.append('format', view.querySelector('#audioFormat')?.value || 'mp3');
      body.append('bitrate', view.querySelector('#audioBitrate')?.value || '192');
    }
    if (tool.id === 'zip-merge') {
      body.append('name', view.querySelector('#zipName')?.value.trim() || 'merged_archives.zip');
    }
    if (tool.id === 'mc-txt') {
      body.append('level', view.querySelector('#mcLevel')?.value || 'A');
      body.append('levelNumber', view.querySelector('#mcLevelNumber')?.value || '1');
      body.append('merge', view.querySelector('#mcMerge')?.checked ? '1' : '0');
      if (pickedAudio) body.append('audio', pickedAudio);
      if (pickedImage) body.append('image', pickedImage);
    }

    clearResult();
    setButtonLoading(submit, true, '处理中');
    setStatus(`<span class="spinner"></span>正在上传并处理，请勿关闭页面…`, 'info');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180000);
    try {
      const response = await fetch(tool.endpoint, {
        method: 'POST',
        body,
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (!response.ok) {
        let payload = null;
        try { payload = await response.json(); } catch { /* ignore */ }
        throw new Error(payload?.error || `服务器返回 ${response.status}`);
      }
      const blob = await response.blob();
      const filename = filenameFromDisposition(response.headers.get('Content-Disposition'));
      const summary = parseSummary(response.headers.get('X-Tool-Summary'));
      resultUrl = URL.createObjectURL(blob);
      resultBox.innerHTML = `<div class="tool-result">
        <div class="tool-result__head">
          <span class="tool-result__icon">${icon('check')}</span>
          <div><div class="tool-result__name">${esc(filename)}</div><div class="fs-11 faint">${formatBytes(blob.size)} · 服务器已删除本次上传文件</div></div>
        </div>
        ${summary ? `<div class="tool-summary">${summaryRows(summary)}</div>` : ''}
        <a class="btn btn--primary" href="${resultUrl}" download="${esc(filename)}">${icon('download')}下载结果</a>
      </div>`;
      setStatus(`处理完成，临时文件已自动删除`, 'success');
      toast('处理完成', 'success');
    } catch (error) {
      clearResult();
      if (error.name === 'AbortError') {
        setStatus('处理超时，请缩小文件后重试', 'error');
        toast('处理超时', 'error');
      } else {
        setStatus(esc(error.message || '处理失败，请检查文件后重试'), 'error');
        toast(error.message || '处理失败', 'error', 5000);
      }
    } finally {
      clearTimeout(timeout);
      setButtonLoading(submit, false);
    }
  });

  return () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
  };
}

export async function render(view, ctx) {
  const toolId = ctx.params.get('tool');
  const tool = TOOLS.find((item) => item.id === toolId);
  if (tool?.client) return renderTitleMaker(view, ctx);
  if (tool) return renderTool(view, ctx, tool);
  return renderIndex(view);
}
