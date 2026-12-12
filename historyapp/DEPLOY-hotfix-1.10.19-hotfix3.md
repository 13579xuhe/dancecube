# 灵韵 · 舞立方工具箱 · 1.10.19 增量更新 3

> 这是 1.10.19 的累计增量包：包含 **缓存/压缩**、**预览实时 COMBO**、**自制谱谱师名字跳转**。
>
> **不修改版本号、不更新 APK、不改 `data/app-version.json`。**
> 覆盖后需要重启 pm2（包含服务端缓存逻辑）。

## 一、本次新增

### 点击谱师名字自动查 ID

自制谱的谱师名字现在是可点击链接：

- 谱面库「自制谱」列表
- 自制谱商店
- 谱面详情弹窗里的谱师名字

点击后会直接进入：

```text
#/player?userId=<OwnerID>
```

也就是按该谱师的 UID 自动打开玩家档案，等同于在顶部搜索框输入纯数字玩家 ID 后搜索。

细节：

- 只对自制谱生效，官谱作者保持普通文本。
- 取不到 `OwnerID` 时不生成链接。
- 点击名字不会同时打开谱面详情，事件已阻止冒泡。
- 详情弹窗中点击会先关闭弹窗再跳转。

### 包含上一个 hotfix 的内容

- 公共 API 响应缓存（默认 20 秒，谱面列表/排行 30 秒，详情 60 秒，官谱 5 分钟）。
- 并发请求合并、写操作清空缓存、按用户隔离。
- Brotli / gzip 压缩。
- 静态资源长缓存。
- 预览左下角实时 COMBO。
- 重复轨道去重、音画延迟对齐。

## 二、包含文件

```text
server/index.js
server/lib/api-cache.js
server/lib/http-compress.js
public/dancecube/preview.html
public/dancecube/preview.css
public/dancecube/preview.js
public/js/pages/charts.js
public/css/main.css
```

没有新增依赖，不需要 `npm install`。

## 三、部署

```powershell
scp "F:\舞立方谱师工具\lingyuntools-app-1.10.19-hotfix3-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.10.19-hotfix3-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

## 四、验证

1. 进入 `#/charts?tab=custom`。
2. 点击任意谱师名字，应跳到 `#/player?userId=...` 并打开对应玩家档案。
3. 点击谱面卡片其他位置仍打开谱面详情。
4. 详情弹窗里点击谱师名字，弹窗关闭并跳转玩家档案。
5. 官谱列表的歌手/作者不应出现链接样式。

缓存验证：

```bash
curl -sI -H 'Accept-Encoding: br' https://dancecube.mczdly.cn/js/app.js?v=1.10.19
```

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
