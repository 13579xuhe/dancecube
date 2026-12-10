import fs from 'node:fs';
import path from 'node:path';

const API_BASE = 'https://dancedemo.shenghuayule.com/Dance';
const RANK_CATEGORIES = [1, 2, 4, 5, 6, 101];
const REFRESH_DAY = 16;

export class CoverLibrary {
  constructor(file) {
    this.file = file;
    this.data = { updatedAt: 0, covers: {} };
    this.refreshing = null;
    this.timer = null;
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object') {
        this.data = {
          updatedAt: Number(raw.updatedAt) || 0,
          covers: raw.covers && typeof raw.covers === 'object' ? raw.covers : {},
        };
      }
    } catch {
      this.data = { updatedAt: 0, covers: {} };
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(temp, this.file);
  }

  snapshot() {
    return { updatedAt: this.data.updatedAt, covers: this.data.covers };
  }

  merge(covers) {
    if (!covers || typeof covers !== 'object') return 0;
    let added = 0;
    for (const [id, url] of Object.entries(covers)) {
      if (!/^\d+$/.test(String(id)) || typeof url !== 'string' || !/^https?:\/\//.test(url)) continue;
      if (!this.data.covers[id]) added += 1;
      this.data.covers[id] = url;
    }
    if (added) this.save();
    return added;
  }

  async refresh() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const covers = {};
      for (const category of RANK_CATEGORIES) {
        for (let page = 1; page <= 10; page += 1) {
          const url = `${API_BASE}/api/User/GetMusicRankingNew?page=${page}&pagesize=20&musicIndex=${category}`;
          let payload;
          try {
            const response = await fetch(url, { headers: { Accept: 'application/json' } });
            if (!response.ok) break;
            payload = await response.json();
          } catch {
            break;
          }
          const list = Array.isArray(payload?.List) ? payload.List : [];
          if (!list.length) break;
          for (const song of list) {
            if (song?.MusicID && song.Cover) covers[String(song.MusicID)] = song.Cover;
          }
          if (list.length < 20) break;
        }
      }
      const added = this.merge(covers);
      this.data.updatedAt = Date.now();
      this.save();
      console.log(`[封面库] 已刷新：${Object.keys(this.data.covers).length} 首，新增 ${added} 首`);
      return this.snapshot();
    })().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  isDue(now = new Date()) {
    if (!Object.keys(this.data.covers).length) return true;
    const due = new Date(now.getFullYear(), now.getMonth(), REFRESH_DAY);
    if (now < due) return false;
    return !this.data.updatedAt || this.data.updatedAt < due.getTime();
  }

  startScheduler() {
    const check = () => {
      if (this.isDue()) this.refresh().catch((err) => console.error('[封面库] 刷新失败:', err.message));
    };
    setTimeout(check, 4000).unref?.();
    this.timer = setInterval(check, 6 * 60 * 60 * 1000);
    this.timer.unref?.();
  }
}
