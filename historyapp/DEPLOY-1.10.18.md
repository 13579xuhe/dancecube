# 灵韵 · 舞立方工具箱 · 1.10.18 部署包

> 本次新增谱师工具 5 个服务端工具，并附带运行时依赖。
>
> **同时更新 APK：versionCode 20 / versionName 1.10.18。**
> `data/app-version.json` 的 `minVersion` 为 `1.10.18`，旧版 App 启动时会被强制更新。

## 一、本次更新

谱师工具新增 5 个工具，前端只负责上传与展示，转换逻辑全部在服务端：

1. 图片剪裁：700×808 JPG。
2. MC / MCZ 转 TXT：TXT、SV、上传信息、musicInfo、音频/封面 ZIP。
3. 音频格式转换：MP3 / WAV / OGG / FLAC。
4. ZIP 合并：多 ZIP 合并并保留目录。
5. NCM 转换：解密输出原始 MP3 / FLAC。

同时加入上传保护：

- 图片 12 MB、2000 万像素。
- 音频 30 MB、10 分钟。
- ZIP 20 个文件、单文件 20 MB、总计 60 MB、解压后 300 MB、最多 5000 条目。
- NCM 30 MB；MC/MCZ 20 MB、最多 20 万音符。
- 每 IP 每分钟 8 次；每 IP 同时 1 个；全局同时 2 个。
- 图片/音频/ZIP/NCM/MC 分别有 45～150 秒超时。

处理完成后自动删除上传文件：

- 每次请求使用 `data/toolbox-tmp/req-*` 临时目录。
- 成功、失败、超限都会在 `finally` 中递归删除。
- 服务启动清理崩溃残留，运行中每 30 分钟清理超过 1 小时的目录。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.10.18.zip` | 8,982,332 | `19b9eff26764c5e70100542e08cc0ed65540bc6526723628b1b1a51ddb033379` |
| `lingyuntools-app-1.10.18-linux.zip` | 2,913,666 | `30e09eb54dda7d5124174b0ca504800350b6a668f89481a0c292c164a524ccd6` |
| `public/download/lingyuntools.apk` | 24,863 | `0c9b03e3022a3343326556fe4a3e5b63e3ebabddf2b82cc1603afd68cbebf724` |

> 1.10.18 开始服务端使用图像 / 音频 / ZIP 处理依赖，**部署包内已包含 `node_modules`**，服务器不需要再执行 `npm install`。

## 三、主要变更文件

| 文件 | 说明 |
| --- | --- |
| `server/lib/toolbox.js` | 5 个工具的服务端处理、上传限制、频率限制、临时文件清理（新增） |
| `server/index.js` | 接入 `/api/tools/*` 路由 |
| `public/js/pages/toolkit.js` | 工具卡片、上传页面、结果下载 |
| `public/css/main.css` | 工具页面样式 |
| `package.json` / `package-lock.json` | 新增运行时依赖 |
| `node_modules/` | 图像、音频、ZIP、multipart 运行时依赖（纯 JS/WASM） |
| `public/index.html` | 缓存戳升级到 `1.10.18` |
| `server/lib/upstream.js` | 服务端版本号升级到 `1.10.18` |
| `data/app-version.json` | `version` / `minVersion` 更新为 `1.10.18` |
| `public/download/lingyuntools.apk` | 1.10.18 重签名 APK（versionCode 20） |

## 四、上传

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.10.18.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.18-linux.zip" root@64.90.31.19:/tmp/
```

## 五、服务器部署

完整覆盖（推荐）：

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools

cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-deploy-1.10.18.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

只做增量覆盖：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.18-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> 增量包包含 `node_modules`，解压后确认 `server/lib/toolbox.js` 与 `node_modules/busboy` 存在。
>
> 本次包含服务端模块、APK 和静态资源变更，**必须重启 pm2**。

## 六、部署后检查

```bash
pm2 list
cat /var/www/lingyuntools/data/app-version.json
curl -s https://dancecube.mczdly.cn/api/config
curl -s https://dancecube.mczdly.cn/api/app-version
curl -s https://dancecube.mczdly.cn/api/tools/limits
curl -s https://dancecube.mczdly.cn/ | grep '1.10.18'
```

预期：

- `/api/config` 返回 `"version":"1.10.18"`。
- `/api/app-version` 返回 `"version":"1.10.18"`、`"minVersion":"1.10.18"`。
- `/api/tools/limits` 返回 `"ok":true`。
- 页面静态资源版本为 `?v=1.10.18`。

## 七、功能验证

1. 进入「谱师工具」，应看到 5 个工具卡片。
2. 图片剪裁：上传 JPG/PNG，输出 700×808 JPG。
3. 音频转换：上传 WAV/MP3，转换为 MP3/WAV/OGG/FLAC。
4. ZIP 合并：选择多个 ZIP，输出合并包。
5. NCM：上传 NCM，输出 MP3/FLAC。
6. MC / MCZ：输出 TXT/SV/上传信息/musicInfo 的 ZIP。
7. 检查 `data/toolbox-tmp`，处理完成后应为空。
8. 旧版 App 启动后提示更新，安装后版本为 1.10.18。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> APK 已升级到 versionCode 20；回滚网页后旧版 App 仍可访问，如需回滚 App，请重新分发旧 APK 并同步修改 `data/app-version.json`。
