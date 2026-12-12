> ⚠️ 本版本压缩包因 zip 内路径分隔符问题已删除，请直接使用 **1.11.22** 部署包（包含本版全部改动）。

# 灵韵 · 舞立方工具箱 · 1.11.21 部署包

> 本次是 1.11.20 的修复版本（PATCH +1）：**专业模式开关放回单曲排行弹窗**，并与难度、机台排行同一行。
>
> **APK 仍未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、本次改动

1. **单曲排行弹窗**：顶部一行 `[难度 ▾] [☐ 专业模式] [☐ 机台排行]`，勾选专业模式后请求
   `GetRankByMusicID?...&isStrict=true`（截图里官方用的是 `GetMusicRankingNew?...&isStrict=true`，
   参数名一致，已按同样格式带上）。
2. **避免「开关没反应」**：弹窗会同时静默拉一份普通榜做对比，
   如果两份数据完全一致（说明官方单曲接口忽略了 `isStrict`），列表上方会显示提示：
   > 官方单曲排行接口未返回独立的专业成绩（isStrict 未生效），下面仍是该难度的全部成绩。专业排行筛选目前只能在全国歌曲榜使用。

   如果官方确实支持该参数，两份数据不同，就不提示、直接展示专业榜。
3. **全国歌曲榜**顶部继续保留专业模式开关（`isStrict` 在该接口是官方参数，一定生效）。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.21.zip` | 9,009,830 | `5FCBF1E95BF75D8A9392854F2C21F43909DF6101DE38D2A59ADFAAF45CC9B2E7` |
| `lingyuntools-app-1.11.21-linux.zip` | 155,735 | `B941336F1983DBDD3EEB603F71508415F43B99246C73F1F6025A65D39FE51BFB` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包（580 个条目，含 `node_modules`）。
- **app-linux 包**：25 个文件的增量包，适用于 **1.10.19 / 1.11.19 / 1.11.20**。

## 三、变更文件

| 文件 | 说明 |
| --- | --- |
| `public/js/pages/charts.js` | 弹窗加回专业模式、`isStrict` 参数、专业榜对比与提示 |
| `public/css/main.css` | 弹窗提示条样式 |
| `public/index.html` | 缓存戳 `1.11.21` |
| `server/lib/upstream.js` | 服务端版本号 `1.11.21` |
| `package.json` | 版本号 `1.11.21` |
| `data/app-version.json` | `version` → `1.11.21`，`minVersion` 保持 `1.10.19`，`notes` 更新 |

## 四、上传与部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.11.21.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.11.21-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.21-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 五、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config            # "version":"1.11.21"
curl -s https://dancecube.mczdly.cn/api/app-version       # 1.11.21 / minVersion 1.10.19
curl -s https://dancecube.mczdly.cn/ | grep '?v='         # 两处都是 1.11.21
curl -s https://dancecube.mczdly.cn/js/pages/charts.js | grep -c rankStrict   # ≥1
```

## 六、功能验证

1. 排行榜 → 任意歌曲卡片 → 弹窗顶部一行：难度 / 专业模式 / 机台排行。
2. 勾选专业模式：Network 面板里 `/api/proxy` 请求体 `{"id":"api-200751285","query":{...,"isStrict":true}}`。
3. 若列表与普通榜相同，表格上方出现黄色提示条；若不同，说明官方接口生效，无提示。
4. 全国歌曲榜顶部专业模式开关仍然有效（`GetMusicRankingNew?...&isStrict=true`）。

## 七、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
