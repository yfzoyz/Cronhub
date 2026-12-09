#!/bin/bash
# ============================================================
# Cronhub (Node 版) ct8/serv00 卸载脚本
# 停掉并删除 DevilWEB 上的 Cronhub 站点，删前打包备份数据。
# 用法（在 ct8/serv00 SSH 终端）:
#   bash uninstall.sh [--yes] [--keep-data] [--remove-backup]
# 可选环境变量:
#   DOMAIN=xxx.ct8.pl   要卸载的站点域名（默认 $USER.ct8.pl，与 oneclick.sh 一致）
# 选项:
#   --yes / -y          跳过交互确认（脚本/定时任务用）
#   --keep-data         除 tar 备份外，另保留一份站点目录副本
#                       （~/cronhub-data-<域名>-<时间戳>/）
#   --remove-backup     连同删除 ~/backup.sh、备份仓库 clone
#                       （~/cronhub-backup-repo）、deploy key
#                       （~/.ssh/cronhub_backup*）、管理员密码文件
#                       （~/cronhub_admin_password.txt）及相关 crontab 行；
#                       不加则全部保留
# 安全：
#   - 只删 DOMAIN= 指定的一个站点；用精确匹配核对 devil www list，
#     域名不存在时直接退出，什么也不删
#   - 删前把 ~/domains/<域名>（含 cronhub.db、config.json）打包为
#     ~/<域名>-backup-<时间戳>.tar.gz 并校验包内容
#   - 删后再次核对 devil www list，确认站点已消失
#   - 绝不删除其他站点、~/cronhub-src（分支源码）和其他文件
# ============================================================
set -u

DOMAIN="${DOMAIN:-${USER:-$(id -un 2>/dev/null || echo user)}.ct8.pl}"
YES=0
KEEP_DATA=0
REMOVE_BACKUP=0

usage() {
  echo "用法: bash uninstall.sh [--yes] [--keep-data] [--remove-backup]"
  echo "  DOMAIN=xxx.ct8.pl 指定域名（默认 $USER.ct8.pl）"
  echo "  --yes           跳过交互确认"
  echo "  --keep-data     另保留一份站点目录副本"
  echo "  --remove-backup 同时删除备份脚本、备份仓库 clone 与 deploy key"
}

for arg in "$@"; do
  case "$arg" in
    --yes|-y) YES=1 ;;
    --keep-data) KEEP_DATA=1 ;;
    --remove-backup) REMOVE_BACKUP=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $arg"; usage; exit 1 ;;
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
if [ -d "$APPDIR" ]; then
  tar -czf "$BACKUP" -C "$HOME/domains" "$DOMAIN" || { echo "错误: 打包失败，停止卸载"; exit 1; }
  # 校验包完整且含关键数据文件
  LIST=$(tar -tzf "$BACKUP" 2>/dev/null) || { echo "错误: 备份包无法读取，停止卸载"; exit 1; }
  echo "$LIST" | grep -q "cronhub.db" || echo "警告: 备份包里没有 cronhub.db（站点可能从未启动过）"
  echo "$LIST" | grep -q "config.json" || echo "警告: 备份包里没有 config.json"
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
echo "数据备份: $BACKUP"
[ "$KEEP_DATA" = "1" ] && echo "目录副本: $DATACOPY"
echo "如需恢复：全新安装后首次访问 https://$DOMAIN/setup 选从备份恢复，或登录后在站内「备份与恢复」面板恢复"
