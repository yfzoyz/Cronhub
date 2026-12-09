#!/bin/bash
# ============================================================
# Cronhub (Node 版) ct8/serv00 安装 / 卸载脚本
# 直接从 GitHub 分支拉取预构建文件部署，无需本地打包上传。
# 只做全新安装与卸载，不做升级、不做备份配置：
#   - 升级走站内「检查更新」一键升级（内置升级步骤，不调本脚本）
#   - 备份与恢复走站内「备份与恢复」面板
# 用法（在 ct8/serv00 SSH 终端）:
#   bash install.sh              # 全新安装；站点已存在时拒绝
#   bash install.sh uninstall    # 卸载（删前打包备份，输入域名确认）
# 可选环境变量:
#   DOMAIN=xxx                   站点域名（默认 ct8 为 $USER.ct8.pl，serv00 为 $USER.serv00.net）
#   REPO=https://github.com/yfzoyz/Cronhub.git   源码仓库（仅安装）
#   BRANCH=serv00-ct8            分支（仅安装）
# 卸载选项:
#   --yes / -y          跳过交互确认（脚本/定时任务用）
#   --keep-data         除 tar 备份外，另保留一份站点目录副本
#   --remove-backup     连同删除 ~/backup.sh、备份仓库 clone、deploy key
#                       与管理员密码文件；不加则全部保留
# 安装后：首次访问 https://<域名>/setup 设置管理员密码，或从备份恢复。
# 脚本不生成管理员密码、不写 ~/cronhub_admin_password.txt。
# ============================================================
set -u
if [ -z "${DOMAIN:-}" ]; then
  case "$(hostname 2>/dev/null)" in
    *serv00*) DOMAIN="${USER:-$(id -un 2>/dev/null || echo user)}.serv00.net" ;;
    *) DOMAIN="${USER:-$(id -un 2>/dev/null || echo user)}.ct8.pl" ;;
  esac
fi
# 账号名/域名含大写时 devil 识别不了，统一转小写
DOMAIN=$(printf %s "$DOMAIN" | tr "ABCDEFGHIJKLMNOPQRSTUVWXYZ" "abcdefghijklmnopqrstuvwxyz")
REPO="${REPO:-https://github.com/yfzoyz/Cronhub.git}"
BRANCH="${BRANCH:-serv00-ct8}"

usage() {
  echo "用法: bash install.sh [uninstall [--yes] [--keep-data] [--remove-backup]]"
  echo "  无参数（或 install）  全新安装；站点已存在时拒绝"
  echo "  uninstall            卸载指定站点（删前打包备份）"
  echo "  DOMAIN=xxx           指定域名（默认 ct8: \$USER.ct8.pl，serv00: \$USER.serv00.net）"
}

