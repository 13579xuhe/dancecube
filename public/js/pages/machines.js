import { api } from '../api.js';
import {
  esc, icon, badge, num, toast, pageHead, emptyState, errorState, loadingBlock,
  openModal, setButtonLoading, notice, dateText,
} from '../ui.js';
import { TileMap } from '../map.js';

/* 省市数据包（约 170KB）改为按需加载：进入机台页后台下载，不阻塞首屏 */
let chinaAreaPromise = null;
function ensureChinaArea() {
  if (window.provincesCities) return Promise.resolve(true);
  if (chinaAreaPromise) return chinaAreaPromise;
  chinaAreaPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = '/vendor/china-area.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.provincesCities));
    script.onerror = () => { chinaAreaPromise = null; resolve(false); };
    document.head.appendChild(script);
  });
  return chinaAreaPromise;
}

const CITIES = [
  { name: '上海', lng: 121.4737, lat: 31.2304 },
  { name: '北京', lng: 116.4074, lat: 39.9042 },
  { name: '广州', lng: 113.2644, lat: 23.1291 },
  { name: '深圳', lng: 114.0579, lat: 22.5431 },
  { name: '成都', lng: 104.0665, lat: 30.5723 },
  { name: '武汉', lng: 114.3055, lat: 30.5928 },
  { name: '杭州', lng: 120.1551, lat: 30.2741 },
  { name: '南京', lng: 118.7969, lat: 32.0603 },
];

