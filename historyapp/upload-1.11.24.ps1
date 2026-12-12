<#
  灵韵 · 舞立方工具箱 1.11.24 —— 上传 / 一键部署
  ------------------------------------------------------------
  用法（在本机 PowerShell 里执行）：

    .\upload-1.11.24.ps1                  # 只上传两个包 + 部署脚本到服务器 /tmp
    .\upload-1.11.24.ps1 -Run             # 上传后立即用【增量包】部署
    .\upload-1.11.24.ps1 -Run -Full       # 上传后立即用【完整包】部署
    .\upload-1.11.24.ps1 -Server root@1.2.3.4 -Version 1.11.24

  依赖：Windows 自带 OpenSSH（scp / ssh），需要能免密或交互式输入密码登录。
#>
param(
  [string]$Server = 'root@64.90.31.19',
  [string]$Version = '1.11.24',
  [string]$BaseDir = $PSScriptRoot,
  [switch]$Run,
  [switch]$Full
)

$ErrorActionPreference = 'Stop'

$deployZip = "lingyuntools-deploy-$Version.zip"
$appZip = "lingyuntools-app-$Version-linux.zip"
$script = "deploy-$Version.sh"
$files = @($deployZip, $appZip, $script)

foreach ($f in $files) {
  $p = Join-Path $BaseDir $f
  if (-not (Test-Path -LiteralPath $p)) { throw "缺少文件：$p" }
}

Write-Host "目标服务器：$Server" -ForegroundColor Cyan
foreach ($f in $files) {
  $p = Join-Path $BaseDir $f
  $item = Get-Item -LiteralPath $p
  $hash = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash
  Write-Host ("上传 {0}  {1:N0} B  {2}" -f $f, $item.Length, $hash) -ForegroundColor DarkGray
  scp $p "${Server}:/tmp/"
  if ($LASTEXITCODE -ne 0) { throw "scp 失败：$f" }
}

if ($Run) {
  $pkg = if ($Full) { $deployZip } else { $appZip }
  Write-Host "远程执行部署：$pkg" -ForegroundColor Cyan
  ssh $Server "bash /tmp/$script /tmp/$pkg"
  if ($LASTEXITCODE -ne 0) { throw '远程部署失败，请到服务器查看输出' }
  Write-Host '部署完成' -ForegroundColor Green
} else {
  Write-Host ''
  Write-Host '上传完成。在服务器上执行：' -ForegroundColor Cyan
  Write-Host "  bash /tmp/$script /tmp/$pkg" -ForegroundColor Yellow
  Write-Host ''
  Write-Host '或以 -Run 参数自动部署：' -ForegroundColor DarkGray
  Write-Host "  .\upload-$Version.ps1 -Run" -ForegroundColor DarkGray
}
