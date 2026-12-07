#!/bin/bash
# ============================================================
# Cronhub (Node 版) ct8/serv00 一键安装脚本
# 直接从 GitHub 分支拉取预构建文件部署，无需本地打包上传。
# 只做全新安装，不做升级、不做备份配置：
#   - 升级走站内「检查更新」一键升级（内置升级步骤，不调本脚本）
#   - 备份与恢复走站内「备份与恢复」面板
#   - 卸载用 uninstall.sh
# 用法（在 ct8/serv00 SSH 终端）:
#   bash oneclick.sh            # 全新安装；站点已存在时拒绝
# 可选环境变量:
#   DOMAIN=xxx.ct8.pl            站点域名（默认 $USER.ct8.pl）
#   REPO=https://github.com/yfzoyz/Cronhub.git   源码仓库
#   BRANCH=serv00-ct8            分支
# 安装后：首次访问 https://<域名>/setup 设置管理员密码，或从备份恢复。
# 脚本不生成管理员密码、不写 ~/cronhub_admin_password.txt。
# ============================================================
set -u
# 自更新防护：本脚本在 ~/cronhub-src 内运行时，下面的 git reset 会改写正在
# 执行的文件，bash 按字节偏移续读会错跳段落；先复制到 /tmp 再执行。
# 只在最初一次调用时触发（ONECLICK_REEXEC 为空）；=1/=2 时不再重复拷。
if [ -z "${ONECLICK_REEXEC:-}" ]; then
  case "$0" in
    */cronhub-src/*)
      cp "$0" /tmp/oneclick-run.sh && ONECLICK_REEXEC=1 exec bash /tmp/oneclick-run.sh "$@" ;;
  esac
fi
DOMAIN="${DOMAIN:-${USER:-$(id -un 2>/dev/null || echo user)}.ct8.pl}"
REPO="${REPO:-https://github.com/yfzoyz/Cronhub.git}"
BRANCH="${BRANCH:-serv00-ct8}"
# 原始参数（下面的用法检查之后不再用；二次重执行时用这份原样传递）
ARGS=("$@")
# 只留全新安装：无参数即安装；任何参数都报用法退出（没有 upgrade/auto）
if [ "$#" -gt 0 ]; then
  echo "用法: bash oneclick.sh"
  echo "  只做全新安装（站点已存在时拒绝）。升级走站内「检查更新」，卸载用 uninstall.sh。"
  exit 1
fi
SRC=~/cronhub-src
APPDIR=~/domains/$DOMAIN/public_nodejs

echo "== Cronhub ct8 一键安装: $DOMAIN (branch $BRANCH) =="

# --- 0. 拉取分支文件 ---
if [ -d "$SRC/.git" ]; then
  git -C "$SRC" fetch --depth 1 origin "$BRANCH" && git -C "$SRC" reset --hard "origin/$BRANCH"
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$SRC"
fi
[ -f "$SRC/dist-node/app.js" ] || { echo "分支里没有 dist-node/app.js，请先在本地跑 npm run build:node 并提交"; exit 1; }
# 第二重重执行：git pull 可能更新了本脚本；若 $SRC 里是新版，用新版重执行一次，
# 确保部署步骤永远是拉取后的最新版（否则 version.json 这类新步骤会被旧脚本漏掉，
# 线上 2026-12-07 的升级就因此漏拷了 version.json）。
# 重执行最多两次，不会循环；pull 失败时 $SRC 内容不变，比较相同，不重执行。
if [ "${ONECLICK_REEXEC:-}" = "1" ] && [ -f "$SRC/oneclick.sh" ] && ! cmp -s "$SRC/oneclick.sh" "$0"; then
  cp "$SRC/oneclick.sh" /tmp/oneclick-run.sh && ONECLICK_REEXEC=2 exec bash /tmp/oneclick-run.sh "${ARGS[@]}"
fi

# --- 1. 选带 node:sqlite 的 node ---
NODE=""
for v in 26 24 22 20 18; do
  B=/usr/local/bin/node$v
  [ -x "$B" ] || continue
  if $B -e "require('node:sqlite')" 2>/dev/null; then NODE=$B; break; fi
done
if [ -z "$NODE" ]; then
  mkdir -p ~/bin
  printf '#!/bin/sh\nexec /usr/local/bin/node22 --experimental-sqlite "$@"\n' > ~/bin/node-sqlite
  chmod +x ~/bin/node-sqlite
  NODE=$HOME/bin/node-sqlite
fi
echo "NODE=$NODE ($($NODE --version))"

# --- 2. 建 nodejs 站点（全新安装：站点已存在直接拒绝，不覆盖、不升级） ---
_site_exists() {
  devil www list 2>/dev/null | awk -v d="$DOMAIN" '{ for (i = 1; i <= NF; i++) if ($i == d) { found = 1 } } END { exit !found }'
}
if _site_exists; then
  echo "错误: 站点 $DOMAIN 已存在，全新安装拒绝覆盖。"
  echo "  已有站点要更新：打开站内管理员菜单「检查更新」一键升级。"
  echo "  要重装：先跑 uninstall.sh 卸载（删前会自动打包备份），再跑本脚本安装。"
  exit 1
fi
devil www add "$DOMAIN" nodejs "$NODE" production

# --- 3. 部署文件 + 配置 ---
mkdir -p "$APPDIR/src"
cp "$SRC/dist-node/app.js" "$APPDIR/app.js"
cp "$SRC/dist-node/version.json" "$APPDIR/version.json" 2>/dev/null || echo "警告: 分支里没有 version.json（旧构建），热升级将显示当前版本 dev"
rm -rf "$APPDIR/public"
cp -r "$SRC/dist-node/public" "$APPDIR/public"
cp "$SRC/src/schema.sql" "$APPDIR/src/schema.sql"
# 运行时 package.json 必须与 CJS 打包的 app.js 匹配（仓库 package.json 是
# "type":"module"，直接拷贝会让 app.js 以 ESM 加载而崩溃）
printf '{\n  "name": "cronhub",\n  "private": true,\n  "main": "app.js",\n  "type": "commonjs"\n}\n' > "$APPDIR/package.json"
cd "$APPDIR" || exit 1
# 只写调度模式，不生成管理员密码：首次访问 /setup 设置密码或从备份恢复
if [ ! -f config.json ]; then
  printf '{\n  "SCHEDULER_MODE": "interval"\n}\n' > config.json
  echo "已生成 config.json（SCHEDULER_MODE=interval）；管理员密码请首次访问站点设置"
elif grep -q '"SCHEDULER_MODE": *"cron"' config.json; then
  # FreeBSD sed 的 -i 需带参数，用临时文件重写以兼容 BSD/GNU
  sed 's/"SCHEDULER_MODE": *"cron"/"SCHEDULER_MODE": "interval"/' config.json > config.json.tmp && mv config.json.tmp config.json
  echo "config.json: SCHEDULER_MODE cron -> interval（进程内秒级调度）"
fi
chmod 600 config.json
chmod -R a+rX public
chmod 644 app.js package.json version.json 2>/dev/null || true

devil www restart "$DOMAIN"
sleep 4
echo "== 冒烟 =="
curl -sk -o /dev/null -w "https / -> %{http_code}\n" "https://$DOMAIN/"
curl -sk "https://$DOMAIN/api/auth/me"; echo

# --- 4. 清理旧 crontab（调度在进程内秒级进行；主机 crontab 可能被管理员清理，
# 保活改走外部：用另一台 Cronhub 的心跳监控或外部 uptime 服务每分钟访问
# https://$DOMAIN/api/auth/me（期望 401）即可兼保活 Passenger 进程） ---
if crontab -l 2>/dev/null | grep -q "api/trigger"; then
  crontab -l 2>/dev/null | grep -v "api/trigger" | crontab -
  echo "已移除旧的每分钟 trigger crontab（调度改进程内）"
fi
if crontab -l 2>/dev/null | grep -q "api/auth/me"; then
  crontab -l 2>/dev/null | grep -v "api/auth/me" | crontab -
  echo "已移除旧的保活 ping crontab（改外部保活）"
fi
echo "保活提示: 请用外部监控每分钟访问 https://$DOMAIN/api/auth/me（期望状态码 401）"

echo "== 完成 =="
echo "访问: https://$DOMAIN/setup（首次访问：设置管理员密码，或从备份恢复）"
echo "备份配置：登录后在管理员菜单「备份与恢复」里填备份仓库地址，定时备份每天一次"
