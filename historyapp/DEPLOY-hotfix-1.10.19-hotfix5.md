# 灵韵 · 舞立方工具箱 · 1.10.19 增量更新 5

> 这是 1.10.19 的累计增量包：包含 **缓存/压缩**、**预览 COMBO**、**谱师作品查询**、**重复轨道兼容**、**0～23 级难度**。
>
> **不修改版本号、不更新 APK、不改 `data/app-version.json`。**
> 覆盖后需要重启 pm2（包含服务端缓存逻辑）。

## 一、本次新增：按谱师 ID 查全部作品

### 入口

1. 谱面库「自制谱」工具栏新增「谱师ID」按钮。
2. 自制谱商店工具栏新增「谱师ID」按钮。
3. 点击任意自制谱的谱师名字。
4. 谱面详情弹窗里的谱师名字。

### 行为

输入或点击得到 `OwnerID` 后，打开「谱师作品」弹窗：

- 自动分页查询该谱师当前所有在售自制谱。
- 按 `OwnerID` 精确过滤，避免谱师 ID 与谱面 ID 重号时混入其他作品。
- 按 `MusicID / GoodsID` 去重。
- 列表沿用自制谱卡片，可以直接预览、购买、排行、进入详情。
- 底部提供「玩家档案」按钮，跳转 `#/player?userId=<OwnerID>`。
- 没有在售作品时显示空状态，不会报错。

> 下架作品不在公开商店接口里，因此只显示当前在售的自制谱。

### 接口

使用：

```text
GET /api/Goods/GetGoodsMusic
keyword = <谱师 UID>
```

按 `RecordCount` 和每页数量循环拉取，最多 30 页；查询结果会进入公共接口缓存。

## 二、包含上一个 hotfix 的内容

- 公共 API 响应缓存、并发合并、Brotli / gzip、静态资源长缓存。
- 预览左下角实时 COMBO。
- 音画延迟对齐、耳机切换重排。
- 谱面文件重复轨道自动去重。
- 难度 0～23 级。
- 缓存/压缩/COMBO/谱师跳转等之前所有修复。

## 三、包含文件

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
public/js/pages/shop.js
public/css/main.css
```

没有新增依赖，不需要 `npm install`。

## 四、部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-hotfix5-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-hotfix5-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 五、验证

1. 进入 `#/charts?tab=custom`。
2. 点击「谱师ID」，输入 `6348587`，应显示该谱师的 4 张在售谱面。
3. 点击列表里的谱师名字，应直接打开「谱师作品」弹窗。
4. 点「玩家档案」应跳转到对应 UID 的玩家页。
5. 进入 `#/shop?tab=music`，点击「谱师ID」或谱师名字，行为一致。

## 六、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
