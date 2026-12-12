# 灵韵 · 舞立方工具箱 · 1.10.19 部署包

> 本次是 1.10.18 的修复版本，APK 同步升级。
>
> **APK：versionCode 21 / versionName 1.10.19。**
> `data/app-version.json` 的 `minVersion` 为 `1.10.19`，旧版 App 启动时会被强制更新。

## 一、本次修复

1. 谱师回复评论改用 `POST /api/MusicData/CommentScore?musicId=&score=`，请求体为 `Content + ParentID`，评分沿用被回复评论。
2. 修正自制谱排序：
   - 热度最高：`orderby=2`（点赞数降序）
   - 价格从高到低：`orderby=3, ordertype=2`
   - 价格从低到高：`orderby=3, ordertype=1`
3. 谱面预览：
   - 按实际输出延迟（`outputLatency` / `getOutputTimestamp`）整体对齐音画。
   - 耳机/蓝牙设备切换后重新读取延迟并重排打击声。
   - 同一轨道、同一时刻的重复音符去重，不再重复渲染或重复播放打击音。
4. 暂停、跳转、缓冲时取消已排程的打击声。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.10.19.zip` | 8,983,799 | `64c790e525e28e230a36dcf3bf4b21ed87f9803fc036901c355f86a3b2561e4e` |
| `lingyuntools-app-1.10.19-linux.zip` | 73,260 | `ed012aefa9d55bc85b0a0c49fecf0d81832cde91ed1f6111bee7720180b397c8` |
| `public/download/lingyuntools.apk` | 24,863 | `508fa99b843f723acdeda72df2e5344b0f4be0998cf5cfec9311e217dfcf536e` |

- **deploy 包**：完整部署包，包含 `node_modules`。
- **app-linux 包**：1.10.18 → 1.10.19 的增量更新包，不包含 `node_modules`（依赖未变化），需要服务器已经是 1.10.18。

## 三、主要变更文件

| 文件 | 说明 |
| --- | --- |
| `server/spec.json` | 新增 `api-comment-score` 接口 |
| `public/js/pages/charts.js` | 回复接口、排序选项修复 |
| `public/js/pages/shop.js` | 排序选项修复 |
| `public/dancecube/preview.js` | 音画延迟对齐、耳机切换重排、重复轨道去重 |
| `public/index.html` | 缓存戳升级到 `1.10.19` |
| `server/lib/upstream.js` | 服务端版本号升级到 `1.10.19` |
| `package.json` | 版本号升级到 `1.10.19` |
| `data/app-version.json` | `version` / `minVersion` 更新为 `1.10.19` |
| `public/download/lingyuntools.apk` | 1.10.19 重签名 APK（versionCode 21） |

## 四、上传

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.10.19.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-linux.zip" root@64.90.31.19:/tmp/
```

## 五、服务器部署

完整覆盖：

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools

cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-deploy-1.10.19.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

从 1.10.18 增量覆盖（推荐本次使用，包体只有 73 KB）：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> 本次修改了 `server/spec.json`，只覆盖静态文件不重启 pm2 时，回复评论接口仍会提示未知接口。

## 六、部署后检查

```bash
pm2 list
cat /var/www/lingyuntools/data/app-version.json
curl -s https://dancecube.mczdly.cn/api/config
curl -s https://dancecube.mczdly.cn/api/app-version
curl -s https://dancecube.mczdly.cn/api/tools/limits
curl -s https://dancecube.mczdly.cn/js/pages/charts.js | grep '价格从高到低'
```

预期：

- `/api/config` 返回 `"version":"1.10.19"`。
- `/api/app-version` 返回 `"version":"1.10.19"`、`"minVersion":"1.10.19"`。
- `/api/tools/limits` 正常。
- 谱面库排序选项包含「热度最高 / 价格从高到低 / 价格从低到高」。

## 七、功能验证

1. 谱面库排序：价格高→低、价格低→高、热度最高分别对应正确的字段。
2. 谱师在自己谱面下回复评论，请求 `/api/MusicData/CommentScore`，回复成功。
3. 谱面预览：连接/断开耳机后关闭重开预览，打击声与音符判定点同步。
4. 同一轨道同时刻的重复音符只渲染一个。
5. 旧版 App 提示更新，安装后版本为 1.10.19。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> APK 已升级到 versionCode 21；回滚网页后旧版 App 仍可访问，如需回滚 App，请重新分发旧 APK 并同步修改 `data/app-version.json`。