function haversine(lng1, lat1, lng2, lat2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 浏览器定位返回 WGS84，高德底图使用 GCJ02，需要纠偏，否则会有几百米偏移。
function wgs84ToGcj02(lng, lat) {
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const outOfChina = (x, y) => x < 72.004 || x > 137.8347 || y < 0.8293 || y > 55.8271;
  const transformLat = (x, y) => {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  };
  const transformLng = (x, y) => {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  };
  if (outOfChina(Number(lng), Number(lat))) return [Number(lng), Number(lat)];
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return [Number(lng) + dLng, Number(lat) + dLat];
}

function machineImage(item) {
  if (!item.Img1) return '';
  if (/^https?:\/\//.test(item.Img1)) return item.Img1;
  const base = (api.config?.upstream || 'https://dancedemo.shenghuayule.com/Dance').replace(/\/+$/, '');
  return `${base}/${String(item.Img1).replace(/^\/+/, '')}`;
}

function distanceText(km) {
  if (!Number.isFinite(km)) return '—';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

function typeText(type) {
  return ({ 0: '经典机台', 1: 'Show+ 机台', 2: '其他机台' })[Number(type)] || '舞立方机台';
}

function readSavedPosition() {
  try {
    const saved = JSON.parse(localStorage.getItem('ly_geo') || 'null');
    if (saved && Number.isFinite(Number(saved.lng)) && Number.isFinite(Number(saved.lat))) {
      return { lng: Number(saved.lng), lat: Number(saved.lat), label: saved.isUser ? '我的位置' : (saved.label || '上次位置'), isUser: Boolean(saved.isUser) };
    }
  } catch { /* ignore */ }
  return null;
}

export async function render(view, ctx) {
  let position = readSavedPosition() || { ...CITIES[0], label: '上海 · 示例位置', isUser: false };
  let machines = [];
  let loading = false;
  let map = null;
  let destroyed = false;
  let machineQuery = '';

  view.innerHTML = `${pageHead({
    kicker: 'MACHINES',
    title: '机台地图',
    desc: '自动定位附近的舞立方机台，在高德地图上查看位置、在线状态与实拍图，并支持扫码登录机台。',
    actions: `<button class="btn btn--soft btn--sm" data-action="machine-params-top">${icon('sliders')}个人参数</button><button class="btn btn--soft btn--sm" data-action="machine-locate">${icon('compass')}使用我的定位</button>`,
  })}
  <div class="card card--pad" style="background:radial-gradient(620px 220px at 92% 0%, rgba(255,115,181,.14), transparent 62%), var(--surface-2)">
    <div style="min-width:0">
      <div style="font-size:15px;font-weight:800">自动定位附近的机台</div>
      <div class="fs-11 muted" style="margin-top:2px">打开页面会自动请求定位；也可以选择省 / 市 / 区县，或直接拖动地图查找。</div>
    </div>
    <div class="machine-region-picker">
      <select class="select" id="provinceSelect" aria-label="省份"><option value="">省份</option></select>
      <select class="select" id="citySelect" aria-label="城市" disabled><option value="">城市</option></select>
      <select class="select" id="districtSelect" aria-label="区县" disabled><option value="">区县</option></select>
    </div>
    <div class="machine-search-row">
      ${icon('search')}
      <input class="input" id="machineSearch" type="search" placeholder="搜索店名 / 地址 / 距离（公里）" autocomplete="off">
    </div>
  </div>
  <div class="section" id="machineResults">
    ${emptyState('正在准备地图', '页面会自动请求定位，也可以选择省市区。', '', 'map')}
  </div>`;

  const results = view.querySelector('#machineResults');
  view.querySelector('#machineSearch')?.addEventListener('input', (event) => {
    machineQuery = event.currentTarget.value.trim();
    if (machines.length) renderResults();
  });

  const updateCoords = () => {};

  const savePosition = () => {
    try { localStorage.setItem('ly_geo', JSON.stringify(position)); } catch { /* ignore */ }
  };

  const search = async () => {
    if (loading || destroyed) return;
    loading = true;
    results.innerHTML = loadingBlock('正在查找附近机台');
    try {
      const res = await api.proxy('api-200736037', { lng: position.lng, lat: position.lat });
      if (!view.isConnected || destroyed) return;
      if (!res.ok) {
        results.innerHTML = errorState(res.error || '机台列表暂时不可用');
        return;
      }
      machines = Array.isArray(res.data) ? res.data : [];
      renderResults();
    } catch (err) {
      if (view.isConnected) results.innerHTML = errorState(err.message);
    } finally {
      loading = false;
    }
  };

  const renderResults = () => {
    if (!machines.length) {
      results.innerHTML = emptyState('附近没有找到机台', '换一个城市或拖动地图后再搜索。', '', 'map');
      return;
    }
    const allWithDist = machines.map((m) => ({
      ...m,
      _distance: haversine(position.lng, position.lat, Number(m.Longitude), Number(m.Latitude)),
    })).sort((a, b) => a._distance - b._distance);
    const query = machineQuery.trim().toLowerCase();
    const distanceLimit = /^\d+(?:\.\d+)?$/.test(query) ? Number(query) : null;
    const withDist = allWithDist.filter((m) => {
      if (!query) return true;
      if (distanceLimit != null) return m._distance <= distanceLimit;
      return [m.PlaceName, m.Address, m.ProvinceAndCity, typeText(m.MachineType), distanceText(m._distance)]
        .some((value) => String(value || '').toLowerCase().includes(query));
    });
    if (!withDist.length) {
      results.innerHTML = emptyState('没有匹配的机台', query ? `没有找到与「${machineQuery}」相关的机台。` : '换一个城市或拖动地图后再搜索。', '', 'search');
      return;
    }
    const onlineCount = withDist.filter((m) => m.Online).length;
    results.innerHTML = `<div class="section-grid machine-layout">
      <div class="amap-shell">
        <div id="amap"></div>
        <div class="amap-badge">${badge(`${withDist.length} 台机台`, 'cyan', 'machine')}${badge(`${onlineCount} 台在线`, 'lime', 'wifi')}</div>
        <div class="amap-controls">
          <button class="icon-btn" data-action="map-zoom-in" title="放大地图">${icon('plus')}</button>
          <button class="icon-btn" data-action="map-zoom-out" title="缩小地图"><span style="font-size:20px;line-height:1;font-weight:300">−</span></button>
          <button class="icon-btn" data-action="map-locate" title="回到我的位置">${icon('compass')}</button>
          <button class="icon-btn" data-action="map-search-area" title="搜索当前地图区域">${icon('refresh')}</button>
        </div>
        <div class="amap-hint">拖动地图 · 滚轮缩放 · 点击标记查看机台</div>
        <div class="map-legend"><span class="map-legend__show">秀+</span><span class="map-legend__classic">经典</span><span class="map-legend__offline">离线</span></div>
        <div class="amap-attribution">© 高德地图</div>
      </div>
      <div class="machine-list">${withDist.map((m) => `<button class="machine-item" data-machine="${esc(m.MachineTerminalID)}" style="text-align:left;width:100%;font:inherit;color:inherit">
        <span class="machine-item__icon">${icon(m.Online ? 'wifi' : 'machine')}</span>
        <span style="min-width:0;flex:1">
          <span class="machine-item__name" style="display:flex;align-items:center;gap:6px">${esc(m.PlaceName || '未命名机台')}${m.Online ? badge('在线', 'lime') : ''}</span>
          <span class="machine-item__addr" style="display:block">${esc(m.ProvinceAndCity || '')} ${esc(m.Address || '')}</span>
          <span class="machine-item__addr" style="display:block;color:var(--cyan)">${esc(typeText(m.MachineType))}</span>
        </span>
        <span class="machine-item__dist">${esc(distanceText(m._distance))}</span>
      </button>`).join('')}</div>
    </div>
    <div class="fs-11 faint" style="margin-top:10px">地图为高德瓦片底图，机台位置来自官方数据</div>`;

    results.querySelectorAll('[data-machine]').forEach((el) => el.addEventListener('click', () => {
      const machine = withDist.find((m) => String(m.MachineTerminalID) === el.dataset.machine);
      if (machine) openMachineDetail(machine, ctx);
    }));

    requestAnimationFrame(() => {
      const mapEl = results.querySelector('#amap');
      if (!mapEl || !view.isConnected) return;
      if (map) map.destroy();
      map = new TileMap(mapEl, {
        lng: position.lng,
        lat: position.lat,
        zoom: 14,
        onSelect: (marker) => {
          const machine = withDist.find((m) => String(m.MachineTerminalID) === String(marker.id));
          if (machine) openMachineDetail(machine, ctx);
        },
        onMove: (center) => {
          position = { lng: center.lng, lat: center.lat, label: '地图中心', isUser: false };
          updateCoords();
        },
      });
      map.setMarkers(withDist.map((m) => ({
        id: m.MachineTerminalID,
        lng: Number(m.Longitude),
        lat: Number(m.Latitude),
        label: m.PlaceName || '机台',
        online: Boolean(m.Online),
        type: Number(m.MachineType),
      })));
      if (position.isUser) map.setUser(position.lng, position.lat, true);
    });
  };

  const locate = (userInitiated = false) => {
    if (!navigator.geolocation) {
      if (userInitiated) toast('当前浏览器不支持定位，请选择城市', 'warn');
      search();
      return;
    }
    results.innerHTML = loadingBlock('正在获取你的位置…');
    navigator.geolocation.getCurrentPosition((pos) => {
      if (destroyed) return;
      const [gcjLng, gcjLat] = wgs84ToGcj02(pos.coords.longitude, pos.coords.latitude);
      position = {
        lng: gcjLng,
        lat: gcjLat,
        label: '我的位置',
        isUser: true,
      };
      savePosition();
      updateCoords();
      if (userInitiated) toast('定位成功，正在查找附近机台', 'success');
      search();
    }, (err) => {
      if (destroyed) return;
      if (userInitiated) toast(`定位失败：${err.message}。已使用当前中心位置。`, 'warn', 4000);
      search();
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 });
  };

  const setupRegionPicker = () => {
    const provinceSelect = view.querySelector('#provinceSelect');
    const citySelect = view.querySelector('#citySelect');
    const districtSelect = view.querySelector('#districtSelect');
    if (!provinceSelect || !citySelect || !districtSelect) return;
    const data = window.provincesCities || {};
    const fill = (select, items, placeholder) => {
      select.innerHTML = `<option value="">${placeholder}</option>${items.map((item) => `<option value="${esc(item)}">${esc(item)}</option>`).join('')}`;
    };
    const coordFor = (...names) => {
      for (const name of names) {
        if (!name) continue;
        const coords = window.cityCoordinates?.[name];
        if (Array.isArray(coords) && coords.length >= 2) return coords;
      }
      return null;
    };
    const applyRegion = () => {
      const province = provinceSelect.value;
      const city = citySelect.value;
      const district = districtSelect.value;
      if (!city) return;
      const coords = coordFor(district, city, city === '市辖区' ? province : '', province);
      if (!coords) {
        toast('没有找到该区域的中心坐标，请拖动地图查找', 'warn');
        return;
      }
      position = {
        lng: Number(coords[0]),
        lat: Number(coords[1]),
        label: [province, city === '市辖区' ? '' : city, district].filter(Boolean).join(' · '),
        isUser: false,
      };
      savePosition();
      updateCoords();
      search();
    };
    const provinces = Object.keys(data).sort((a, b) => a.localeCompare(b, 'zh'));
    fill(provinceSelect, provinces, '省份');
    provinceSelect.addEventListener('change', () => {
      const province = provinceSelect.value;
      districtSelect.disabled = true;
      fill(districtSelect, [], '区县');
      if (!province) {
        citySelect.disabled = true;
        fill(citySelect, [], '城市');
        return;
      }
      const cities = window.getCitiesByProvince ? window.getCitiesByProvince(province) : Object.keys(data[province] || {});
      citySelect.disabled = false;
      fill(citySelect, cities, '城市');
    });
    citySelect.addEventListener('change', () => {
      const province = provinceSelect.value;
      const city = citySelect.value;
      if (!city) {
        districtSelect.disabled = true;
        fill(districtSelect, [], '区县');
        return;
      }
      const districts = window.getDistrictsByCity ? window.getDistrictsByCity(province, city) : [];
      districtSelect.disabled = districts.length === 0;
      fill(districtSelect, districts, districts.length ? '区县' : '无区县');
      applyRegion();
    });
    districtSelect.addEventListener('change', () => {
      if (districtSelect.value) applyRegion();
    });
  };
  // 省市选择器依赖 china-area.js：已加载则立即初始化，否则后台加载完成后初始化
  if (window.provincesCities) {
    setupRegionPicker();
  } else {
    ensureChinaArea().then((ready) => {
      if (ready && !destroyed && view.isConnected) setupRegionPicker();
    });
  }

  view.querySelector('[data-action="machine-locate"]')?.addEventListener('click', () => locate(true));
  view.querySelector('[data-action="machine-params-top"]')?.addEventListener('click', () => openParamsPrompt(ctx));

  // 地图控件使用事件委托，因为地图在每次搜索后重建
  results.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action || !map) return;
    if (action === 'map-zoom-in') map.zoomIn();
    else if (action === 'map-zoom-out') map.zoomOut();
    else if (action === 'map-locate') locate(true);
    else if (action === 'map-search-area') {
      position = { ...map.getCenter(), label: '地图中心', isUser: false };
      updateCoords();
      search();
    }
  });

  // 首次进入自动定位；被拒绝时自动回退到上次位置 / 上海示例
  setTimeout(() => locate(false), 350);

  return () => {
    destroyed = true;
    map?.destroy();
    map = null;
  };
}

