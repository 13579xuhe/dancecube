# 灵韵 · 舞立方工具箱 · 1.10.19 增量更新 2

> 这是 1.10.19 的累计增量包：包含 **缓存/压缩优化** 和 **预览实时 COMBO**。
>
> **不修改版本号、不更新 APK、不改 `data/app-version.json`。**
> 覆盖后需要重启 pm2（服务端缓存逻辑在 `server/index.js`）。

## 一、本次新增

### 预览实时 COMBO

- 位置：谱面预览画布左下角。
- 显示 `COMBO` 和当前已经过判定点的音符数。
- 每个可打击音符经过判定点时 +1。
- fake 音符不计数。
- 长条只在头部经过判定点时计数一次。
- 向前拖动进度条会快速补计；向后拖动会重置并重新计算。
- 暂停时保持当前数值。
- 重复轨道已经去重，不会重复计数。

### 缓存与压缩

包含上一个 hotfix 的内容：

- 公共 API 响应缓存（默认 20 秒，谱面列表/排行 30 秒，详情 60 秒，官谱 5 分钟）。
- 并发请求合并、写操作清空缓存、按用户隔离。
- JSON/JS/CSS/HTML/SVG/TXT/MAP 支持 Brotli / gzip。
- 带版本号的 `app.js` / `main.css` 缓存 1 年；`/vendor/`、`/dancecube/assets/` 缓存 7 天；`/img/` 缓存 1 天。
- APK 仍然 `no-store`。

## 二、包含文件

```text
server/index.js
server/lib/api-cache.js
server/lib/http-compress.js
public/dancecube/preview.html
public/dancecube/preview.css
public/dancecube/preview.js
```

没有新增依赖，不需要 `npm install`。

## 三、部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-hotfix2-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-hotfix2-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 四、验证

1. 打开任意谱面预览。
2. 左下角应出现 `COMBO 0`。
3. 播放时数值随音符经过判定点递增。
4. 拖到 50% 应直接显示该位置之前的音符数。
5. 拖回 0% 应回到 `COMBO 0`。

缓存/压缩验证：

```bash
curl -sI -H 'Accept-Encoding: br' https://dancecube.mczdly.cn/js/app.js?v=1.10.19
```

预期包含：

```text
Content-Encoding: br
Cache-Control: public, max-age=31536000, immutable
```

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
