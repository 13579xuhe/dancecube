# 灵韵 · 舞立方工具箱 · 1.11.25 部署包

> 修复版本（PATCH +1）：**单曲排行弹窗移除「切换后自动刷新」提示，难度、专业模式、机台排行固定一行**。
>
> **APK 未重新打包**：线上仍是 1.10.19（versionCode 21 / versionName 1.10.19），
> `minVersion` 保持 `1.10.19`，现有 App 不会被强制更新。

## 一、本次改动

单曲排行弹窗顶部工具区：

```text
[难度 ▾]  [ ] 专业模式  [ ] 机台排行
```

- 删除右侧「切换后自动刷新」提示文字。
- 容器改为 `flex-wrap: nowrap`，三个控件固定同一行。
- 难度选择、专业模式、机台排行的间距和内边距收紧为 `10px / 8px 10px`。
- 复选框字号统一为 11px，避免换行。
- **切换后自动刷新的逻辑保持不变**，只是不再显示提示文字。

## 二、产物

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `lingyuntools-deploy-1.11.25.zip` | 9,011,103 | `8604F63A4FDDCEA063E37E8643EAE71770D2C8F0A0BC4B20D4C5CEFCCBE94301` |
| `lingyuntools-app-1.11.25-linux.zip` | 179,639 | `8AAFF587C57CEE354D5E832220A12CB6C7A6C92758B748E73B6875783E475AB1` |
| `public/download/lingyuntools.apk`（未变） | 24,863 | `508FA99B843F723ACDEDA72DF2E5344B0F4BE0998CF5CFEC9311E217DFCF536E` |

- **deploy 包**：完整部署包，580 个文件，含 `node_modules`；zip 条目路径全部 `/` 分隔。
- **app-linux 包**：28 个文件的累计增量包，适用于 **1.10.19 / 1.11.19 / 1.11.20 / 1.11.21 / 1.11.22 / 1.11.23 / 1.11.24**。

## 三、部署

上传：

```powershell
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-app-1.11.25-linux.zip" root@64.90.31.19:/tmp/
scp "C:\Users\Lenovo\Desktop\dancecube\lingyuntools-deploy-1.11.25.zip" root@64.90.31.19:/tmp/
```

服务器上执行：

```bash
cd /var/www/lingyuntools
unzip -o /tmp/lingyuntools-app-1.11.25-linux.zip -d /var/www/lingyuntools
pm2 restart lingyuntools --update-env
```

一键脚本：

```powershell
cd C:\Users\Lenovo\Desktop\dancecube
.\upload-1.11.25.ps1 -Run
```

```bash
bash /tmp/deploy-1.11.25.sh /tmp/lingyuntools-app-1.11.25-linux.zip
```

## 四、部署后检查

```bash
curl -s https://dancecube.mczdly.cn/api/config            # "version":"1.11.25"
curl -s https://dancecube.mczdly.cn/api/app-version       # 1.11.25 / minVersion 1.10.19
```

浏览器 `Ctrl+F5` 后打开任意谱面排行弹窗：

1. 顶部只显示「难度」「专业模式」「机台排行」，不再显示「切换后自动刷新」。
2. 三个控件在同一行。
3. 切换难度 / 勾选专业模式 / 勾选机台排行仍会自动刷新列表。

## 五、回滚

```bash
tar xzf /root/lingyuntools-backup-<时间>.tgz -C /var/www
pm2 restart lingyuntools --update-env
```