install_main() {
  # 自更新防护：本脚本在 ~/cronhub-src 内运行时，下面的 git reset 会改写正在
  # 执行的文件，bash 按字节偏移续读会错跳段落；先复制到 /tmp 再执行。
  # 只在最初一次调用时触发（INSTALL_REEXEC 为空）；=1/=2 时不再重复拷。
  if [ -z "${INSTALL_REEXEC:-}" ]; then
    case "$0" in
      */cronhub-src/*)
        cp "$0" /tmp/install-run.sh && INSTALL_REEXEC=1 exec bash /tmp/install-run.sh "$@" ;;
    esac
  fi
  ARGS=("$@")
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
  if [ "${INSTALL_REEXEC:-}" = "1" ] && [ -f "$SRC/install.sh" ] && ! cmp -s "$SRC/install.sh" "$0"; then
    cp "$SRC/install.sh" /tmp/install-run.sh && INSTALL_REEXEC=2 exec bash /tmp/install-run.sh "${ARGS[@]}"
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

  # --- 2. 建 nodejs 站点（全新安装；新账号自带的默认 PHP 站点自动删掉重建，
  # 其他已存在站点拒绝覆盖、不升级；删默认 PHP 站点前先让用户确认） ---
  _site_type() {
    devil www list 2>/dev/null | awk -v d="$DOMAIN" '$1 == d { print $2; exit }'
  }
  SITE_TYPE=$(_site_type)
  NEED_ADD=1
  if [ -n "$SITE_TYPE" ]; then
    if [ "$SITE_TYPE" = "php" ]; then
      echo "检测到默认 PHP 站点 $DOMAIN。继续安装需先删除它，再重建为 nodejs 站点。"
      printf "确认删除默认 PHP 站点 %s？[y/N] " "$DOMAIN"
      read -r answer || answer=""
      case "$answer" in
        y|Y|yes|YES) ;;
        *) echo "已取消（未删除默认 PHP 站点）"; exit 1 ;;
      esac
      devil www del "$DOMAIN" || { echo "错误: 删除默认 PHP 站点失败"; exit 1; }
    elif [ "$SITE_TYPE" = "nodejs" ] && [ ! -f "$APPDIR/cronhub.db" ]; then
      echo "检测到已创建的空 nodejs 站点 $DOMAIN，直接部署到该站点。"
      NEED_ADD=0
    else
      echo "错误: 站点 $DOMAIN 已存在（类型 $SITE_TYPE），全新安装拒绝覆盖。"
      echo "  已有站点要更新：打开站内管理员菜单「检查更新」一键升级。"
      echo "  要重装：先跑 bash install.sh uninstall 卸载（删前会自动打包备份），再跑本脚本安装。"
      exit 1
    fi
  fi
  [ "$NEED_ADD" = "1" ] && devil www add "$DOMAIN" nodejs "$NODE" production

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
}

uninstall_main() {
  YES=0
  KEEP_DATA=0
  REMOVE_BACKUP=0

  uninstall_usage() {
    echo "用法: bash install.sh uninstall [--yes] [--keep-data] [--remove-backup]"
    echo "  DOMAIN=xxx 指定域名（默认 ct8: \$USER.ct8.pl，serv00: \$USER.serv00.net）"
    echo "  --yes           跳过交互确认"
    echo "  --keep-data     另保留一份站点目录副本"
    echo "  --remove-backup 同时删除备份脚本、备份仓库 clone 与 deploy key"
  }

  for arg in "$@"; do
    case "$arg" in
      --yes|-y) YES=1 ;;
      --keep-data) KEEP_DATA=1 ;;
      --remove-backup) REMOVE_BACKUP=1 ;;
      -h|--help) uninstall_usage; exit 0 ;;
      *) echo "未知参数: $arg"; uninstall_usage; exit 1 ;;
    esac
  done

  # --- 0. 域名合法性检查（只允许域名合法字符，防注入/误删） ---
  case "$DOMAIN" in
    ""|*[!A-Za-z0-9.-]*|.*|*.|-*|*-|*..*)
      echo "错误: 域名不合法: $DOMAIN"; exit 1 ;;
  esac
  case "$DOMAIN" in
    *.*) : ;;
    *) echo "错误: 域名不合法（缺少 .）: $DOMAIN"; exit 1 ;;
  esac

  command -v devil >/dev/null 2>&1 || { echo "错误: 找不到 devil 命令（请在 ct8/serv00 SSH 终端运行）"; exit 1; }

  # 精确匹配：域名必须作为 devil www list 某一行的完整字段出现
  site_exists() {
    devil www list 2>/dev/null | awk -v d="$DOMAIN" '{ for (i = 1; i <= NF; i++) if ($i == d) { found = 1 } } END { exit !found }'
  }

  echo "== Cronhub 卸载: $DOMAIN =="

  # --- 1. 核对站点确实存在 ---
  if ! site_exists; then
    echo "错误: devil www list 中没有站点 $DOMAIN，什么也不删。当前站点："
    devil www list 2>/dev/null || true
    exit 1
  fi
  echo "已确认站点 $DOMAIN 存在"

  # --- 2. 交互确认（--yes 跳过） ---
  TS=$(date -u +%Y%m%d-%H%M%S)
  BACKUP="$HOME/$DOMAIN-backup-$TS.tar.gz"
  DATACOPY="$HOME/cronhub-data-$DOMAIN-$TS"
  if [ "$YES" != "1" ]; then
    echo "将执行以下操作："
    echo "  1. 打包 ~/domains/$DOMAIN 为 $BACKUP（含 cronhub.db、config.json）"
    [ "$KEEP_DATA" = "1" ] && echo "  2. 另保留站点目录副本到 $DATACOPY"
    echo "  3. devil www del $DOMAIN（删除该 DevilWEB 站点）"
    if [ "$REMOVE_BACKUP" = "1" ]; then
      echo "  4. 删除 ~/backup.sh、~/cronhub-backup-repo、~/.ssh/cronhub_backup*、~/cronhub_admin_password.txt 及备份 crontab 行"
    else
      echo "  4. 保留 ~/backup.sh、备份仓库 clone、deploy key 与管理员密码文件"
    fi
    printf "输入域名 %s 确认卸载（其他输入取消）: " "$DOMAIN"
    read -r answer || { echo "已取消"; exit 1; }
    if [ "$answer" != "$DOMAIN" ]; then
      echo "已取消（输入与域名不一致）"
      exit 1
    fi
  fi

  # --- 3. 删前打包备份 ---
  APPDIR="$HOME/domains/$DOMAIN"
  BACKED_UP=0
  if [ -d "$APPDIR" ]; then
    tar -czf "$BACKUP" -C "$HOME/domains" "$DOMAIN" || { echo "错误: 打包失败，停止卸载"; exit 1; }
    # 校验包完整且含关键数据文件
    LIST=$(tar -tzf "$BACKUP" 2>/dev/null) || { echo "错误: 备份包无法读取，停止卸载"; exit 1; }
    echo "$LIST" | grep -q "cronhub.db" || echo "警告: 备份包里没有 cronhub.db（站点可能从未启动过）"
    echo "$LIST" | grep -q "config.json" || echo "警告: 备份包里没有 config.json"
    BACKED_UP=1
    echo "备份已保存: $BACKUP ($(du -h "$BACKUP" | cut -f1))"
    if [ "$KEEP_DATA" = "1" ]; then
      cp -a "$APPDIR" "$DATACOPY" || { echo "错误: 复制站点目录失败，停止卸载"; exit 1; }
      echo "站点目录副本已保存: $DATACOPY"
    fi
  else
    echo "警告: 站点目录 $APPDIR 不存在，跳过打包（站点配置仍将被删除）"
  fi

  # --- 4. 删除 DevilWEB 站点 ---
  echo "正在删除站点 $DOMAIN ..."
  devil www del "$DOMAIN" || { echo "错误: devil www del 失败，备份在 $BACKUP，请手动检查"; exit 1; }

  # --- 5. 核对站点已消失 ---
  if site_exists; then
    echo "错误: 删除后 $DOMAIN 仍在 devil www list 中，请手动检查"
    exit 2
  fi
  echo "已确认 $DOMAIN 不在站点列表中"

  # --- 6. 可选：删除备份相关文件 ---
  if [ "$REMOVE_BACKUP" = "1" ]; then
    [ -f "$HOME/backup.sh" ] && rm -f "$HOME/backup.sh" && echo "已删除 ~/backup.sh"
    [ -d "$HOME/cronhub-backup-repo" ] && rm -rf "$HOME/cronhub-backup-repo" && echo "已删除 ~/cronhub-backup-repo"
    [ -f "$HOME/.ssh/cronhub_backup" ] && rm -f "$HOME/.ssh/cronhub_backup" && echo "已删除 ~/.ssh/cronhub_backup"
    [ -f "$HOME/.ssh/cronhub_backup.pub" ] && rm -f "$HOME/.ssh/cronhub_backup.pub" && echo "已删除 ~/.ssh/cronhub_backup.pub"
    [ -f "$HOME/cronhub_admin_password.txt" ] && rm -f "$HOME/cronhub_admin_password.txt" && echo "已删除 ~/cronhub_admin_password.txt"
    if crontab -l 2>/dev/null | grep -q "backup.sh"; then
      crontab -l 2>/dev/null | grep -v "backup.sh" | crontab - && echo "已移除备份 crontab 行"
    fi
  else
    echo "已保留 ~/backup.sh、备份仓库 clone、deploy key 与管理员密码文件（如需删除，下次加 --remove-backup）"
  fi

  echo "== 卸载完成 =="
  echo "站点 $DOMAIN 已删除"
  [ "$BACKED_UP" = "1" ] && echo "数据备份: $BACKUP"
  [ "$KEEP_DATA" = "1" ] && echo "目录副本: $DATACOPY"
  echo "如需恢复：全新安装后首次访问 https://$DOMAIN/setup 选从备份恢复，或登录后在站内「备份与恢复」面板恢复"

}

case "${1:-}" in
  ""|install)
    [ "$#" -gt 0 ] && shift
    if [ "$#" -gt 0 ]; then echo "未知参数: $1"; usage; exit 1; fi
    install_main
    ;;
  uninstall)
    shift
    uninstall_main "$@"
    ;;
  -h|--help)
    usage
    ;;
  *)
    echo "未知参数: $1"; usage; exit 1
    ;;
esac
