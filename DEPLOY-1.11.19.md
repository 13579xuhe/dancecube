> ⚠️ 本版本压缩包因 zip 内路径分隔符问题已删除，请直接使用 **1.11.22** 部署包（包含本版全部改动）。

# 灵韵 · 舞立方工具箱 · 1.11.19 部署包

> 本次是功能版本（MINOR +1）：谱师工具新增「标题图制作」、排行榜筛选与弹窗重排、全站加载性能优化。
>
> **APK 本次未重新打包**：仍是 1.10.19（versionCode 21 / versionName 1.10.19）。
> `data/app-version.json` 的 `minVersion` 保持 `1.10.19`，**现有 App 不会被强制更新**。
> 等新 APK 出包后再把 `versionName` 改成 `1.11.19`、`minVersion` 提到 `1.11.19`（见文末待办）。

## 一、本次更新

### 1. 谱师工具 · 标题图制作（新功能）
- 入口：`#/toolkit?tool=title-image`，纯浏览器本地合成，不上传文件。
- 官方 384×128 规格，导出 1× / 2× / 4×（最高 1536×512）。
- 画布直接拖拽文字与贴纸、中线吸附、参考线、方向键微调。
- 三套模板（官方默认 / 大字冲击 / 左对齐）。
- 文字：字号、字重 400–900、颜色、左中右对齐、显隐、超长自动缩小。
- 全局：字体选择（系统字体栈 + 自定义字体名）、描边粗细/透明度、投影距离/模糊/方向/浓度。
- 背景：透明 / 纯色 / 渐变（角度可调）/ 图片铺满。
- 贴纸：多图层、大小/旋转/不透明度、上移/下移/复制/删除。
- 撤销重做（20 步）、`Ctrl+S` 导出、复制到剪贴板、草稿自动存本机、移动端单栏。
- 主预览滚出视口后，顶部弹出吸顶迷你预览（点缩略图回到编辑区）。

### 2. 排行榜交互重做
- 全国歌曲榜：`搜索 + 分类 + 查询` 合并为一行。
- 「专业模式」「机台排行」从筛选行移入**单曲排行弹窗**，与难度选择同排，切换即刷新。
- 难度/分类改为自定义深色下拉（不再弹出系统白色列表框），带选中态、视口翻转、键盘与 Esc 支持。

### 3. 加载性能
- 页面模块改为按需 `import()`，首屏 JS 从 24 个文件 / 410 KB 降到 5 个 / ~50 KB。
- `china-area.js`（170 KB 阻塞脚本）从 `index.html` 移除，进入机台页后按需加载。
- 首屏先渲染骨架屏再隐藏启动遮罩（实测可交互时间 1322 ms → 537 ms @ Fast 3G）。
- 接口短缓存：前端按接口 TTL（15 s–5 min）缓存并合并并发请求；服务端对**登录接口的 GET 也按用户缓存 15 s**，写操作后自动清空。
- 官方曲库页的封面、6 个分类榜、收藏改为并行请求。
- 导航悬停/空闲时预取常用页面模块。

### 4. 一并打包的既有修复
工作区里 1.10.19 之后的所有改动都包含在内（谱面预览页音画对齐、谱面解析、商店与谱师页等，详见 `git diff`）。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.19.zip` | 9,009,091 | `D2BBE2F0C0CA383D99A30AC01C380143BA46D63AB8E688F9CD441F026F7AFC0B` |
| `lingyuntools-app-1.11.19-linux.zip` | 154,996 | `6E790A56D21035441FF7401C1927120790BCDA3F9B1F1726076D601CC701BCA0` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包，含 `node_modules`（580 个条目），可直接解压运行。
- **app-linux 包**：`1.10.19 → 1.11.19` 的增量包，25 个文件，不含 `node_modules`（依赖无变化）。
  服务端必须已经是 **1.10.19** 才能用这个包。

## 三、主要变更文件（增量包内容，25 个）

| 文件 | 说明 |
| --- | --- |
| `public/js/pages/titlemaker.js` | **新增** 标题图制作（约 1200 行） |
| `public/js/pages/toolkit.js` | 工具栏新增入口、路由分支、说明文案 |
| `public/js/ui.js` | 新增 `createDropdown` 深色下拉组件 |
| `public/js/pages/rankings.js` | 全国榜一行布局、分类下拉、单曲榜难度下拉 |
| `public/js/pages/charts.js` | 单曲排行弹窗：难度 + 专业模式 + 机台排行同排；官方页并行请求 |
| `public/js/app.js` | 路由按需加载、首屏预取、启动遮罩提前消失 |
| `public/js/api.js` | 读接口缓存与并发合并、登录态变更失效 |
| `public/js/levels.js`、`pages/maker.js`、`pages/shop.js`、`pages/machines.js`、`pages/charts.js` | 1.10.19 之后的既有修复 |
| `public/js/pages/machines.js` | china-area.js 按需加载 |
| `public/index.html` | 移除 china-area 阻塞脚本、`modulepreload`、缓存戳升级到 `1.11.19` |
| `public/css/main.css` | 下拉组件样式、排行榜行布局、吸顶预览样式 |
| `public/dancecube/{preview.js,preview.css,preview.html,formats.js}` | 既有预览页修复 |
| `server/index.js` | 登录接口 GET 短缓存、静态缓存策略 |
| `server/lib/api-cache.js`、`server/lib/http-compress.js` | **新增** 服务端缓存与压缩模块 |
| `server/lib/upstream.js` | 版本号升级到 `1.11.19` |
| `package.json` | 版本号升级到 `1.11.19` |
| `data/app-version.json` | `version` → `1.11.19`，`minVersion` 保持 `1.10.19`，`notes` 更新 |
| `README.md`、`LICENSE` | 功能说明更新、补齐 MIT 许可证 |

## 四、上传

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.11.19.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.11.19-linux.zip" root@64.90.31.19:/tmp/
```

