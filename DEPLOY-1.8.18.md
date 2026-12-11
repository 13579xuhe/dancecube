# 灵韵 · 舞立方工具箱 · 1.8.18 部署包

> 本次新增侧边栏「谱师工具」入口与工具栏占位页。
>
> **本次同时更新 APK：versionCode 18 / versionName 1.8.18。**
> `data/app-version.json` 的 `minVersion` 已设为 `1.8.18`，旧版 App 启动时会被强制更新。

## 一、本次更新

1. 侧边栏「创作」分组新增 **谱师工具**（`#/toolkit`）。
2. 谱师工具页新增工具栏区域；当前没有可用工具时显示 **「待开发」** 占位状态。
3. 新增工具注册表 `public/js/pages/toolkit.js`，后续工具追加到 `TOOLS` 即可自动渲染为工具卡片。
4. 版本号升级到 `1.8.18`，并同步更新网页缓存戳、App 版本与强制更新配置。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.8.18.zip` | 6,134,922 | `071bcd5c176caaa0650a8dc79e0d2f5419b4c45dc6575752704d0e8821b1f190` |
| `lingyuntools-app-1.8.18-linux.zip` | 63,238 | `997ff56be1d3aabcb6fdeefe3e001b28508d2c3a406f2ec7f1111c76ec5754de` |
| `public/download/lingyuntools.apk` | 24,863 | `9f4f94773f357f42c3dc953e407df235d69d651f5f7029d2016025231d7c0573` |

- **deploy 包**：完整部署包，适合新服务器或整站覆盖。
- **app-linux 包**：增量更新包，只包含本次变更的网页、服务端版本文件、APK 与更新配置。

## 三、主要变更文件

| 文件 | 说明 |
| --- | --- |
| `public/js/pages/toolkit.js` | 谱师工具页与工具注册表（新增） |
| `public/js/app.js` | 注册 `toolkit` 路由，侧边栏「创作」分组加入口 |
| `public/css/main.css` | 工具栏、待开发占位与工具卡片样式 |
| `public/index.html` | 静态资源缓存戳升级到 `1.8.18` |
| `server/lib/upstream.js` | 服务端版本号升级到 `1.8.18` |
| `package.json` | 版本号升级到 `1.8.18` |
| `data/app-version.json` | `version` / `minVersion` 更新为 `1.8.18`，写入本次更新说明 |
| `public/download/lingyuntools.apk` | 重签名的 1.8.18 APK（versionCode 18） |
| `app/android/AndroidManifest.xml` | `versionCode 18` / `versionName 1.8.18` |
| `app/android/src/.../MainActivity.java` | `APP_URL` 版本参数改为 `v=1.8.18` |
| `README.md` / `app/README.md` | 功能说明与版本信息同步 |

## 四、上传

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.8.18.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.8.18-linux.zip" root@64.90.31.19:/tmp/
```

## 五、服务器部署

完整覆盖（推荐本次使用）：

```bash
# 先备份，包含 data 下的会话与运行数据
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools

cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-deploy-1.8.18.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

如果只想增量覆盖：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.8.18-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> 本次包含服务端版本号变更与新的 APK，**必须重启 pm2**，否则 `/api/config` 仍会显示旧版本。

## 六、部署后检查

```bash
pm2 list
cat /var/www/lingyuntools/data/app-version.json
curl -s https://dancecube.mczdly.cn/api/config
curl -s https://dancecube.mczdly.cn/api/app-version
curl -s https://dancecube.mczdly.cn/ | grep '1.8.18'
curl -s https://dancecube.mczdly.cn/js/pages/toolkit.js | head
```

预期：

- `/api/config` 返回 `"version":"1.8.18"`。
- `/api/app-version` 返回 `"version":"1.8.18"`、`"minVersion":"1.8.18"`。
- 页面源码中的静态资源版本为 `?v=1.8.18`。
- `toolkit.js` 可以正常返回。

## 七、功能验证

1. 打开网页，左侧「创作」分组应出现 **谱师工具**；手机端在抽屉菜单中查看。
2. 点击后进入 `#/toolkit`，页面显示「工具栏 · 0 个工具」，下方为 **待开发** 占位卡片。
3. 页面底部「谱师中心」「谱面库」按钮可正常跳转。
4. App 端强制更新：旧版 1.7.18 App 启动后应弹出更新提示，下载并安装新 APK。
5. 安装后确认 App 版本为 `1.8.18`，进入谱师工具页面正常。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> APK 已升级到 versionCode 18，回滚网页后旧版 App 仍可继续访问；如需回滚 App，请重新分发旧 APK 并同步修改 `data/app-version.json`。
