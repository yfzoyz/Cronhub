#!/bin/bash
# ============================================================
# Cronhub (Node 版) ct8/serv00 备份恢复脚本
# 把备份的 cronhub.db + config.json 恢复到已存在的 DevilWEB 站点。
# 用法（在 ct8/serv00 SSH 终端）:
#   bash restore.sh                    # 从备份仓库 clone 恢复（默认）
#   bash restore.sh --from-tar <包路径>  # 从 uninstall 打的本地 tar 包恢复
#   DOMAIN=xxx.ct8.pl bash restore.sh  # 恢复到指定域名站点
#   bash restore.sh --yes              # 跳过交互确认
# 可选环境变量:
#   DOMAIN=xxx.ct8.pl            要恢复到的站点域名（默认 ct8.cronjob.loc.cc）
#   BACKUP_DIR=~/cronhub-backup-repo   备份仓库 clone 目录（默认）
# 安全：
#   - 只恢复到 devil www list 里已存在的站点；站点不存在直接拒绝
#   - 恢复前把当前站点的 cronhub.db + config.json 打包为
#     ~/cronhub-pre-restore-<时间戳>.tar.gz（可回滚）
#   - 恢复前对当前库做 WAL checkpoint，再覆盖 db 与 config，删 -wal/-shm，
#     devil www restart
#   - 恢复后统计 jobs/monitors 计数并 curl /api/auth/me（期望 401）验证
# 注意：
#   - 备份里的 config.json 含 BACKUP_TOKEN 与密钥，恢复会覆盖当前 config；
#     若备份后轮换过令牌，恢复后令牌会被还原为备份时的值
#   - 管理员密码以恢复后的数据库为准（备份时的密码）；若备份后改过密码，
#     恢复后需用备份时的密码登录
# ============================================================
set -u

DOMAIN="${DOMAIN:-ct8.cronjob.loc.cc}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/cronhub-backup-repo}"
FROM_TAR=""
YES=0

usage() {
  echo "用法: bash restore.sh [--from-tar <包路径>] [--yes]"
  echo "  DOMAIN=xxx.ct8.pl 指定恢复目标域名（默认 ct8.cronjob.loc.cc）"
  echo "  BACKUP_DIR=路径     备份仓库 clone 目录（默认 ~/cronhub-backup-repo）"
  echo "  --from-tar <包路径> 从本地 tar 包恢复（默认从备份仓库恢复）"
  echo "  --yes               跳过交互确认"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --from-tar)
      [ $# -ge 2 ] || { echo "错误: --from-tar 需要一个包路径参数"; usage; exit 1; }
      FROM_TAR="$2"; shift 2 ;;
    --yes|-y) YES=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $1"; usage; exit 1 ;;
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

# 选带 node:sqlite 的 node（与 oneclick.sh 相同逻辑，另加 PATH 上的 node 兜底）
pick_node() {
  local v b
  for v in 26 24 22 20 18; do
    b=/usr/local/bin/node$v
    [ -x "$b" ] || continue
    if $b -e "require('node:sqlite')" 2>/dev/null; then echo "$b"; return 0; fi
  done
  if command -v node >/dev/null 2>&1 && node -e "require('node:sqlite')" 2>/dev/null; then
    command -v node; return 0
  fi
  [ -x "$HOME/bin/node-sqlite" ] && { echo "$HOME/bin/node-sqlite"; return 0; }
  return 1
}

echo "== Cronhub 恢复: $DOMAIN =="

# --- 1. 核对目标站点确实存在 ---
if ! site_exists; then
  echo "错误: devil www list 中没有站点 $DOMAIN，拒绝恢复。当前站点："
  devil www list 2>/dev/null || true
  exit 1
fi
echo "已确认站点 $DOMAIN 存在"

APPDIR="$HOME/domains/$DOMAIN/public_nodejs"
[ -d "$APPDIR" ] || { echo "错误: 站点目录 $APPDIR 不存在，拒绝恢复"; exit 1; }

