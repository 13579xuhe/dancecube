/* 设备帧率探测：在站点启动时测一次刷新率，谱面预览读取并用于固定渲染节奏。 */
(function () {
  'use strict';
  const KEY = 'ly_device_fps';
  const STAMP = 'ly_device_fps_at';
  const COMMON = [30, 60, 75, 90, 120, 144, 165, 240];

  function normalize(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 60;
    let best = COMMON[0];
    let diff = Math.abs(best - n);
    for (const rate of COMMON) {
      const d = Math.abs(rate - n);
      if (d < diff) {
        best = rate;
        diff = d;
      }
    }
    if (diff <= 3) return best;
    return Math.min(240, Math.max(30, Math.round(n / 5) * 5));
  }

  function cached() {
    try {
      const n = Number(localStorage.getItem(KEY));
      return Number.isFinite(n) && n > 0 ? normalize(n) : 0;
    } catch {
      return 0;
    }
  }

  function store(value) {
    const fps = normalize(value);
    try {
      localStorage.setItem(KEY, String(fps));
      localStorage.setItem(STAMP, String(Date.now()));
    } catch {
      /* 隐私模式下忽略 */
    }
    return fps;
  }

  function detect({ duration = 800 } = {}) {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame !== 'function') {
        resolve(60);
        return;
      }
      const started = performance.now();
      let last = 0;
      const deltas = [];
      const tick = (now) => {
        if (!last) {
          last = now;
        } else {
          const dt = now - last;
          last = now;
          if (dt >= 4 && dt <= 100) deltas.push(dt);
        }
        if (now - started >= duration) {
          if (deltas.length < 5) {
            resolve(60);
            return;
          }
          deltas.sort((a, b) => a - b);
          const median = deltas[Math.floor(deltas.length / 2)] || 16.67;
          resolve(normalize(1000 / median));
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  window.DCFps = { detect, normalize, cached, store, common: COMMON };
})();
