# 灵韵 · 舞立方工具箱 · 1.9.18 部署包

> 本次更新谱面库列表、官谱收藏、谱面预览音量与帧率控制。
>
> **同时更新 APK：versionCode 19 / versionName 1.9.18。**
> `data/app-version.json` 的 `minVersion` 为 `1.9.18`，旧版 App 启动时会被强制更新。

## 一、本次更新

1. 谱面库「自制谱」「官方谱面」改为自制谱商店同款单行列表。
2. 自制谱移除收藏按钮；操作变为预览 / 购买 / 排行。
3. 官谱移除预览按钮；收藏支持「已收藏 / 取消收藏」状态同步。
4. 谱面预览：
   - 打击音量合并为单滑杆，同时控制 Key 音与打击音。
   - 音乐音量降到 0.5，打击音基础增益提高，音乐播放时打击声更清晰。
   - 进入网站时探测设备帧率，预览按目标帧率限帧渲染。
   - 预览右上角显示实时 FPS；右上角与底部目标帧率徽标同时显示。
   - 实际帧率持续低于目标时自动降档，减少卡顿和掉帧。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.9.18.zip` | 6,137,877 | `a736fafaa879e11eb08dd30e4b5dda379dbeb1e8a831350cd0a936f888d3924a` |
| `lingyuntools-app-1.9.18-linux.zip` | 92,377 | `8956fd87c282e7a3efbfc06323c8c7e53ff57e8981d0d8979d615f5833e7fc00` |
| `public/download/lingyuntools.apk` | 24,863 | `f967c089fe1720f42f9c50c342bcbbf483d957ce16d9157dc8ca5eb1452dc34b` |

- **deploy 包**：完整部署包，适合新服务器或整站覆盖。
- **app-linux 包**：增量更新包，包含本次变更的网页、服务端版本文件、APK 与更新配置。

## 三、主要变更文件

| 文件 | 说明 |
| --- | --- |
| `public/js/pages/charts.js` | 商店式列表、官谱收藏状态、移除官谱预览 |
| `public/js/pages/shop.js` | 复用谱面行渲染，自制谱移除收藏 |
| `public/css/main.css` | 谱面行、FPS 徽标等样式 |
| `public/dancecube/fps.js` | 设备帧率探测（新增） |
| `public/dancecube/preview.js` | 帧率限制、实时 FPS、音量与打击音调整 |
| `public/dancecube/preview.html` | 实时 FPS 覆盖层与音量控件 |
| `public/dancecube/preview.css` | 实时 FPS 与预览控件样式 |
| `public/js/app.js` | 进入网站后触发帧率探测 |
| `public/index.html` | 加载 fps.js，缓存戳升级到 `1.9.18` |
| `server/lib/upstream.js` | 服务端版本号升级到 `1.9.18` |
| `package.json` | 版本号升级到 `1.9.18` |
| `data/app-version.json` | `version` / `minVersion` 更新为 `1.9.18` |
| `public/download/lingyuntools.apk` | 1.9.18 重签名 APK（versionCode 19） |

## 四、上传

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.9.18.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.9.18-linux.zip" root@64.90.31.19:/tmp/
```

## 五、服务器部署

完整覆盖（推荐）：

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools

cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-deploy-1.9.18.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

只做增量覆盖：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.9.18-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> 本次包含服务端版本号、APK 与静态资源变更，**必须重启 pm2**。

## 六、部署后检查

```bash
pm2 list
cat /var/www/lingyuntools/data/app-version.json
curl -s https://dancecube.mczdly.cn/api/config
curl -s https://dancecube.mczdly.cn/api/app-version
curl -s https://dancecube.mczdly.cn/ | grep '1.9.18'
curl -s https://dancecube.mczdly.cn/dancecube/fps.js | head
```

预期：

- `/api/config` 返回 `"version":"1.9.18"`。
- `/api/app-version` 返回 `"version":"1.9.18"`、`"minVersion":"1.9.18"`。
- 页面静态资源版本为 `?v=1.9.18`。
- `fps.js` 正常返回。

## 七、功能验证

1. 谱面库自制谱 / 官谱均为商店式列表；自制谱无收藏，官谱无预览。
2. 官谱收藏点击后显示「已收藏」，再次点击可取消。
3. 谱面预览只有一个「打击音量」滑杆，音乐播放时打击声清晰。
4. 预览右上角播放时显示「实时 xx FPS」，底部目标帧率正常。
5. 旧版 App 启动后提示更新，安装后版本为 1.9.18。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> APK 已升级到 versionCode 19；回滚网页后旧版 App 仍可访问，如需回滚 App，请重新分发旧 APK 并同步修改 `data/app-version.json`。