function openMachineNavigation(machine, type) {
  const lat = Number(machine.Latitude);
  const lng = Number(machine.Longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    toast('该机台没有有效坐标', 'warn');
    return;
  }
  const name = machine.PlaceName || '机台';
  if (window.AndroidNav && typeof window.AndroidNav.navigate === 'function') {
    window.AndroidNav.navigate(type, lat, lng, name);
    return;
  }
  const urls = {
    amap: `androidamap://navi?sourceApplication=LingYun&poiname=${encodeURIComponent(name)}&lat=${lat}&lon=${lng}&dev=0&style=2`,
    baidu: `baidumap://map/direction?destination=${encodeURIComponent(name)}|${lat},${lng}&coord_type=gcj02&mode=driving&src=lingyun`,
    apple: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`,
  };
  const url = urls[type];
  if (!url) return;
  window.location.href = url;
}

function openMachineDetail(machine, ctx) {
  const img = machineImage(machine);
  const modal = openModal({
    title: machine.PlaceName || '机台详情',
    subtitle: `${machine.ProvinceAndCity || ''} ${machine.Address || ''}`,
    size: 'wide',
    content: `<div class="stack" style="gap:16px">
      ${img ? `<img src="${esc(img)}" alt="机台实拍" style="width:100%;max-height:320px;object-fit:cover;border-radius:14px" referrerpolicy="no-referrer">` : `<div class="map-panel" style="min-height:180px">${icon('machine', '', 44)}</div>`}
      <div class="row" style="gap:8px">
        <span id="machineOnline">${badge(machine.Online ? '在线' : '离线 / 未知', machine.Online ? 'lime' : 'amber', 'wifi')}</span>
        ${badge(typeText(machine.MachineType), 'cyan', 'machine')}
        ${machine.VerifiedState ? badge(`已认证 ${machine.VerifiedState}`, 'violet', 'check') : ''}
      </div>
      <div class="info-grid">
        <div class="info-cell"><div class="info-cell__label">省份 / 城市</div><div class="info-cell__value">${esc(machine.ProvinceAndCity || '—')}</div></div>
        <div class="info-cell"><div class="info-cell__label">坐标</div><div class="info-cell__value mono">${esc(machine.Longitude)}, ${esc(machine.Latitude)}</div></div>
        <div class="info-cell"><div class="info-cell__label">更新</div><div class="info-cell__value">${esc(dateText(machine.UpdateTime, true))}</div></div>
        <div class="info-cell" style="grid-column:1/-1"><div class="info-cell__label">地址</div><div class="info-cell__value" style="white-space:normal">${esc(machine.Address || '—')}</div></div>
      </div>
      <div class="row machine-nav-actions" style="gap:6px;flex-wrap:wrap">
        ${Number.isFinite(Number(machine.Longitude)) && Number.isFinite(Number(machine.Latitude)) ? `
          <button class="btn btn--soft btn--sm" data-action="machine-nav" data-nav="amap">${icon('compass')}高德导航</button>
          <button class="btn btn--soft btn--sm" data-action="machine-nav" data-nav="baidu">${icon('compass')}百度导航</button>
          <button class="btn btn--soft btn--sm" data-action="machine-nav" data-nav="apple">${icon('map')}苹果导航</button>
        ` : ''}
        <button class="btn btn--soft btn--sm" data-action="machine-online">${icon('refresh')}刷新在线状态</button>
      </div>
      ${notice('扫码登录机台需要你已在机台屏幕获得二维码。该操作会把你的账号登录到对应机台，请确认机台在你身边。', 'warn', 'shield')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });

  modal.body.querySelectorAll('[data-action="machine-nav"]').forEach((btn) => {
    btn.addEventListener('click', () => openMachineNavigation(machine, btn.dataset.nav));
  });

  modal.body.querySelector('[data-action="machine-online"]')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    setButtonLoading(btn, true, '查询中');
    try {
      const res = await api.proxy('api-200763320', { machineId: machine.MachineTerminalID });
      if (!res.ok) throw new Error(res.error || '查询失败');
      const online = Boolean(res.data?.Online ?? res.data);
      const box = modal.body.querySelector('#machineOnline');
      if (box) box.innerHTML = badge(online ? '在线' : '离线 / 未知', online ? 'lime' : 'amber', 'wifi');
      toast(online ? '机台在线' : '机台离线或状态未知', online ? 'success' : 'warn');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });
}

