/* 公共接口响应缓存：仅缓存无需登录的 GET 请求，带 TTL、并发合并和容量上限。 */
export function createApiCache({ maxEntries = 240, maxBytes = 48 * 1024 * 1024 } = {}) {
  const entries = new Map();
  const inflight = new Map();
  let totalBytes = 0;

  function drop(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    totalBytes -= entry.bytes;
  }

  function prune() {
    const now = Date.now();
    for (const [key, entry] of entries) {
      if (entry.expires <= now) drop(key);
    }
    while (entries.size > maxEntries || totalBytes > maxBytes) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      drop(oldest);
    }
  }

  function get(key) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expires <= Date.now()) {
      drop(key);
      return null;
    }
    // 命中后移到队尾，保留常用数据
    entries.delete(key);
    entries.set(key, entry);
    return entry.value;
  }

  function set(key, value, ttlMs, bytes) {
    if (!(ttlMs > 0) || !value) return;
    drop(key);
    entries.set(key, {
      value,
      bytes: Math.max(0, Number(bytes) || 0),
      expires: Date.now() + ttlMs,
    });
    totalBytes += entries.get(key).bytes;
    prune();
  }

  async function wrap(key, ttlMs, loader, { bytesOf = () => 0, shouldCache = () => true } = {}) {
    const cached = get(key);
    if (cached) return { value: cached, hit: true };
    if (inflight.has(key)) {
      const value = await inflight.get(key);
      return { value, hit: true };
    }
    const task = (async () => {
      const value = await loader();
      if (shouldCache(value)) set(key, value, ttlMs, bytesOf(value));
      return value;
    })();
    inflight.set(key, task);
    try {
      const value = await task;
      return { value, hit: false };
    } finally {
      inflight.delete(key);
    }
  }

  function clear() {
    entries.clear();
    totalBytes = 0;
  }

  function stats() {
    return { entries: entries.size, bytes: totalBytes, inflight: inflight.size, maxEntries, maxBytes };
  }

  return { get, set, wrap, clear, stats };
}
