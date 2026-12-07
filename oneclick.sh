#!/bin/bash
# ============================================================
# Cronhub (Node 版) ct8/serv00 一键部署脚本
# 直接从 GitHub 分支拉取预构建文件部署，无需本地打包上传。
# 用法（在 ct8/serv00 SSH 终端）:
#   bash oneclick.sh            # 无参数 = 旧行为：站点不存在则安装，已存在则升级
#   bash oneclick.sh install    # 全新安装；站点已存在时拒绝，提示改用 upgrade
#   bash oneclick.sh upgrade    # 升级已有安装；站点不存在时拒绝，提示改用 install
# 可选环境变量:
#   DOMAIN=xxx.ct8.pl            站点域名（默认 $USER.ct8.pl）
#   REPO=https://github.com/yfzoyz/Cronhub.git   源码仓库
#   BRANCH=serv00-ct8            分支
#   BACKUP_REPO=git@github.com:OWNER/REPO.git   启用每日备份到该私库
# 幂等：可重复运行（更新部署）；已有 config.json / crontab 触发行不会被覆盖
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
DOMAIN="${DOMAIN:-$USER.ct8.pl}"
REPO="${REPO:-https://github.com/yfzoyz/Cronhub.git}"
BRANCH="${BRANCH:-serv00-ct8}"
BACKUP_REPO="${BACKUP_REPO:-}"
# 原始参数（下面的模式解析会 shift，二次重执行时用这份原样传递）
ARGS=("$@")
# 安装/升级模式（无参数 = auto，旧行为：有则升级、无则安装）
MODE="${1:-auto}"
case "$MODE" in
  install|upgrade) shift ;;
  auto) ;;
  *) echo "用法: bash oneclick.sh [install|upgrade]"; exit 1 ;;
esac
SRC=~/cronhub-src
APPDIR=~/domains/$DOMAIN/public_nodejs

echo "== Cronhub ct8 一键部署: $DOMAIN (branch $BRANCH, mode $MODE) =="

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

# --- 2. 建/改 nodejs 站点 ---
# 模式守卫（精确匹配域名，避免子串误判）：install 要求站点不存在，
# upgrade 要求站点已存在；auto 不限制
_site_exists() {
  devil www list 2>/dev/null | awk -v d="$DOMAIN" '{ for (i = 1; i <= NF; i++) if ($i == d) { found = 1 } } END { exit !found }'
}
if [ "$MODE" = "install" ] && _site_exists; then
  echo "错误: 站点 $DOMAIN 已存在，install 模式拒绝覆盖；请用 bash oneclick.sh upgrade"
  exit 1
fi
if [ "$MODE" = "upgrade" ] && ! _site_exists; then
  echo "错误: 站点 $DOMAIN 不存在，upgrade 模式无可升级；请用 bash oneclick.sh install"
  exit 1
fi
if devil www list | grep -q "$DOMAIN"; then
  if devil www list | grep "$DOMAIN" | grep -qi "nodejs"; then
    echo "站点已是 nodejs 类型"
  else
    echo "站点类型转换 -> nodejs"
    devil www del "$DOMAIN"
    devil www add "$DOMAIN" nodejs "$NODE" production
  fi
else
  devil www add "$DOMAIN" nodejs "$NODE" production
fi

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
if [ ! -f config.json ]; then
  ADMIN_PW=$(openssl rand -base64 24 | tr -d '/+=' | head -c 20)
  ENC_KEY=$(openssl rand -hex 32)
  printf '{\n  "ADMIN_PASSWORD": "%s",\n  "TOKEN_ENC_KEY": "%s",\n  "SCHEDULER_MODE": "interval"\n}\n' "$ADMIN_PW" "$ENC_KEY" > config.json
  echo "$ADMIN_PW" > ~/cronhub_admin_password.txt
  chmod 600 ~/cronhub_admin_password.txt
  echo "已生成 config.json，管理员密码在 ~/cronhub_admin_password.txt"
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

# --- 5. 可选：每日备份到 GitHub 私库 ---
if [ -n "$BACKUP_REPO" ]; then
  mkdir -p ~/.ssh && chmod 700 ~/.ssh
  if [ ! -f ~/.ssh/cronhub_backup ]; then
    ssh-keygen -t ed25519 -N "" -C "cronhub-backup@ct8" -f ~/.ssh/cronhub_backup >/dev/null
  fi
  # ssh 会优先用同名 .pub 文件，必须与私钥一致
  ssh-keygen -y -f ~/.ssh/cronhub_backup > ~/.ssh/cronhub_backup.pub
  cat > ~/backup.sh <<EOS
#!/bin/bash
set -e
APPDIR=~/domains/$DOMAIN/public_nodejs
BK=~/cronhub-backup-repo
export GIT_SSH_COMMAND="ssh -i ~/.ssh/cronhub_backup -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
[ -d "\$BK/.git" ] || git clone $BACKUP_REPO "\$BK"
cd "\$BK"
git pull --ff-only
$NODE -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close()" "\$APPDIR/cronhub.db" || true
cp "\$APPDIR/cronhub.db" ./cronhub.db
cp "\$APPDIR/config.json" ./config.json
git add -A
git -c user.name="ct8-backup" -c user.email="backup@ct8.local" commit -m "backup \$(date -u +%FT%TZ)" || exit 0
git push
EOS
  chmod +x ~/backup.sh
  # 备份改外部触发（主机 crontab 可能被管理员清理）：生成 BACKUP_TOKEN 写入
  # config.json，外部定时任务访问 /api/backup 触发
  BACKUP_TOKEN=$($NODE -e "
const fs=require('fs');const p='$APPDIR/config.json';
const c=JSON.parse(fs.readFileSync(p,'utf8'));
if(!c.BACKUP_TOKEN){c.BACKUP_TOKEN=require('crypto').randomBytes(24).toString('hex');fs.writeFileSync(p,JSON.stringify(c,null,2)+'\n');}
console.log(c.BACKUP_TOKEN);")
  chmod 600 "$APPDIR/config.json"
  if crontab -l 2>/dev/null | grep -q "backup.sh"; then
    crontab -l 2>/dev/null | grep -v "backup.sh" | crontab -
    echo "已移除旧的每日备份 crontab（改外部触发）"
  fi
  echo ">>> 把下面公钥加到备份仓库 Settings -> Deploy keys（勾选 Allow write access）:"
  cat ~/.ssh/cronhub_backup.pub
  echo ">>> 备份触发令牌 BACKUP_TOKEN=$BACKUP_TOKEN"
  echo ">>> 在备份仓库加 Actions secret BACKUP_TOKEN（同上值）并建定时 workflow 每日 curl -X POST -H \"Authorization: Bearer \$BACKUP_TOKEN\" https://$DOMAIN/api/backup"
  echo ">>> 加好后手动验证: curl -X POST -H \"Authorization: Bearer $BACKUP_TOKEN\" https://$DOMAIN/api/backup"
fi

echo "== 完成 =="
echo "访问: https://$DOMAIN"
echo "管理员密码: ~/cronhub_admin_password.txt（登录后请改）"
crontab -l | sed 's/Bearer [^"]*/Bearer ***/'