function openAppLogin(machine, ctx) {
  if (!ctx.requireLogin('扫码登录机台需要先登录')) return;
  const modal = openModal({
    title: '扫码登录机台',
    subtitle: machine.PlaceName || machine.MachineTerminalID,
    content: `<form id="appLoginForm" class="stack">
      <div class="field">
        <label class="field__label">机台二维码内容 <span class="req">*</span></label>
        <textarea class="textarea" id="qrCodeInput" rows="3" placeholder="粘贴机台屏幕二维码中的内容 / 编号" style="font-family:var(--mono);font-size:11px"></textarea>
        <div class="field__hint">登录成功后，机台会使用你的账号开始会话。</div>
      </div>
      ${notice('请确保你就在该机台旁边，避免把账号登录到陌生机台。', 'warn', 'alert')}
      <button class="btn btn--primary btn--block" type="submit">${icon('qr')}确认登录机台</button>
    </form>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button>`,
  });
  modal.body.querySelector('#appLoginForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const qrCode = modal.body.querySelector('#qrCodeInput').value.trim();
    if (!qrCode) { toast('请填写机台二维码内容', 'warn'); return; }
    const btn = event.submitter || modal.body.querySelector('button[type="submit"]');
    setButtonLoading(btn, true, '登录中');
    try {
      await api.call('api-200735916', { qrCode });
      toast('机台登录成功', 'success');
      modal.close();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setButtonLoading(btn, false);
    }
  });
}

