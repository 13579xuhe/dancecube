/*
 * 轻量高德瓦片地图
 * 使用高德公开栅格瓦片作为背景，不依赖 JS API Key。
 * 仅负责：瓦片绘制、平移、缩放、机台标记、用户位置标记。
 */

const TILE = 256;
const MAX_LAT = 85.05112878;

function clampLat(lat) {
  return Math.max(-MAX_LAT, Math.min(MAX_LAT, Number(lat) || 0));
}

function project(lng, lat, zoom) {
  const world = TILE * 2 ** zoom;
  const x = ((Number(lng) + 180) / 360) * world;
  const rad = (clampLat(lat) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * world;
  return { x, y };
}

function unproject(x, y, zoom) {
  const world = TILE * 2 ** zoom;
  const lng = (x / world) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / world;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lng, lat };
}

export class TileMap {
  constructor(element, options = {}) {
    this.el = element;
    this.zoom = options.zoom || 14;
    this.center = { lng: options.lng || 121.4737, lat: options.lat || 31.2304 };
    this.markers = [];
    this.onSelect = options.onSelect || (() => {});
    this.onMove = options.onMove || (() => {});
    this.drag = null;
    this.pointers = new Map();
    this.pinch = null;
    this.destroyed = false;

    this.el.classList.add('amap');
    this.el.innerHTML = '<div class="amap__tiles" aria-hidden="true"></div><div class="amap__markers"></div><div class="map-user" id="amapUser" hidden><span></span><em>我的位置</em></div>';
    this.tilesEl = this.el.querySelector('.amap__tiles');
    this.markersEl = this.el.querySelector('.amap__markers');
    this.userEl = this.el.querySelector('#amapUser');

    this.onPointerDown = this.handlePointerDown.bind(this);
    this.onPointerMove = this.handlePointerMove.bind(this);
    this.onPointerUp = this.handlePointerUp.bind(this);
    this.onWheel = this.handleWheel.bind(this);
    this.el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.el.addEventListener('wheel', this.onWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.render());
    this.resizeObserver.observe(this.el);
    this.render();
  }

  setView(lng, lat, zoom = this.zoom) {
    this.center = { lng: Number(lng) || 0, lat: clampLat(lat) };
    this.zoom = Math.max(3, Math.min(18, Number(zoom) || 14));
    this.render();
  }

  setMarkers(list) {
    this.markers = Array.isArray(list) ? list : [];
    this.renderMarkers();
  }

  setUser(lng, lat, show = true) {
    this.user = { lng: Number(lng), lat: Number(lat) };
    this.userEl.hidden = !show;
    this.renderMarkers();
  }

  zoomIn() { this.setView(this.center.lng, this.center.lat, this.zoom + 1); }
  zoomOut() { this.setView(this.center.lng, this.center.lat, this.zoom - 1); }
  getCenter() { return { ...this.center }; }
  getZoom() { return this.zoom; }

  tileUrl(x, y, z) {
    const sub = 1 + ((x + y) % 4);
    return `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`;
  }

