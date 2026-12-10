@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 灵韵 · 舞立方工具箱
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [错误] 没有找到 Node.js，请先安装 Node.js 18 或更高版本。
  echo 下载地址：https://nodejs.org/
  echo.
  pause
  exit /b 1
)
echo.
echo  正在启动灵韵 · 舞立方工具箱...
echo  启动后浏览器会自动打开 http://127.0.0.1:3210
echo  关闭本窗口即可停止服务。
echo.
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:3210"
node server\index.js
pause