## 五、服务器部署

先备份：

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
```

完整覆盖（首次部署或不确定线上版本时用）：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-deploy-1.11.19.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

确认线上是 1.10.19 时用增量包（只有 151 KB）：

```bash
curl -s https://dancecube.mczdly.cn/api/config   # 应返回 "version":"1.10.19"
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.19-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> **必须重启 pm2**：本次改了 `server/index.js`、`server/lib/upstream.js`，并新增 `server/lib/api-cache.js`、`server/lib/http-compress.js`；只覆盖静态文件不重启，接口缓存与版本号都不会生效。

## 六、部署后检查

```bash
pm2 list
cat /var/www/lingyuntools/data/app-version.json
curl -s https://dancecube.mczdly.cn/api/config
curl -s https://dancecube.mczdly.cn/api/app-version
curl -s https://dancecube.mczdly.cn/api/tools/limits
curl -s https://dancecube.mczdly.cn/js/pages/titlemaker.js | head -c 120
curl -s -o /dev/null -w '%{http_code}\n' https://dancecube.mczdly.cn/js/pages/titlemaker.js
```

预期：

- `/api/config` → `"version":"1.11.19"`。
- `/api/app-version` → `"version":"1.11.19"`、`"minVersion":"1.10.19"`。
- `/api/tools/limits` 正常返回。
- `titlemaker.js` 返回 200，内容以注释开头。
- 首页 `?v=` 均为 `1.11.19`：`curl -s https://dancecube.mczdly.cn/ | grep '?v='`。

## 七、功能验证

1. **标题图制作**：`#/toolkit?tool=title-image` 能打开，改文字实时预览，导出 2× PNG 为 768×256，4× 为 1536×512；滚动时出现吸顶预览条。
2. **排行榜**：全国榜第一行是「搜索 + 分类 + 查询」；点分类弹出深色菜单（不是白色列表框）；点任意歌曲打开弹窗，弹窗内难度 / 专业模式 / 机台排行在同一行，切换后自动刷新。
3. **加载速度**：首次打开只下载 5–6 个 JS；浏览器 Network 面板里 `app.js`、页面模块带 `?v=1.11.19`，重复访问命中 `immutable` 缓存。
4. **接口缓存**：同一接口 15 秒内重复请求，服务端响应头 `X-Cache: HIT`；点赞/购买等写操作后再次请求为 `MISS`。
5. **机台页**：省市选择器在进入页面后约 0.5 秒内可用（china-area.js 异步加载）。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```

> 回滚只影响网页；APK 未变（仍是 1.10.19 / versionCode 21），无需重新分发。

## 九、待办：出 1.11.19 APK

网页版本已到 1.11.19，App 仍是 1.10.19。要正式发版时：

1. `app/android/AndroidManifest.xml`：`versionCode` 21 → 22，`versionName` → `1.11.19`。
2. `app/android/src/cn/mczdly/lingyun/MainActivity.java`：`APP_URL` 里 `v=1.10.19` → `v=1.11.19`。
3. 用原 `app/lingyun.keystore` 重新签名，产物覆盖 `public/download/lingyuntools.apk`。
4. `data/app-version.json`：`minVersion` 提到 `1.11.19`（旧版 App 才会被强制更新）；`app/README.md` 里的版本号一并更新。
5. 再打一次 `lingyuntools-deploy-1.11.19.zip`（只需重新生成，内容多一个 APK）。