  render() {
    if (this.destroyed || !this.el.isConnected) return;
    const width = this.el.clientWidth;
    const height = this.el.clientHeight;
    if (!width || !height) return;
    const center = project(this.center.lng, this.center.lat, this.zoom);
    const left = center.x - width / 2;
    const top = center.y - height / 2;
    this.viewport = { left, top, width, height };

    const minX = Math.floor(left / TILE);
    const maxX = Math.floor((left + width) / TILE);
    const minY = Math.floor(top / TILE);
    const maxY = Math.floor((top + height) / TILE);
    const maxTile = 2 ** this.zoom;
    const tiles = [];
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        if (y < 0 || y >= maxTile) continue;
        const wrappedX = ((x % maxTile) + maxTile) % maxTile;
        tiles.push(`<img class="amap__tile" src="${this.tileUrl(wrappedX, y, this.zoom)}" alt="" draggable="false" loading="eager" referrerpolicy="no-referrer" style="left:${x * TILE - left}px;top:${y * TILE - top}px">`);
      }
    }
    this.tilesEl.innerHTML = tiles.join('');
    this.renderMarkers();
  }

  renderMarkers() {
    if (!this.viewport || !this.markersEl) return;
    const { left, top, width, height } = this.viewport;
    const html = [];
    for (const marker of this.markers) {
      const p = project(marker.lng, marker.lat, this.zoom);
      const x = p.x - left;
      const y = p.y - top;
      if (x < -60 || x > width + 60 || y < -60 || y > height + 60) continue;
      const online = marker.online;
      const type = Number(marker.type);
      const color = !online ? '#4f5560' : type === 1 ? '#a855f7' : '#5aa2ff';
      const glow = !online ? 'rgba(79,85,96,.10)' : type === 1 ? 'rgba(168,85,247,.16)' : 'rgba(90,162,255,.15)';
      const pinClass = !online ? 'map-pin--offline' : type === 1 ? 'map-pin--show' : 'map-pin--classic';
      html.push(`<button class="map-pin ${pinClass}" data-marker-id="${escapeAttr(marker.id)}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px" title="${escapeAttr(marker.label || '机台')}">
        <span class="map-pin__dot" style="background:${color};box-shadow:0 0 0 5px ${glow},0 0 24px ${color}"></span>
        <span class="map-pin__label">${escapeHtml(marker.label || '机台')}</span>
      </button>`);
    }
    this.markersEl.innerHTML = html.join('');
    this.markersEl.querySelectorAll('[data-marker-id]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const marker = this.markers.find((m) => String(m.id) === btn.dataset.markerId);
        if (marker) this.onSelect(marker);
      });
    });

    if (this.user && this.userEl) {
      const p = project(this.user.lng, this.user.lat, this.zoom);
      const x = p.x - left;
      const y = p.y - top;
      this.userEl.hidden = false;
      this.userEl.style.left = `${x}px`;
      this.userEl.style.top = `${y}px`;
    }
  }

  handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest('.map-pin')) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size >= 2) {
      const points = [...this.pointers.values()].slice(0, 2);
      this.pinch = {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1,
        zoom: this.zoom,
      };
      this.drag = null;
      this.el.classList.remove('dragging');
      return;
    }
    this.drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      center: { ...this.center },
      moved: false,
    };
    this.el.classList.add('dragging');
    this.el.setPointerCapture?.(event.pointerId);
  }

  handlePointerMove(event) {
    if (this.pointers.has(event.pointerId)) {
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (this.pinch && this.pointers.size >= 2) {
      const points = [...this.pointers.values()].slice(0, 2);
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
      const nextZoom = Math.max(3, Math.min(18, this.pinch.zoom + Math.log2(distance / this.pinch.distance)));
      if (nextZoom !== this.zoom) this.setView(this.center.lng, this.center.lat, nextZoom);
      return;
    }
    if (!this.drag || event.pointerId !== this.drag.id) return;
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 2) return;
    this.drag.moved = true;
    const origin = project(this.drag.center.lng, this.drag.center.lat, this.zoom);
    const next = unproject(origin.x - dx, origin.y - dy, this.zoom);
    this.center = next;
    this.render();
  }

  handlePointerUp(event) {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (!this.drag || event.pointerId !== this.drag.id) return;
    const moved = this.drag.moved;
    this.drag = null;
    this.el.classList.remove('dragging');
    if (moved) this.onMove(this.getCenter());
  }

  handleWheel(event) {
    event.preventDefault();
    const delta = event.deltaY > 0 ? -1 : 1;
    this.setView(this.center.lng, this.center.lat, this.zoom + delta);
    this.onMove(this.getCenter());
  }

  destroy() {
    this.destroyed = true;
    this.el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.el.removeEventListener('wheel', this.onWheel);
    this.resizeObserver?.disconnect();
    this.markersEl.innerHTML = '';
    this.tilesEl.innerHTML = '';
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}
