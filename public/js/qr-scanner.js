import { api } from './api.js';
import { openModal, setButtonLoading, toast } from './ui.js';

let decoderPromise = null;
function loadDecoder() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (decoderPromise) return decoderPromise;
  decoderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/jsQR.js';
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => reject(new Error('二维码解码组件加载失败'));
    document.head.appendChild(script);
  });
  return decoderPromise;
}

async function getRearCamera() {
  const base = { audio: false };
  try {
    return await navigator.mediaDevices.getUserMedia({
      ...base,
      video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch {
    return navigator.mediaDevices.getUserMedia({
      ...base,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  }
}

function requestLocationPermission() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (position) => {
      try {
        sessionStorage.setItem('ly_last_position', JSON.stringify({
          lng: position.coords.longitude,
          lat: position.coords.latitude,
          accuracy: position.coords.accuracy,
          ts: Date.now(),
        }));
      } catch { /* ignore */ }
    },
    () => { /* 位置被拒绝时不影响扫码 */ },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
}

function requestCameraAccess() {
  return new Promise((resolve) => {
    let settled = false;
    const supported = Boolean(navigator.mediaDevices?.getUserMedia);
    const modal = openModal({
      title: '请求相机和位置权限',
      subtitle: '扫描机台二维码',
      className: 'qr-modal camera-permission-modal',
      content: `<div class="camera-permission">
        <div class="camera-permission__icon">${'📷'}</div>
        <div class="camera-permission__title">允许使用摄像头和位置信息？</div>
        <div class="camera-permission__permissions">
          <span>${'📷'} 后置摄像头：扫描机台二维码</span>
          <span>${'📍'} 位置信息：查找附近机台</span>
        </div>
        <div class="camera-permission__text">摄像头画面只用于本地识别二维码，不会上传或保存；位置仅用于机台地图定位。</div>
        ${supported ? '' : `<div class="camera-permission__warn">当前局域网 HTTP 地址无法直接调用网页摄像头，将改用手机系统相机拍照识别。</div>`}
        <div id="cameraPermissionStatus" class="camera-permission__status"></div>
      </div>`,
      footer: `<button class="btn btn--soft" data-camera-deny>禁止</button><button class="btn btn--primary" data-camera-allow>${supported ? '允许并继续' : '打开系统相机'}</button>`,
      onClose: () => { if (!settled) { settled = true; resolve(null); } },
    });
    const allow = modal.footer.querySelector('[data-camera-allow]');
    const deny = modal.footer.querySelector('[data-camera-deny]');
    deny?.addEventListener('click', () => {
      if (settled) return;
      settled = true;
      modal.close();
      resolve(null);
    });
    allow?.addEventListener('click', async () => {
      if (settled) return;
      if (!supported) {
        settled = true;
        requestLocationPermission();
        modal.close();
        resolve({ fallback: true });
        return;
      }
      const status = modal.body.querySelector('#cameraPermissionStatus');
      setButtonLoading(allow, true, '请求中');
      try {
        const stream = await getRearCamera();
        requestLocationPermission();
        settled = true;
        modal.close();
        resolve({ stream });
      } catch (err) {
        if (status) {
          status.textContent = err?.name === 'NotAllowedError'
            ? '你拒绝了相机权限，可再次点击允许或使用系统相机拍照。'
            : `无法打开后置摄像头：${err.message}`;
        }
        setButtonLoading(allow, false);
      }
    });
  });
}

export async function openQrScanner() {
  if (!api.session?.authenticated) {
    toast('请先登录后再扫描机台二维码', 'warn');
    location.hash = '#/login';
    return;
  }

  const access = await requestCameraAccess();
  if (!access) return;
  let stream = access.stream || null;
  let permissionError = access.error || null;
  let raf = 0;
  let stopped = false;
  let lastCode = '';
  let handling = false;
  let decoder = null;

  const modal = openModal({
    title: '扫描二维码',
    subtitle: '对准机台二维码，自动识别并登录',
    className: 'qr-modal',
    content: `<div class="qr-scanner">
      <div class="qr-video-wrap">
        <video id="qrVideo" playsinline autoplay muted></video>
        <div class="qr-scan-frame"></div>
      </div>
      <div id="qrScanStatus" class="qr-scan-status">正在启动相机…</div>
      <div class="qr-camera-actions">
        <label class="btn btn--soft btn--sm" for="qrPhotoInput">${'📷'} 用相机拍照扫码</label>
        <input type="file" id="qrPhotoInput" accept="image/*" capture="environment" hidden>
        <button class="btn btn--soft btn--sm" type="button" data-action="qr-rescan">重新启动相机</button>
      </div>
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
    onClose: stop,
  });

  const video = modal.body.querySelector('#qrVideo');
  const status = modal.body.querySelector('#qrScanStatus');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = '当前链接无法直接调用摄像头，请用“相机拍照扫码”';
      return;
    }
    if (stream) {
      decoder = decoder || await loadDecoder();
      video.srcObject = stream;
      await video.play();
      status.textContent = '相机权限已允许，将机台二维码放入框内';
      scan();
      return;
    }
    if (permissionError?.name === 'NotAllowedError') {
      status.textContent = '相机权限被拒绝，可用“相机拍照扫码”';
      return;
    }
    try {
      decoder = await loadDecoder();
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      permissionError = null;
      if (stopped) { stop(); return; }
      video.srcObject = stream;
      await video.play();
      status.textContent = '将机台二维码放入框内';
      scan();
    } catch (err) {
      permissionError = err;
      status.textContent = err?.name === 'NotAllowedError'
        ? '相机权限被拒绝，可用“相机拍照扫码”'
        : `无法启动相机：${err.message}，可用拍照扫码`;
    }
  }

  function decodeImage(imageData, width, height) {
    return decoder?.(imageData, width, height, { inversionAttempts: 'dontInvert' });
  }

  function scan() {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = decodeImage(image.data, image.width, image.height);
      if (result?.data && result.data !== lastCode && !handling) {
        lastCode = result.data;
        handle(result.data);
      }
    }
    raf = requestAnimationFrame(scan);
  }

  async function handle(qrCode) {
    if (!qrCode || handling) return;
    handling = true;
    status.textContent = '已识别二维码，正在登录机台…';
    try {
      await api.call('api-200735916', { qrCode });
      status.textContent = '登录成功';
      toast('机台登录成功', 'success');
      stop();
      modal.close();
    } catch (err) {
      status.textContent = err?.data?.Message || err?.data?.message || err.message || '登录失败，请重试';
      setTimeout(() => { handling = false; lastCode = ''; }, 2500);
    }
  }

  modal.body.querySelector('[data-action="qr-rescan"]')?.addEventListener('click', () => {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    permissionError = null;
    stopped = false;
    start();
  });

  modal.body.querySelector('#qrPhotoInput')?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    status.textContent = '正在识别照片中的二维码…';
    try {
      decoder = decoder || await loadDecoder();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('图片读取失败'));
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = dataUrl;
      await image.decode();
      const maxSide = 1400;
      const ratio = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = decodeImage(pixels.data, pixels.width, pixels.height);
      if (result?.data) handle(result.data);
      else status.textContent = '照片中没有识别到二维码，请重新拍摄';
    } catch (err) {
      status.textContent = `图片识别失败：${err.message}`;
    }
  });

  function stop() {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) video.srcObject = null;
  }

  start();
}
