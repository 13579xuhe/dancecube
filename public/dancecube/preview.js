/* DanceCube Studio preview adapter: rendering from DCPreview, chart model from DCCore. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const loading = $('loading');
  const loadingText = $('loadingText');
  const levelButton = $('levelButton');
  const levelLabelEl = $('levelLabel');
  const levelMenu = $('levelMenu');
  const playBtn = $('play');
  const fpsBadge = $('fpsBadge');
  const fpsLive = $('fpsLive');
  const comboLive = $('comboLive');
  const comboValue = $('comboValue');
  const speedInput = $('speed');
  const speedValue = $('speedValue');
  const volumeInput = $('volume');
  const volumeValue = $('volumeValue');
  const progress = $('progress');
  const timeLabel = $('time');

  const C = window.DCCore;
  const P = window.DCPreview;
  const F = window.DCFormats;
  const musicId = new URLSearchParams(location.search).get('musicId');
  // 打击音效（噪声 / click / thump）的基础音量倍数
  const HIT_SOUND_BOOST = 3;

  let detail = null;
  let chartFiles = [];
  let svFiles = [];
  const textCache = new Map();
  let levelIndex = 0;
  let audio = null;
  let baseSkin = null;
  let noteSkin = null;
  let chart = null;
  let items = [];
  let chords = new Set();
  let nodes = [];
  let playing = false;
  let raf = 0;
  let lastUi = 0;
  let targetFps = 60;
  let actualFps = 0;
  let drawClock = 0;
  let fpsSampleStart = 0;
  let fpsSampleFrames = 0;
  let lowFpsWindows = 0;
  let loadingToken = 0;
  let width = 1;
  let height = 1;
  let noteScale = 1.2;
  let audioCtx = null;
  let hitNoiseBuffer = null;
  let soundBus = null;
  let soundVolume = 1;
  let soundNext = 0;
  let soundLast = 0;
  let comboIndex = 0;
  let comboCount = 0;
  let comboTime = 0;
  const scheduledSounds = new Set();
  let activeHoldMulti = false;
  let activeHold = false;
  let activeZeroHold = false;
  let deviceWatchBound = false;

  const LOOK_TEXTURE_URLS = {
    'guangbiaoa.png': '/dancecube/assets/look/10063.png',
    'guangbiaob.png': '/dancecube/assets/look/10064.png',
    'guangbiaoc.png': '/dancecube/assets/look/10066.png',
    'guangbiaod.png': '/dancecube/assets/look/10065.png',
    'changtiao.png': '/dancecube/assets/look/10070.png',
    'changtiao2.png': '/dancecube/assets/look/10071.png',
  };
  const lookTextures = new Map();
  Object.entries(LOOK_TEXTURE_URLS).forEach(([name, src]) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = src;
    lookTextures.set(name, img);
  });

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function fmt(t) {
    const value = Math.max(0, Number(t) || 0);
    const m = Math.floor(value / 60);
    const s = Math.floor(value % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function showLoading(text) {
    loading.classList.remove('is-hidden');
    loadingText.textContent = text;
  }

  function hideLoading() {
    loading.classList.add('is-hidden');
  }

  function fail(message) {
    showLoading(message);
    console.error(message);
  }

  async function fetchDetail() {
    const res = await fetch('/api/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id: 'api-200762373', query: { musicId } }),
    });
    const payload = await res.json();
    if (!payload.ok || !payload.data) throw new Error(payload.error || '谱面详情加载失败');
    return payload.data;
  }

  async function fetchChartText(url) {
    if (textCache.has(url)) return textCache.get(url);
    let text = '';
    try {
      const res = await fetch('/api/download?inline=1&url=' + encodeURIComponent(url), { credentials: 'same-origin' });
      if (res.ok) text = await res.text();
    } catch { /* fallback */ }
    if (!text) {
      const res = await fetch(url);
      if (!res.ok) throw new Error('谱面下载失败：HTTP ' + res.status);
      text = await res.text();
    }
    textCache.set(url, text);
    return text;
  }

  function findSvFile(chartFile) {
    if (!svFiles.length) return null;
    const code = String(chartFile?.MusicLevNew ?? chartFile?.MusicLev ?? '');
    const matched = svFiles.find((file) => String(file.MusicLevNew ?? file.MusicLev ?? '') === code);
    if (matched) return matched;
    return svFiles.length === 1 ? svFiles[0] : null;
  }

  function levelLabel(file) {
    const map = new Map((detail?.LevelList || []).map((item) => [String(item.MusicLevNew ?? item.MusicLev), item]));
    const code = Number(file?.MusicLevNew ?? file?.MusicLev);
    const meta = map.get(String(code)) || {};
    const level = Number(meta.MusicLevel ?? file?.MusicLevel);
    const mode = code >= 100 && code < 200 ? '秀' : '经典';
    return Number.isFinite(level) && level >= 0 ? `${mode} Lv.${level}` : `${mode} ${code || ''}`.trim();
  }

  function updateLevelLabel() {
    const file = chartFiles[levelIndex];
    const text = file ? levelLabel(file) : '—';
    levelLabelEl.textContent = text;
    levelButton.title = text;
  }

  function closeLevelMenu() {
    levelMenu.hidden = true;
    levelButton.setAttribute('aria-expanded', 'false');
  }

  function renderLevelMenu() {
    levelMenu.replaceChildren(...chartFiles.map((file, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'level-item' + (index === levelIndex ? ' is-active' : '');
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', index === levelIndex ? 'true' : 'false');
      button.textContent = levelLabel(file);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = index;
        closeLevelMenu();
        if (next === levelIndex) return;
        levelIndex = next;
        updateLevelLabel();
        loadChart(next, true);
      });
      return button;
    }));
  }

  function buildNoteSkin() {
    const proxy = Object.create(baseSkin);
    proxy.draw = function draw(c, name, x, y, w, h, rotation = 0, alpha = 1, options) {
      const key = String(name);
      const isHoldHead = activeHold && (key === 'guangbiaoa.png' || key === 'guangbiaob.png');
      const isHoldTail = key === 'guangbiaoc.png' || key === 'guangbiaod.png';
      if (isHoldTail && activeZeroHold) return true;
      let textureKey = key;
      if (isHoldHead || isHoldTail) {
        // 长条头和长条尾共用同一张头部贴图。
        textureKey = activeHoldMulti ? 'guangbiaod.png' : 'guangbiaoc.png';
      } else if (key === 'changtiao.png' || key === 'changtiao2.png') {
        textureKey = activeHoldMulti ? 'changtiao2.png' : 'changtiao.png';
      }
      const image = lookTextures.get(textureKey);
      if (image?.complete && image.naturalWidth > 0) {
        const drawW = w * noteScale;
        const drawH = h * noteScale;
        c.save();
        c.translate(x, y);
        c.rotate(rotation || 0);
        c.globalAlpha *= alpha;
        c.drawImage(image, -drawW / 2, -drawH / 2, drawW, drawH);
        c.restore();
        return true;
      }
      return baseSkin.draw(c, name, x, y, w, h, rotation, alpha, options);
    };
    proxy.drawHold = function drawHold(c, name, x, y, tx, ty, width) {
      if (activeZeroHold) return true;
      const textureKey = activeHoldMulti ? 'changtiao2.png' : 'changtiao.png';
      const image = lookTextures.get(textureKey);
      const length = Math.hypot(tx - x, ty - y);
      if (image?.complete && image.naturalWidth > 0 && length >= 0.01) {
        const angle = Math.atan2(ty - y, tx - x) - Math.PI / 2;
        c.save();
        c.translate((x + tx) / 2, (y + ty) / 2);
        c.rotate(angle);
        c.drawImage(image, -(width * noteScale) / 2, -length / 2, width * noteScale, length);
        c.restore();
        return true;
      }
      if (typeof baseSkin.drawHold === 'function') {
        return baseSkin.drawHold(c, name, x, y, tx, ty, width);
      }
      return false;
    };
    return proxy;
  }

  function buildItems() {
    nodes = C.scrollNodes(chart);
    chords = C.chordHighlights(chart.notes);
    const mapped = chart.notes.map((note) => {
      const time = C.beatToTime(chart, note.beat);
      const end = note.end === null ? null : C.beatToTime(chart, note.end);
      return {
        n: note,
        id: note.id,
        lane: note.lane,
        time,
        end,
        fake: C.isFake(note),
        scroll: C.scrollIntegral(nodes, 0, time),
        endScroll: end === null ? null : C.scrollIntegral(nodes, 0, end),
      };
    }).sort((a, b) => a.time - b.time || a.lane - b.lane);

    // 同一轨道、几乎同一时刻的重复音符只保留一个：优先真实音符，其次保留更长的长条。
    const deduped = [];
    const seen = new Map();
    for (const item of mapped) {
      const key = `${item.lane}:${Math.round(item.time * 1000)}`;
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, item);
        deduped.push(item);
        continue;
      }
      const existingLen = existing.end === null ? -1 : existing.end - existing.time;
      const itemLen = item.end === null ? -1 : item.end - item.time;
      const better = (item.fake ? 0 : 1) > (existing.fake ? 0 : 1)
        || ((item.fake ? 0 : 1) === (existing.fake ? 0 : 1) && itemLen > existingLen + 1e-9);
      if (better) {
        const index = deduped.indexOf(existing);
        if (index >= 0) deduped[index] = item;
        seen.set(key, item);
      }
    }
    items = deduped;
    resetCombo();
  }

  function resetCombo() {
    comboIndex = 0;
    comboCount = 0;
    comboTime = 0;
    if (comboValue) comboValue.textContent = '0';
  }

  function updateCombo(time) {
    if (!Number.isFinite(time)) return;
    if (time < comboTime - 0.02) resetCombo();
    while (comboIndex < items.length && items[comboIndex].time <= time + 1e-4) {
      const item = items[comboIndex];
      comboIndex += 1;
      if (!item.fake) comboCount += 1;
    }
    comboTime = time;
    if (comboValue && comboValue.textContent !== String(comboCount)) {
      comboValue.textContent = String(comboCount);
    }
  }

  function draw() {
    if (!baseSkin || !chart) return;
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, width, height);

    const rawTime = audio ? Number(audio.currentTime) || 0 : 0;
    // 画面按输出延迟整体后移，和耳机/扬声器里实际听到的音乐、打击声对齐。
    const time = Math.max(0, rawTime - outputLatencySeconds());
    updateCombo(time);
    const layout = P.layout(width, height, baseSkin, {});
    P.drawFrame(ctx, baseSkin, layout);
    const speed = Number(speedInput.value) || 8.5;
    const visualSpeed = speed;
    const scrollNow = C.scrollIntegral(nodes, 0, time);
    for (const item of items) {
      activeHold = item.end !== null;
      activeZeroHold = item.end !== null && Math.abs(item.end - item.time) < 1e-9;
      activeHoldMulti = activeHold && chords.has(item.id);
      P.drawClassicNote(ctx, noteSkin, layout, item, {
        time,
        scrollNow,
        speed: visualSpeed,
        multi: chords.has(item.id),
        prefs: { classicShowHolds: false },
      });
    }
    activeHold = false;
    activeZeroHold = false;
    activeHoldMulti = false;
  }

  function updateUi() {
    if (!audio) return;
    const duration = Number(audio.duration);
    const current = Number(audio.currentTime) || 0;
    const max = Number.isFinite(duration) && duration > 0 ? duration : 1;
    if (!progress.matches(':active')) progress.value = String(clamp(current / max, 0, 1));
    progress.max = '1';
    progress.disabled = !Number.isFinite(duration) || duration <= 0;
    timeLabel.textContent = `${fmt(current)} / ${fmt(max)}`;
    playBtn.textContent = playing ? '暂停' : '播放';
    playBtn.classList.toggle('is-playing', playing);
    speedValue.textContent = Number(speedInput.value).toFixed(1);
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      audioCtx = new AudioCtor();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }

  function soundOutput() {
    if (!audioCtx) return null;
    if (!soundBus) {
      soundBus = audioCtx.createGain();
      soundBus.gain.value = 0.92 * soundVolume;
      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 8;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.12;
      soundBus.connect(compressor).connect(audioCtx.destination);
    }
    return soundBus;
  }

  function trackScheduled(node) {
    scheduledSounds.add(node);
    node.addEventListener('ended', () => scheduledSounds.delete(node), { once: true });
    return node;
  }

  function cancelScheduledSounds() {
    for (const node of scheduledSounds) {
      try { node.stop(); } catch { /* ignore */ }
    }
    scheduledSounds.clear();
  }

  function keySound(when = null) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const output = soundOutput();
    if (!output) return;
    const now = Number.isFinite(when) ? when : audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200, now);
    osc.frequency.exponentialRampToValueAtTime(1050, now + 0.035);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain).connect(output);
    osc.start(now);
    osc.stop(now + 0.055);
    trackScheduled(osc);
  }

  function makeHitNoise() {
    if (!audioCtx) return null;
    const length = Math.max(1, Math.floor(audioCtx.sampleRate * 0.055));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.6);
    }
    return buffer;
  }

  function hitSound(when = null) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const output = soundOutput();
    if (!output) return;
    const now = Number.isFinite(when) ? when : audioCtx.currentTime;
    if (!hitNoiseBuffer) hitNoiseBuffer = makeHitNoise();
    if (hitNoiseBuffer) {
      const source = audioCtx.createBufferSource();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();
      source.buffer = hitNoiseBuffer;
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.value = 0.7;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.42 * HIT_SOUND_BOOST, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      source.connect(filter).connect(gain).connect(output);
      source.start(now);
      source.stop(now + 0.065);
      trackScheduled(source);
    }
    const click = audioCtx.createOscillator();
    const clickGain = audioCtx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(2400, now);
    click.frequency.exponentialRampToValueAtTime(1100, now + 0.035);
    clickGain.gain.setValueAtTime(0.0001, now);
    clickGain.gain.exponentialRampToValueAtTime(0.3 * HIT_SOUND_BOOST, now + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    click.connect(clickGain).connect(output);
    click.start(now);
    click.stop(now + 0.05);
    trackScheduled(click);
    const thump = audioCtx.createOscillator();
    const thumpGain = audioCtx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(190, now);
    thump.frequency.exponentialRampToValueAtTime(72, now + 0.08);
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.26 * HIT_SOUND_BOOST, now + 0.003);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    thump.connect(thumpGain).connect(output);
    thump.start(now);
    thump.stop(now + 0.1);
    trackScheduled(thump);
  }

  function syncSoundCursor(time) {
    cancelScheduledSounds();
    soundLast = time;
    soundNext = 0;
    while (soundNext < items.length && items[soundNext].time < time - 0.02) soundNext += 1;
  }

  function outputLatencySeconds() {
    let reported = 0;
    const latency = Number(audioCtx?.outputLatency);
    const base = Number(audioCtx?.baseLatency);
    if (Number.isFinite(latency) && latency > 0) reported = latency;
    else if (Number.isFinite(base) && base > 0) reported = base;
    let measured = 0;
    try {
      const timestamp = audioCtx?.getOutputTimestamp?.();
      if (timestamp && Number.isFinite(timestamp.contextTime) && timestamp.contextTime > 0) {
        measured = Math.max(0, Number(audioCtx.currentTime) - timestamp.contextTime);
      }
    } catch { /* ignore */ }
    return Math.min(0.5, Math.max(reported, measured));
  }

  function watchAudioDeviceChanges() {
    if (deviceWatchBound || !navigator.mediaDevices?.addEventListener) return;
    deviceWatchBound = true;
    navigator.mediaDevices.addEventListener('devicechange', () => {
      // 切换耳机/蓝牙后输出链路会变，重新读取延迟并取消旧链路上已排好的打击声。
      setTimeout(() => {
        if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
        if (audio) syncSoundCursor(Number(audio.currentTime) || 0);
        draw();
      }, 350);
    });
  }

  function playDueKeySounds(time) {
    if (time < soundLast - 0.12) {
      syncSoundCursor(time);
      return;
    }
    if (!audioCtx || audioCtx.state !== 'running') {
      soundLast = time;
      return;
    }
    const ctxNow = audioCtx.currentTime;
    // 提前调度一个窗口，把音符的媒体时间换算成 AudioContext 时间。
    // 画面已经按输出延迟后移，因此这里直接按媒体时间调度即可，
    // 音乐与打击声会经过同一条输出链路后在判定点响起。
    const lookahead = 0.2;
    while (soundNext < items.length && items[soundNext].time <= time + lookahead) {
      const noteTime = items[soundNext].time;
      if (noteTime >= time - 0.04) {
        const target = ctxNow + (noteTime - time);
        const when = Math.max(ctxNow + 0.001, target);
        keySound(when);
        hitSound(when);
      }
      while (soundNext < items.length && Math.abs(items[soundNext].time - noteTime) < 0.002) soundNext += 1;
    }
    soundLast = time;
  }

  function paintFps() {
    if (fpsBadge) {
      fpsBadge.textContent = `${targetFps} FPS`;
      fpsBadge.title = actualFps > 0
        ? `目标 ${targetFps} FPS · 实际 ${actualFps.toFixed(0)} FPS`
        : `目标 ${targetFps} FPS`;
    }
    if (fpsLive) {
      const live = playing && actualFps > 0;
      fpsLive.textContent = live ? `实时 ${Math.round(actualFps)} FPS` : '-- FPS';
      fpsLive.style.color = live && actualFps < targetFps * 0.8 ? 'var(--amber, #ffc857)' : 'var(--lime)';
      fpsLive.title = live ? `实时 ${actualFps.toFixed(0)} FPS · 目标 ${targetFps} FPS` : '实时帧率';
    }
  }

  function setTargetFps(value, persist = true) {
    const next = window.DCFps?.normalize ? window.DCFps.normalize(value) : Math.round(Number(value) || 60);
    targetFps = Math.max(30, Math.min(240, next || 60));
    if (persist) window.DCFps?.store?.(targetFps);
    paintFps();
  }

  function loop(ts) {
    if (!playing) return;
    const current = audio ? Number(audio.currentTime) || 0 : 0;
    playDueKeySounds(current);

    const interval = 1000 / targetFps;
    if (!drawClock) drawClock = ts;
    if (ts >= drawClock - 0.5) {
      draw();
      fpsSampleFrames += 1;
      drawClock += interval;
      if (drawClock < ts) drawClock = ts + interval;
    }

    if (!fpsSampleStart) fpsSampleStart = ts;
    if (ts - fpsSampleStart >= 250) {
      const sample = (fpsSampleFrames * 1000) / (ts - fpsSampleStart);
      actualFps = actualFps > 0 ? actualFps * 0.45 + sample * 0.55 : sample;
      fpsSampleFrames = 0;
      fpsSampleStart = ts;
      if (sample < targetFps * 0.8) lowFpsWindows += 1;
      else lowFpsWindows = 0;
      // 连续 4 个采样窗口（约 1 秒）低于目标，自动降档，避免高帧率掉到低帧率时反复卡顿。
      if (lowFpsWindows >= 4 && targetFps > 30) {
        const next = Math.max(30, Math.round(actualFps / 5) * 5);
        if (next < targetFps) {
          setTargetFps(next);
          drawClock = ts + 1000 / targetFps;
          lowFpsWindows = 0;
        }
      }
      paintFps();
    }

    if (ts - lastUi > 100) {
      lastUi = ts;
      updateUi();
    }
    raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    cancelAnimationFrame(raf);
    lastUi = 0;
    drawClock = 0;
    actualFps = 0;
    fpsSampleStart = 0;
    fpsSampleFrames = 0;
    lowFpsWindows = 0;
    paintFps();
    raf = requestAnimationFrame(loop);
  }

  async function togglePlay() {
    if (!audio || !chart) return;
    if (playing) {
      audio.pause();
      playing = false;
      cancelAnimationFrame(raf);
      actualFps = 0;
      paintFps();
      syncSoundCursor(Number(audio.currentTime) || 0);
      draw();
      updateUi();
      return;
    }
    ensureAudioContext();
    const duration = Number(audio.duration);
    if (Number.isFinite(duration) && duration > 0 && audio.currentTime >= duration - 0.08) {
      audio.currentTime = 0;
    }
    try {
      syncSoundCursor(Number(audio.currentTime) || 0);
      await audio.play();
      playing = true;
      startLoop();
      updateUi();
    } catch (error) {
      fail('播放失败：' + error.message);
    }
  }

  async function loadChart(index, preserveTime = true) {
    const token = ++loadingToken;
    levelIndex = index;
    updateLevelLabel();
    showLoading('正在载入谱面');
    try {
      const file = chartFiles[index];
      if (!file) throw new Error('没有可用的谱面文件');
      const text = await fetchChartText(file.Url);
      const svFile = findSvFile(file);
      const svText = svFile ? await fetchChartText(svFile.Url) : '';
      if (token !== loadingToken) return;
      const oldTime = audio ? Number(audio.currentTime) || 0 : 0;
      chart = F.fromTXT(text, svText, {
        bpm: Number(detail.BPM) || 180,
        startTime: Number(detail.BeginSeconds) || 0,
        level: Number(file.MusicLev) || 1,
        name: levelLabel(file),
        creator: detail.OwnerName || '',
      });
      buildItems();
      noteSkin = buildNoteSkin();
      syncSoundCursor(audio ? Number(audio.currentTime) || 0 : 0);
      if (preserveTime && audio) {
        audio.currentTime = clamp(oldTime, 0, Number.isFinite(audio.duration) ? audio.duration : oldTime);
      }
      draw();
      updateUi();
      hideLoading();
    } catch (error) {
      if (token !== loadingToken) return;
      fail(error.message || '谱面加载失败');
    }
  }

  async function boot() {
    if (!musicId || !/^\d+$/.test(musicId)) {
      fail('谱面 ID 格式不正确');
      return;
    }
    try {
      showLoading('正在载入谱面信息');
      detail = await fetchDetail();
      const files = Array.isArray(detail.ListFile) ? detail.ListFile : [];
      chartFiles = files.filter((file) => Number(file.FileType) === 1 && file.Url);
      svFiles = files.filter((file) => Number(file.FileType) === 5 && file.Url);
      if (!chartFiles.length) throw new Error('该谱面没有可播放的谱面文件');
      const audioFile = files.find((file) => Number(file.FileType) === 2 && file.Url);
      if (!audioFile) throw new Error('该谱面没有音频文件');

      levelIndex = 0;
      renderLevelMenu();
      updateLevelLabel();

      showLoading('正在载入默认皮肤');
      baseSkin = await window.DCSkin.create(await window.DCSkin.defaultFiles());
      await baseSkin.ready();
      noteSkin = buildNoteSkin();

      audio = new Audio(audioFile.Url);
      audio.preload = 'auto';
      audio.volume = 0.5; // 给打击音效留出动态范围，避免音乐盖住打击声
      audio.addEventListener('loadedmetadata', () => {
        progress.disabled = false;
        updateUi();
        draw();
      });
      audio.addEventListener('ended', () => {
        playing = false;
        cancelAnimationFrame(raf);
        syncSoundCursor(Number(audio.currentTime) || 0);
        draw();
        updateUi();
      });
      ['pause', 'seeking', 'seeked', 'waiting', 'stalled'].forEach((eventName) => {
        audio.addEventListener(eventName, () => {
          if (audio) syncSoundCursor(Number(audio.currentTime) || 0);
        });
      });
      audio.addEventListener('error', () => fail('音频加载失败'));

      await loadChart(0, false);
      draw();
      updateUi();
    } catch (error) {
      fail(error.message || '预览初始化失败');
    }
  }

  playBtn.addEventListener('click', togglePlay);
  levelButton.addEventListener('click', (event) => {
    event.stopPropagation();
    if (levelMenu.hidden) {
      renderLevelMenu();
      levelMenu.hidden = false;
      levelButton.setAttribute('aria-expanded', 'true');
    } else {
      closeLevelMenu();
    }
  });
  document.addEventListener('click', (event) => {
    if (!levelButton.parentElement.contains(event.target)) closeLevelMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeLevelMenu();
  });
  speedInput.addEventListener('input', () => {
    speedValue.textContent = Number(speedInput.value).toFixed(1);
    if (!playing) draw();
  });
  volumeInput.addEventListener('input', () => {
    soundVolume = clamp(Number(volumeInput.value) / 100, 0, 2);
    volumeValue.textContent = String(Math.round(soundVolume * 100));
    if (soundBus) soundBus.gain.value = 0.92 * soundVolume;
  });
  progress.addEventListener('input', () => {
    if (!audio) return;
    const duration = Number(audio.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;
    audio.currentTime = clamp(Number(progress.value) * duration, 0, duration);
    syncSoundCursor(audio.currentTime);
    draw();
    updateUi();
  });
  speedValue.textContent = Number(speedInput.value).toFixed(1);
  volumeValue.textContent = String(Math.round(soundVolume * 100));
  watchAudioDeviceChanges();

  const cachedFps = window.DCFps?.cached?.();
  if (cachedFps) {
    setTargetFps(cachedFps, false);
  } else if (window.DCFps?.detect) {
    window.DCFps.detect({ duration: 700 }).then((fps) => setTargetFps(fps, true)).catch(() => paintFps());
  } else {
    setTargetFps(60, false);
  }

  const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(() => draw()) : null;
  resizeObserver?.observe($('stage'));
  window.addEventListener('resize', () => draw());

  boot();
})();



