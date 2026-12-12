#!/usr/bin/env bash
# ============================================================
# 灵韵 · 舞立方工具箱 1.11.22 一键部署（在服务器上执行）
#
#   完整包：  bash deploy-1.11.22.sh /tmp/lingyuntools-deploy-1.11.22.zip
#   增量包：  bash deploy-1.11.22.sh /tmp/lingyuntools-app-1.11.22-linux.zip
#
#   可选环境变量：
#     APP_DIR=/var/www/lingyuntools   应用目录
#     PM2_NAME=lingyuntools           pm2 进程名
#     PUBLIC_URL=https://dancecube.mczdly.cn
#     EXPECT_VERSION=1.11.22
# ============================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/lingyuntools}"
PM2_NAME="${PM2_NAME:-lingyuntools}"
PKG="${1:-/tmp/lingyuntools-app-1.11.22-linux.zip}"
EXPECT_VERSION="${EXPECT_VERSION:-1.11.22}"
PUBLIC_URL="${PUBLIC_URL:-https://dancecube.mczdly.cn}"

info() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\n\033[1;33m!! %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31mxx %s\033[0m\n' "$*"; exit 1; }

[ -f "$PKG" ] || die "找不到部署包：$PKG"
[ -d "$APP_DIR" ] || die "找不到应用目录：$APP_DIR（可用 APP_DIR=... 指定）"
command -v unzip >/dev/null 2>&1 || die "服务器缺少 unzip"
command -v pm2 >/dev/null 2>&1 || die "服务器缺少 pm2，请先装好 pm2 或改 PM2_NAME"

info "部署包：$PKG（$(du -h "$PKG" | cut -f1)）"
info "应用目录：$APP_DIR    pm2：$PM2_NAME    期望版本：$EXPECT_VERSION"

info "当前线上版本"
curl -s --max-time 8 "$PUBLIC_URL/api/config" || true
echo

BACKUP="/root/$(basename "$APP_DIR")-backup-$(date +%F-%H%M%S).tgz"
info "备份到 $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$APP_DIR")" "$(basename "$APP_DIR")"

info "解压覆盖"
if ! unzip -o "$PKG" -d "$APP_DIR" >/dev/null; then
  warn "解压失败，正在回滚"
  tar xzf "$BACKUP" -C "$(dirname "$APP_DIR")"
  die "部署中止（已恢复备份）"
fi

info "重启 pm2"
pm2 restart "$PM2_NAME" --update-env >/dev/null
sleep 2

info "校验版本"
CONFIG="$(curl -s --max-time 10 "$PUBLIC_URL/api/config" || true)"
echo "$CONFIG"
if ! printf '%s' "$CONFIG" | grep -q "\"version\":\"$EXPECT_VERSION\""; then
  warn "接口版本不是 $EXPECT_VERSION，最近的日志："
  pm2 logs "$PM2_NAME" --lines 30 --nostream || true
  die "部署校验失败。回滚：tar xzf $BACKUP -C $(dirname "$APP_DIR") && pm2 restart $PM2_NAME --update-env"
fi

info "校验静态资源与接口"
for p in /api/app-version /api/tools/limits /js/pages/rankings.js /js/pages/charts.js; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$PUBLIC_URL$p" || echo 000)"
  printf '  %-28s %s\n' "$p" "$code"
done

info "校验专业模式排行接口（api-strict-rank）"
STRICT_RESULT="$(curl -s --max-time 15 -X POST "$PUBLIC_URL/api/proxy" \
  -H 'Content-Type: application/json' \
  -H "Origin: $PUBLIC_URL" \
  -d '{"id":"api-strict-rank","query":{"musicId":23791,"lvNew":13,"machineRank":false}}' || true)"
echo "${STRICT_RESULT:0:200}"
case "$STRICT_RESULT" in
  *UNKNOWN_ENDPOINT*) warn "接口未注册：spec.json 没覆盖成功，或 pm2 没重启";;
  *) printf '\n  专业模式接口 OK\n';;
esac

info "部署完成"
echo "  回滚： tar xzf $BACKUP -C $(dirname "$APP_DIR") && pm2 restart $PM2_NAME --update-env"
