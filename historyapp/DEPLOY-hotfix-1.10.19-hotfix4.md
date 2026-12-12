# 灵韵 · 舞立方工具箱 · 1.10.19 增量更新 4

> 这是 1.10.19 的累计增量包：包含 **缓存/压缩**、**预览 COMBO**、**谱师名字跳转**、**重复轨道兼容**、**0～23 级难度**。
>
> **不修改版本号、不更新 APK、不改 `data/app-version.json`。**
> 覆盖后需要重启 pm2（包含服务端缓存逻辑）。

## 一、本次新增

### 1. 谱面文件轨道重复也能加载

TXT 解析原来遇到同一行重复轨道会直接报错：

```text
TXT 第 X 行轨道重复
```

现在改为自动去重，不再中断加载：

```text
11-1.00   → 只生成 1 个 1 轨音符
123-2.00  → 1、2、3 轨各 1 个
111-1.00  → 只生成 1 个 1 轨音符
```

- 同一行重复轨道只保留一个。
- 跨行但同轨同时刻的重复音符，预览构建阶段仍会继续去重。
- 去重后不会重复渲染，也不会重复播放打击音。

### 2. 谱面难度支持 0～23 级

- 难度 `0` 不再被当成无效值过滤。
- 谱面卡片、详情、预览难度标签都会显示 `Lv.0`。
- 预览难度优先使用 `MusicLevNew` 匹配 `LevelList`，避免 `MusicLev` 与 `MusicLevNew` 混用导致难度显示成编码或空白。
- 谱师工作台的难度列表也保留 0 级。
- 没有限制 23 级上限，接口返回 0～23 都能正常显示。

## 二、包含文件

```text
server/index.js
server/lib/api-cache.js
server/lib/http-compress.js
public/dancecube/preview.html
public/dancecube/preview.css
public/dancecube/preview.js
public/dancecube/formats.js
public/js/levels.js
public/js/pages/maker.js
public/js/pages/charts.js
public/css/main.css
```

没有新增依赖，不需要 `npm install`。

## 三、部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-hotfix4-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-hotfix4-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 四、验证

用包含重复轨道的 TXT：

```text
11-1.00
22-1.00
123-2.00
4-3.00-4.00
```

预期：

1. 预览可以正常加载，不再提示“轨道重复”。
2. 第 1 行只出现一个 1 轨音符。
3. 难度显示为 `经典 Lv.0`（如果 `LevelList` 中该档位 `MusicLevel=0`）。
4. 播放时 COMBO 只按去重后的音符数量增长。

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
