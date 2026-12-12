# 灵韵 · 舞立方工具箱 · 1.11.23 部署包

> 修复版本（PATCH +1）：**排行榜下拉框（分类 / 难度）显示错乱、点了没反应**。
>
> **APK 未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、本次修复

排行榜的「分类」「难度」下拉只有文字、没有样式，点击没有反应。原因是旧组件依赖
`main.css` 末尾样式，并且菜单挂到 `body` 上用 fixed 坐标定位；样式缺失或定位失败时
就会退化成裸文字或跑到屏幕底部。

修复后：

- 下拉组件自包含，样式由 JS 注入 `ly-select*`，不再依赖 `main.css`。
- 菜单是组件内部的绝对定位子元素，跟随按钮、随页面滚动，靠近底部自动向上弹出。
- 事件改为按钮 click + 文档外部点击 + Esc 关闭。
- 全国歌曲榜分类、单曲排行难度、单曲排行弹窗难度三处统一生效。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.23.zip` | 9,014,732 | `D3F9AB1DCCCD4930B62928B8E17EF571B91D508EE7FD59AE43D5D62AE72C2CD2` |
| `lingyuntools-app-1.11.23-linux.zip` | 179,368 | `3687A3CB3CBC47A82DD2C7F6E8D3BC3633E2F124C6DCD3262CEE5E80622BA454` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包，715 个 zip 条目 / 580 个文件，包含 `node_modules`；条目路径全部使用 `/` 分隔。
- **app-linux 包**：28 个文件的累计增量包，适用于 **1.10.19 / 1.11.19 / 1.11.20 / 1.11.21 / 1.11.22**，包含 `deploy-1.11.23.sh` 和 `upload-1.11.23.ps1`。

## 三、部署

上传：

```powershell
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-app-1.11.23-linux.zip" root@64.90.31.19:/tmp/
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-deploy-1.11.23.zip" root@64.90.31.19:/tmp/
```

服务器上执行：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.23-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

一键脚本（可选）：

```powershell
cd C:\Users\Lenovo\Desktop\dancecube
.\upload-1.11.23.ps1 -Run          # 上传 + 增量包部署
.\upload-1.11.23.ps1 -Run -Full   # 上传 + 完整包部署
```

```bash
bash /tmp/deploy-1.11.23.sh /tmp/lingyuntools-app-1.11.23-linux.zip
```

> `server/spec.json` 和 `server/index.js` 有更新，必须重启 pm2。

## 四、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config            # "version":"1.11.23"
curl -s https://dancecube.mczdly.cn/api/app-version       # 1.11.23 / minVersion 1.10.19
curl -s https://dancecube.mczdly.cn/ | grep '?v='         # 两处都是 1.11.23
curl -s https://dancecube.mczdly.cn/js/ui.js | grep -c ly-select
```

浏览器 `Ctrl+F5` 后检查：

1. 排行榜 → 全国歌曲榜 → 分类下拉：深色菜单，选项可点。
2. 单曲排行 → 难度下拉：菜单跟随按钮，靠近底部向上弹出。
3. 单曲排行弹窗 → 难度下拉：同样正常。

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
