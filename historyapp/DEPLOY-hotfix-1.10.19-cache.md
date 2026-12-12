# 灵韵 · 舞立方工具箱 · 1.10.19 缓存优化增量包

> 这是 1.10.19 的服务端增量更新，只包含缓存与压缩优化。
>
> **不修改版本号、不更新 APK、不改 `data/app-version.json`。**
> 部署后需要重启 pm2。

## 一、本次优化

1. 公共 API 响应缓存：
   - 仅缓存无需登录的 GET 接口。
   - 默认 TTL 20 秒；谱面列表/排行 30 秒、谱面详情 60 秒、官谱全量 5 分钟。
   - 同一查询并发请求合并，避免重复打官方接口。
   - 写操作成功后自动清空公共缓存。
   - 缓存按用户隔离，最大 240 条 / 48 MB。
2. HTTP 压缩：
   - JSON、JS、CSS、HTML、SVG、TXT、MAP 支持 Brotli / gzip。
   - API 响应和静态资源首次加载体积明显减小。
3. 静态资源缓存：
   - 带 `?v=1.10.19` 的 `app.js` / `main.css`：1 年 immutable。
   - `/vendor/`、`/dancecube/assets/`：7 天 immutable。
   - `/img/`：1 天。
   - APK 仍然 `no-store`。

## 二、包含文件

```text
server/index.js
server/lib/api-cache.js
server/lib/http-compress.js
```

没有新增依赖，不需要 `npm install`，也不需要覆盖 `node_modules`。

## 三、部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-hotfix1-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-hotfix1-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 四、验证

```bash
pm2 list
curl -sI -H 'Accept-Encoding: br' https://dancecube.mczdly.cn/js/app.js?v=1.10.19
curl -sI -H 'Accept-Encoding: gzip' https://dancecube.mczdly.cn/js/pages/charts.js
```

预期静态资源返回：

```text
Content-Encoding: br
Cache-Control: public, max-age=31536000, immutable
```

API 缓存：

```bash
curl -s -o /dev/null -D - -X POST https://dancecube.mczdly.cn/api/proxy \
  -H 'Content-Type: application/json' \
  -d '{"id":"api-200762619","query":{"page":1,"pagesize":10,"orderby":3,"ordertype":2}}' | grep -i x-cache
```

第一次应为 `X-Cache: MISS`，短时间内第二次应为 `X-Cache: HIT`。

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