# --- 2. 确定恢复来源并展示备份内容 ---
SRC_DB=""
SRC_CFG=""
SRC_DESC=""
TMPDIR_RESTORE=""
if [ -n "$FROM_TAR" ]; then
  [ -f "$FROM_TAR" ] || { echo "错误: 备份包不存在: $FROM_TAR"; exit 1; }
  echo "恢复来源: 本地 tar 包 $FROM_TAR"
  echo "包内文件："
  tar -tzf "$FROM_TAR" || { echo "错误: 备份包无法读取"; exit 1; }
  # tar 包结构可能是 <域名>/public_nodejs/cronhub.db（uninstall 打的包）
  # 或 public_nodejs/cronhub.db；按后缀定位
  DB_IN_TAR=$(tar -tzf "$FROM_TAR" | grep '/cronhub\.db$' | head -n 1)
  CFG_IN_TAR=$(tar -tzf "$FROM_TAR" | grep '/config\.json$' | head -n 1)
  [ -n "$DB_IN_TAR" ] || { echo "错误: 备份包里没有 cronhub.db，拒绝恢复"; exit 1; }
  [ -n "$CFG_IN_TAR" ] || { echo "错误: 备份包里没有 config.json，拒绝恢复"; exit 1; }
  TMPDIR_RESTORE=$(mktemp -d)
  tar -xzf "$FROM_TAR" -C "$TMPDIR_RESTORE" "$DB_IN_TAR" "$CFG_IN_TAR" || { echo "错误: 解包失败"; rm -rf "$TMPDIR_RESTORE"; exit 1; }
  SRC_DB="$TMPDIR_RESTORE/$DB_IN_TAR"
  SRC_CFG="$TMPDIR_RESTORE/$CFG_IN_TAR"
  SRC_DESC="tar 包 $FROM_TAR（内含 $DB_IN_TAR、$CFG_IN_TAR）"
else
  [ -d "$BACKUP_DIR/.git" ] || { echo "错误: 备份仓库 clone 不存在: $BACKUP_DIR"; echo "请先克隆备份仓库：git clone <备份仓库地址> $BACKUP_DIR，或用 --from-tar 从本地包恢复"; exit 1; }
  echo "恢复来源: 备份仓库 $BACKUP_DIR"
  git -C "$BACKUP_DIR" pull --ff-only || { echo "错误: 备份仓库 git pull 失败（离线或冲突），拒绝恢复"; exit 1; }
  [ -f "$BACKUP_DIR/cronhub.db" ] || { echo "错误: 备份仓库里没有 cronhub.db，拒绝恢复"; exit 1; }
  [ -f "$BACKUP_DIR/config.json" ] || { echo "错误: 备份仓库里没有 config.json，拒绝恢复"; exit 1; }
  echo "备份最新提交："
  git -C "$BACKUP_DIR" log -1 --format='%H %ad %s' --date=iso || true
  SRC_DB="$BACKUP_DIR/cronhub.db"
  SRC_CFG="$BACKUP_DIR/config.json"
  SRC_DESC="备份仓库最新提交（$(git -C "$BACKUP_DIR" log -1 --format='%h %ad' --date=short 2>/dev/null))"
fi

# --- 3. 回滚包路径（实际打包在用户确认之后、覆盖之前） ---
TS=$(date -u +%Y%m%d-%H%M%S)
PRERESTORE="$HOME/cronhub-pre-restore-$TS.tar.gz"
HAVE_CURRENT=0
if [ -f "$APPDIR/cronhub.db" ] || [ -f "$APPDIR/config.json" ]; then
  HAVE_CURRENT=1
else
  echo "注意: 当前站点目录下没有 cronhub.db/config.json（可能是全新安装），无需回滚备份"
fi