function openParamsPrompt(ctx) {
  const modal = openModal({
    title: '个人参数',
    subtitle: '输入机台 ID 查看该机台保存的个人参数',
    content: `<div class="stack">
      <div class="field"><label class="field__label">机台 ID <span class="req">*</span></label><input class="input" id="paramsMachineId" inputmode="numeric" placeholder="例如 6468298263345758359" autofocus></div>
      ${notice('个人参数属于机台与本账号的绑定信息，不在机台卡片中直接展示。', '', 'sliders')}
    </div>`,
    footer: `<button class="btn btn--soft" data-modal-close>取消</button><button class="btn btn--primary" data-action="params-go">${icon('sliders')}查看参数</button>`,
  });
  modal.footer.querySelector('[data-action="params-go"]')?.addEventListener('click', () => {
    const id = modal.body.querySelector('#paramsMachineId').value.trim();
    if (!id) { toast('请输入机台 ID', 'warn'); return; }
    modal.close();
    openMachineParams({ MachineTerminalID: id }, ctx);
  });
}

async function openMachineParams(machine, ctx) {
  const modal = openModal({
    title: '个人参数详情',
    subtitle: `机台 ${machine.MachineTerminalID}`,
    size: 'wide',
    content: loadingBlock('正在获取个人参数'),
    footer: `<button class="btn btn--soft" data-modal-close>关闭</button>`,
  });
  const res = await api.proxy('api-200737741', { machineId: machine.MachineTerminalID, gold: 0 }).catch((err) => ({ ok: false, error: err.message }));
  if (!modal.body.isConnected) return;
  if (!res.ok) {
    modal.body.innerHTML = errorState(res.needLogin ? '该功能需要登录后使用' : res.error);
    return;
  }
  const data = res.data;
  if (data == null || data === '') {
    modal.body.innerHTML = emptyState('暂无个人参数', '该机台没有返回参数，或你需要先在公众号完成绑定。', '', 'sliders');
    return;
  }
  if (Array.isArray(data)) {
    modal.body.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>项目</th><th>值</th></tr></thead><tbody>
      ${data.map((row) => `<tr><td>${esc(row.Name || row.Key || row.Title || JSON.stringify(row))}</td><td class="mono">${esc(row.Value ?? row.Text ?? '')}</td></tr>`).join('')}
    </tbody></table></div>`;
  } else {
    modal.body.innerHTML = `<div class="card card--tight">${Object.entries(data).map(([k, v]) => `<div class="kv__row"><span class="kv__key">${esc(k)}</span><span class="kv__val">${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</span></div>`).join('')}</div>`;
  }
}
