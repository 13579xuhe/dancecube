@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 灵韵舞立方工具箱 - 局域网访问
set PORT=3210
set HOST=0.0.0.0

echo.
echo  ============================================
echo   灵韵舞立方工具箱 - 同一 WiFi 手机访问
echo  ============================================
echo.
echo  电脑本机访问：
echo    http://127.0.0.1:%PORT%
echo.
echo  手机访问地址：
echo    请查看下面的 IPv4 地址，在手机浏览器打开：
echo    http://电脑IPv4地址:%PORT%
echo.

for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  for /f "tokens=* delims= " %%b in ("%%a") do echo    http://%%b:%PORT%
)

echo.
echo  如果手机无法打开：
echo    1. 确认手机和电脑连接同一个 WiFi。
echo    2. Windows 防火墙弹窗时选择“允许访问”。
echo    3. 或在管理员 PowerShell 中运行：
echo       netsh advfirewall firewall add rule name="LingYun Tools 3210" dir=in action=allow protocol=TCP localport=%PORT%
echo.
echo  关闭此窗口即可停止服务。
echo.

start "" "http://127.0.0.1:%PORT%"
node server/index.js
pause
