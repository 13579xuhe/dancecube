# 灵韵工具箱 Android App

APK 下载地址：

```text
https://dancecube.mczdly.cn/download/lingyuntools.apk
```

## 当前版本

- 应用名：灵韵
- 包名：`cn.mczdly.lingyun`
- versionName：`1.7.18`
- versionCode：`17`
- 最低 Android：7.0（API 24）
- 目标 Android：15（API 35）

App 本质是加载线上站点的 Android WebView 容器：

```text
https://dancecube.mczdly.cn/?app=1&v=1.7.18
```

因此修改网页后不需要重新发 APK，只有修改壳层、权限或强制更新逻辑时才需要重新打包。

> 版本规则：**网页版本号每次变化，App 版本号也必须同步 +1**。
> 每次发布都要同时更新 APK 的 `versionCode` / `versionName`、`APP_URL` 中的 `v`、以及服务端 `data/app-version.json` 的 `version` / `minVersion` / `notes`。
> `minVersion` 等于新版本号时，旧版 App 会被强制更新。

## 已申请权限

- 网络
- 摄像头
- 精确定位
- 粗略定位

Android 首次启动会弹出摄像头和定位授权。

## 强制更新

网页端 `/api/app-version` 返回：

```json
{
  "version": "1.7.18",
  "minVersion": "1.7.18",
  "downloadUrl": "/download/lingyuntools.apk",
  "notes": "1.7.18：谱面预览使用 DanceCube Studio 的 DCPreview / DCCore 引擎；贴图保持 look.html 原版；谱面文件取 FileType=1，变速文件取 FileType=5，并按 MusicLev 等级匹配对应谱面；支持 32,10 / 33,1 / 32,-1 等变倍与反向流速，变速与光标速度独立；起止拍相同的假长条只显示一个长条头；Note 固定 1.20x；难度选项为按钮上方小弹层；打击音效增强；Key 音量 0~200，默认 100；速度 1~10 含 6.4 / 7.5 / 8.5 / 9.5；播放从 0:00 立即开始。"
}
```

App 启动 URL 带 `app=1&v=当前版本`，如果 `v` 小于 `minVersion`，网页会显示不可关闭的更新弹窗。

## 发布新版本

> 网页版本号每次变化，App 版本号也必须同步变化；并在 `notes` 里写清楚本次修改了什么。

1. 修改 `app/android/AndroidManifest.xml`：
   - `android:versionCode` 加 1
   - `android:versionName` 改成新版本号
2. 修改 `app/android/src/cn/mczdly/lingyun/MainActivity.java`：
   - `APP_URL` 中的 `v=1.7.18` 改成新版本号
3. 重新编译、签名，输出到：
   ```text
   public/download/lingyuntools.apk
   ```
4. 修改服务器：
   ```text
   /var/www/lingyuntools/data/app-version.json
   ```
   把 `version` 和 `minVersion` 改成新版本号，并在 `notes` 写明更新内容。
5. 上传新 APK 和 `app-version.json`。

旧版本 App 下次启动会被强制拦截，必须下载安装新 APK。

## 签名文件

```text
app/lingyun.keystore
```

**必须永久保存这个文件。**

以后发布新 APK 必须使用同一个 keystore，否则 Android 会拒绝覆盖安装，只能卸载旧版后重装。

签名信息：

```text
alias: lingyun
storepass: lingyun123
keypass: lingyun123
```

建议后续换成你自己的强密码，并单独备份 keystore。

## 本地重新打包

本机 Android SDK 路径：

```text
C:\Users\Lenovo\AppData\Local\Android\Sdk
```

JDK 17 路径：

```text
F:\舞立方谱师工具\tmp\jdk17\jdk-17.0.21.1+2
```

构建产物在：

```text
app/build/
```












































