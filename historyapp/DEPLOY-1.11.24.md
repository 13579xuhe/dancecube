# 灵韵 · 舞立方工具箱 · 1.11.24 部署包

> 修复版本（PATCH +1）：**排行榜分类 / 难度下拉框恢复以前的视觉样式**，新的打开、关闭、定位逻辑保持不变。
>
> **APK 未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、本次改动

1.11.23 把排行榜下拉框换成了自包含 `ly-select` 组件，逻辑正常，但视觉和以前的 `.dropdown` 有差异。
本次只调整组件 CSS：

- 按钮恢复为以前的高度、字体、字重、内边距、边框、圆角、背景。
- 排行榜内恢复 34px 高度 / 10.5px 字号；单曲排行 34px / 11px；排行弹窗 32px / 11px。
- 打开态恢复浅绿色边框和 3px 外发光。
- 菜单恢复以前的圆角、边框、阴影、滚动条、弹出动画和 62vh 最大高度。
- 选项恢复以前的字号、字重、hover 和选中态；选中项右侧恢复绿色小圆点。
- **没有改动**打开/关闭、点击外部关闭、Esc、自动向上/向右定位等逻辑。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.24.zip` | 9,011,102 | `CE169CDED28FD42DF8329914818ED7E428066CF5073D502EC87C9295E86F4B4F` |
| `lingyuntools-app-1.11.24-linux.zip` | 179,638 | `CCE7CA417D1C6E3957498A4A48A936EB758BAA65C6AEDDCB05C8783C91908AB5` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包，580 个文件，含 `node_modules`；zip 条目路径全部 `/` 分隔。
- **app-linux 包**：28 个文件的累计增量包，适用于 **1.10.19 / 1.11.19 / 1.11.20 / 1.11.21 / 1.11.22 / 1.11.23**，包含 `deploy-1.11.24.sh` 和 `upload-1.11.24.ps1`。

## 三、部署

上传：

```powershell
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-app-1.11.24-linux.zip" root@64.90.31.19:/tmp/
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-deploy-1.11.24.zip" root@64.90.31.19:/tmp/
```

服务器上执行：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.24-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

一键脚本（可选）：

```powershell
cd C:\Users\Lenovo\Desktop\dancecube
.\upload-1.11.24.ps1 -Run          # 上传 + 增量包部署
.\upload-1.11.24.ps1 -Run -Full   # 上传 + 完整包部署
```

```bash
bash /tmp/deploy-1.11.24.sh /tmp/lingyuntools-app-1.11.24-linux.zip
```

> 本次改了 `server/lib/upstream.js` 的版本号，必须重启 pm2 才会返回 1.11.24。

## 四、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config            # "version":"1.11.24"
curl -s https://dancecube.mczdly.cn/api/app-version       # 1.11.24 / minVersion 1.10.19
curl -s https://dancecube.mczdly.cn/ | grep '?v='         # 两处都是 1.11.24
curl -s https://dancecube.mczdly.cn/js/ui.js | grep -c ly-select
```

浏览器 `Ctrl+F5` 后检查：

1. 排行榜 → 全国歌曲榜 → 分类：按钮样式恢复以前的深色下拉，菜单正常弹出。
2. 单曲排行 → 难度：菜单跟随按钮，靠近底部向上弹出。
3. 单曲排行弹窗 → 难度：高度 32px，选中项右侧有绿色圆点。

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