# --- 4. 交互确认（--yes 跳过） ---
if [ "$YES" != "1" ]; then
  echo "将执行以下操作："
  echo "  1. 从 $SRC_DESC 恢复 cronhub.db + config.json 到 $APPDIR"
  echo "  2. 恢复前把当前数据打包为回滚包、再对当前库做 WAL checkpoint，"
  echo "     然后覆盖文件、删 -wal/-shm、重启站点"
  echo "  注意：备份里的 config.json 含 BACKUP_TOKEN 与密钥，恢复会覆盖当前"
  echo "        config.json；若备份后轮换过令牌，令牌会被还原为备份时的值。"
  echo "        管理员密码以恢复后的数据库为准（备份时的密码）。"
  [ "$HAVE_CURRENT" = "1" ] && echo "  回滚包：$PRERESTORE"
  printf "输入域名 %s 确认恢复（其他输入取消）: " "$DOMAIN"
  read -r answer || { echo "已取消"; [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"; exit 1; }
  if [ "$answer" != "$DOMAIN" ]; then
    echo "已取消（输入与域名不一致）"
    [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"
    exit 1
  fi
fi

# --- 5. 恢复前备份当前数据（可回滚） ---
if [ "$HAVE_CURRENT" = "1" ]; then
  (
    cd "$APPDIR" || exit 1
    FILES=""
    [ -f cronhub.db ] && FILES="$FILES cronhub.db"
    [ -f config.json ] && FILES="$FILES config.json"
    # shellcheck disable=SC2086
    tar -czf "$PRERESTORE" $FILES
  ) || { echo "错误: 当前数据打包失败，停止恢复"; [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"; exit 1; }
  echo "当前数据已备份（可回滚）: $PRERESTORE"
  tar -tzf "$PRERESTORE" || true
fi

# --- 6. 恢复：checkpoint → 覆盖 → 清 WAL → 重启 ---
NODE=$(pick_node) || { echo "错误: 找不到带 node:sqlite 的 node（请先跑 oneclick.sh 部署）"; [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"; exit 1; }
echo "NODE=$NODE"
if [ -f "$APPDIR/cronhub.db" ]; then
  "$NODE" -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close()" "$APPDIR/cronhub.db" || echo "警告: 当前库 checkpoint 失败（可能库已损坏），继续覆盖"
fi
cp "$SRC_DB" "$APPDIR/cronhub.db" || { echo "错误: 复制 cronhub.db 失败"; [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"; exit 1; }
cp "$SRC_CFG" "$APPDIR/config.json" || { echo "错误: 复制 config.json 失败"; [ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"; exit 1; }
chmod 600 "$APPDIR/config.json"
rm -f "$APPDIR/cronhub.db-wal" "$APPDIR/cronhub.db-shm"
[ -n "$TMPDIR_RESTORE" ] && rm -rf "$TMPDIR_RESTORE"
echo "文件已恢复，正在重启站点 ..."
devil www restart "$DOMAIN" || { echo "错误: devil www restart 失败，请手动检查"; exit 1; }
sleep 4

# --- 7. 验证 ---
echo "== 验证 =="
"$NODE" -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);console.log('jobs=',db.prepare('SELECT COUNT(*) c FROM jobs').get().c,'monitors=',db.prepare('SELECT COUNT(*) c FROM monitors').get().c);db.close()" "$APPDIR/cronhub.db" || echo "警告: 恢复后计数查询失败"
CODE=$(curl -sk -o /dev/null -w "%{http_code}" "https://$DOMAIN/api/auth/me" || echo "000")
echo "/api/auth/me -> $CODE（期望 401）"
if [ "$CODE" != "401" ]; then
  echo "警告: 恢复后接口检查未返回 401，请手动检查站点状态"
  echo "回滚方法：把 $PRERESTORE 里的 cronhub.db + config.json 放回 $APPDIR，删 -wal/-shm 后 devil www restart $DOMAIN"
  exit 2
fi
echo "== 恢复完成 =="
echo "已从 $SRC_DESC 恢复到 $DOMAIN"
[ "$HAVE_CURRENT" = "1" ] && echo "恢复前数据备份在: $PRERESTORE（确认无误后可删除）"
echo "请用备份时的管理员密码登录（密码以恢复后的数据库为准）"
