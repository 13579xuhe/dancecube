> ⚠️ 本版本压缩包因 zip 内路径分隔符问题已删除，请直接使用 **1.11.22** 部署包（包含本版全部改动）。

# 灵韵 · 舞立方工具箱 · 1.11.20 部署包

> 本次是 1.11.19 的修复版本（PATCH +1），修正「开启专业模式仍显示普通成绩」的问题。
>
> **APK 仍未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、问题与修复

**现象**：在单曲排行弹窗里勾选「专业模式」后，榜单仍然是普通成绩。

**原因**：官方「指定歌曲排行榜」接口 `GET /api/User/GetRankByMusicID` 只接受
`musicId`、`lvNew`、`machineRank` 三个参数，**没有 `isStrict`**（见 [接口文档](http://dancebot.apifox.cn/api-193945291#1)）。
之前把「专业模式」放在这个弹窗里，参数虽然发出去了，但官方直接忽略，所以榜单不会变。

只有「全国歌曲排行榜」`GET /api/User/GetMusicRankingNew` 才有 `isStrict`（专业模式）参数。

**修复**：
1. 「专业模式」改回**全国歌曲榜**顶部筛选行，与「搜索框 / 分类 / 查询」同一行；
   勾选后请求带 `isStrict=true`，列表底部显示「专业模式 · 共 N 首歌曲」，加载文案也变为「正在加载专业模式榜单」。
2. **单曲排行弹窗**只保留「难度」和「机台排行」（这两个参数官方支持），
   右侧提示「专业排行在全国歌曲榜中筛选」，不再放一个无效开关。

**边界**：官方没有提供「单曲 × 专业成绩」的排行榜接口，所以单曲维度做不到专业/普通切换；
如果需要，只能等官方接口，或由你自己维护数据。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.20.zip` | 9,009,335 | `5F20F3D0D8D45EFE226C916A2DBF0D00A7547DA821354BC2B4C97460653B656E` |
| `lingyuntools-app-1.11.20-linux.zip` | 155,240 | `EDF6759870F68435FC6F89102A716932163A81A94A3B9BD85DAF13E4B984BD6C` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包（580 个条目，含 `node_modules`）。
- **app-linux 包**：25 个文件的增量包，适用于 **1.10.19 / 1.11.19**（1.11.19 已被本版本取代）。

## 三、变更文件

| 文件 | 说明 |
| --- | --- |
| `public/js/pages/rankings.js` | 全国榜恢复专业模式（同一行）、`isStrict` 查询、专业模式标识 |
| `public/js/pages/charts.js` | 单曲排行弹窗移除无效的专业模式开关 |
| `public/css/main.css` | 专业模式开关样式（窄屏换行） |
| `public/index.html` | 缓存戳升级到 `1.11.20` |
| `server/lib/upstream.js` | 服务端版本号 `1.11.20` |
| `package.json` | 版本号 `1.11.20` |
| `data/app-version.json` | `version` → `1.11.20`，`minVersion` 保持 `1.10.19`，`notes` 更新 |

## 四、上传与部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.11.20.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.11.20-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools

cd /var/www/lingyuntools
# 已装 1.10.19 或 1.11.19 都可以直接用增量包
unzip -o /tmp/lingyuntools-app-1.11.20-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> 必须重启 pm2：`server/lib/upstream.js` 的版本号变了，`/api/config` 要返回 1.11.20。
> 本次没有新增服务端文件，增量包覆盖 + 重启即可。

## 五、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config          # "version":"1.11.20"
curl -s https://dancecube.mczdly.cn/api/app-version     # version 1.11.20 / minVersion 1.10.19
curl -s https://dancecube.mczdly.cn/ | grep '?v='       # 两处都是 1.11.20
curl -s https://dancecube.mczdly.cn/js/pages/rankings.js | grep -c nationStrict   # 1
```

## 六、功能验证

1. 排行榜 → 全国歌曲榜：顶部一行是「搜索 + 分类 + 查询 + 专业模式」。
2. 勾选「专业模式」：加载文案变成「正在加载专业模式榜单」，列表底部出现「专业模式 · 共 N 首歌曲」。
3. 打开浏览器 Network 面板看 `/api/proxy` 请求体：`{"id":"api-200751003","query":{"isStrict":true,...}}`；
   取消勾选后请求里不再有 `isStrict`。
4. 点任意歌曲打开单曲排行：顶部只有「难度 + 机台排行」，切换难度/机台排行能正常刷新。
5. 冷启动的浏览器（或强刷）加载的是 `?v=1.11.20` 的 CSS/JS。

## 七、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> APK 未变，回滚网页即可。

## 八、待办（未变）

出 1.11.x APK 时仍需：`AndroidManifest.xml` 的 `versionCode` 21 → 22、`versionName` → 当前网页版本；
`MainActivity.java` 的 `APP_URL` 里 `v=` 同步；用原 keystore 重新签名覆盖 `public/download/lingyuntools.apk`；
最后把 `data/app-version.json` 的 `minVersion` 提到新版本号。
