> ⚠️ 本版本压缩包已删除（zip 路径分隔符问题），请使用 **1.11.23** 部署包，改动已全部包含。

# 灵韵 · 舞立方工具箱 · 1.11.22 部署包

> 本次是 1.11.21 的修复版本（PATCH +1）：**接入官方专业模式排行接口**，单曲排行弹窗里的「专业模式」现在真正生效。
>
> **APK 仍未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、本次改动

之前单曲弹窗勾选专业模式是把 `isStrict` 塞给普通排行接口，官方并不认。正确的接口是独立的：

```
GET /Dance/api/User/GetStrictRankByMusicID?musicId=23791&lvNew=13&machineRank=false
```

（与 `GetRankByMusicID` 参数完全一致，返回的就是专业模式成绩）

改动：

1. `server/spec.json` 新增接口 `api-strict-rank` → `/api/User/GetStrictRankByMusicID`
   （`musicId` 必填，`lvNew`、`machineRank` 可选，auth=true）。
2. `server/index.js` 给该接口加 30 秒服务端缓存。
3. **单曲排行弹窗**：勾选专业模式后改走 `api-strict-rank`，不再伪造 `isStrict`；
   空数据文案也区分了「还没有专业模式成绩」。顶部一行仍是 `[难度 ▾] [☐ 专业模式] [☐ 机台排行]`。
4. **单曲排行页**（排行榜 → 单曲排行）：同样加了「专业模式 / 机台排行」两个开关，同一行。
5. 全国歌曲榜继续用 `isStrict`（官方该接口自带参数）。

实测（假上游抓包）：

```
[mock] #1 GET /Dance/api/User/GetStrictRankByMusicID?musicId=23791&lvNew=13&machineRank=false   ← 勾选专业模式
[mock] #2 GET /Dance/api/User/GetRankByMusicID?musicId=23791&lvNew=13&machineRank=false          ← 未勾选
```

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.22.zip` | 9,014,123 | `053A448AB62382F507EAE741A3722E6ACC373FE0A34932778430433AE145ADC0` |
| `lingyuntools-app-1.11.22-linux.zip` | 178,212 | `EFD9B804F1139B939AE886A43549D6FC4D7D0D64BC0B3645C7106FD13BCAD954` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包（580 个文件，含 `node_modules`）。所有条目路径使用 `/` 分隔，Linux `unzip` 可直接还原目录。
- **app-linux 包**：28 个文件的增量包，适用于 **1.10.19 / 1.11.19 / 1.11.20 / 1.11.21**（含 `deploy-1.11.22.sh`、`upload-1.11.22.ps1` 两个脚本）。

## 三、变更文件

| 文件 | 说明 |
| --- | --- |
| `server/spec.json` | 新增 `api-strict-rank` 接口（count 70 → 72） |
| `server/index.js` | 新接口缓存 TTL 30 秒 |
| `public/js/pages/charts.js` | 弹窗专业模式改走专用接口 |
| `public/js/pages/rankings.js` | 单曲排行页新增专业模式开关 |
| `public/css/main.css` | 两个开关同一行 |
| `public/index.html` | 缓存戳 `1.11.22` |
| `server/lib/upstream.js` | 版本号 `1.11.22` |
| `package.json` | 版本号 `1.11.22` |
| `data/app-version.json` | `version` → `1.11.22`，`minVersion` 保持 `1.10.19` |

## 四、一键部署（推荐）

同目录下提供了两个脚本：

| 文件 | 在哪执行 | 作用 |
| --- | --- | --- |
| `upload-1.11.22.ps1` | 本机 Windows | 把两个包 + 部署脚本 scp 到服务器 `/tmp`，可选 `-Run` 直接远程部署 |
| `deploy-1.11.22.sh` | 服务器 | 备份 → 解压覆盖 → 重启 pm2 → 校验版本与专业模式接口，失败自动回滚 |

本机执行：

```powershell
cd F:\舞立方谱师工具
.\upload-1.11.22.ps1                  # 只上传
.\upload-1.11.22.ps1 -Run             # 上传后用增量包部署
.\upload-1.11.22.ps1 -Run -Full       # 上传后用完整包部署
```

服务器手动执行：

```bash
bash /tmp/deploy-1.11.22.sh /tmp/lingyuntools-app-1.11.22-linux.zip
# 或完整包
bash /tmp/deploy-1.11.22.sh /tmp/lingyuntools-deploy-1.11.22.zip
```

脚本会输出每一步结果，最后打印回滚命令。

## 五、手动部署（等价命令）

```powershell
scp "F:\舞立方谱师工具\lingyuntools-deploy-1.11.22.zip" root@64.90.31.19:/tmp/
scp "F:\舞立方谱师工具\lingyuntools-app-1.11.22-linux.zip" root@64.90.31.19:/tmp/
```

```bash
tar czf /root/lingyuntools-backup-$(date +%F-%H%M).tgz -C /var/www lingyuntools
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.22-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

> **必须重启 pm2**：`server/spec.json` 改了接口注册表，不重启会出现「未知接口」错误。

## 六、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config            # "version":"1.11.22"
curl -s https://dancecube.mczdly.cn/api/app-version       # 1.11.22 / minVersion 1.10.19
curl -s https://dancecube.mczdly.cn/ | grep '?v='         # 两处都是 1.11.22
# 接口是否注册成功（应返回空数据或真实数据，而不是 UNKNOWN_ENDPOINT）
curl -s -X POST https://dancecube.mczdly.cn/api/proxy \
  -H 'Content-Type: application/json' -H 'Origin: https://dancecube.mczdly.cn' \
  -d '{"id":"api-strict-rank","query":{"musicId":23791,"lvNew":13,"machineRank":false}}' | head -c 200
```

## 七、功能验证

1. 排行榜 → 点任意歌曲 → 弹窗勾选「专业模式」：Network 里请求变成 `/api/proxy` 且服务端转发到
   `GetStrictRankByMusicID`，列表与普通榜不同。
2. 弹窗底部出现「专业模式 · 展示前 N 名 · 共 N 条」。
3. 排行榜 → 单曲排行页：ID 输入框下方一行两个开关（专业模式 / 机台排行），切换后自动刷新。
4. 全国歌曲榜顶部专业模式开关仍可用。

## 八、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
