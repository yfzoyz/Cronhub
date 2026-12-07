# Cronhub serv00 / ct8 版（Node 运行时）

本分支在 Workers 版基础上增加普通 Node 运行时适配，服务端代码（`src/server/`、`src/worker.ts`）零改动，只替换运行时绑定：

| Workers 绑定 | Node 实现 |
|---|---|
| D1 | `node:sqlite` 垫片（`node/d1shim.ts`，实现 prepare/bind/all/first/run/batch/exec） |
| ASSETS 静态资源 | 本地文件 + SPA 回退（`node/assets.ts`） |
| Ratelimit binding | 进程内滑动窗口（`node/ratelimit.ts`） |
| Cron Trigger 每分钟 | 进程内精确调度（`SCHEDULER_MODE=interval` 默认：每秒查最近到期时间、到点即跑，秒级精度，60 秒保底一轮），或外部 crontab `POST /api/trigger`（`cron` 模式） |
| （Node 版新增）备份触发 | `POST/GET /api/backup`（`BACKUP_TOKEN` 令牌，`Authorization: Bearer` 或 `?token=`）执行 `~/backup.sh`，供外部定时任务触发，不用主机 crontab |
| Secrets（ADMIN_PASSWORD / TOKEN_ENC_KEY） | 环境变量，或同目录 `config.json`（chmod 600） |

入口：`node/server.ts`（`@hono/node-server`），esbuild 打包为单文件 `app.js`（CJS）。

## 构建预构建产物（本地，提交到本分支）

```bash
npm install
npm run build:node   # 产出 dist-node/app.js + dist-node/public/，提交到 serv00-ct8 分支
```

## ct8 / serv00 一键部署

服务器上只需 `oneclick.sh` 一个文件（从本分支下载），它会自己 git 拉取分支里的预构建文件部署：

```bash
curl -O https://raw.githubusercontent.com/yfzoyz/Cronhub/serv00-ct8/oneclick.sh
bash oneclick.sh
# 可选：DOMAIN=xxx.ct8.pl 指定域名（默认 $USER.ct8.pl）
# 可选：BACKUP_REPO=git@github.com:OWNER/REPO.git 启用每日备份（deploy key 认证）
```

脚本会：选带 `node:sqlite` 的 node（26/24 优先，22 用 `--experimental-sqlite` 包装器兜底）→ 建/改 Node.js 类型站点（Passenger）→ 拉分支预构建文件部署 → 生成 `config.json`（`SCHEDULER_MODE=interval`）与管理员密码（`~/cronhub_admin_password.txt`）→ 静态文件 a+rX → 重启冒烟 → 清理旧 trigger/保活 crontab（保活改外部监控，旧 cron 模式 config 会自动迁移）。幂等可重跑。

## 安装 / 升级 / 卸载 / 恢复

安装与升级都用 `oneclick.sh`（不覆盖已有 `config.json`）：

```bash
bash oneclick.sh install    # 全新安装；站点已存在时拒绝，提示改用 upgrade
bash oneclick.sh upgrade    # 升级已有安装；站点不存在时拒绝，提示改用 install
bash oneclick.sh            # 不带参数 = 旧行为：有则升级、无则安装
```

卸载用 `uninstall.sh`（默认域名 `ct8.cronjob.loc.cc`，可用 `DOMAIN=` 指定；只删该域名站点）：

```bash
bash uninstall.sh                 # 交互确认：输入域名确认后执行
DOMAIN=xxx.ct8.pl bash uninstall.sh
bash uninstall.sh --yes           # 跳过确认（脚本/定时任务用）
bash uninstall.sh --keep-data     # 除 tar 备份外，另保留一份站点目录副本
bash uninstall.sh --remove-backup # 连同删除 ~/backup.sh、备份仓库 clone 与 deploy key
```

卸载流程：核对 `devil www list` 确有该站点（精确匹配，域名不存在时直接退出、什么也不删）→ 打包 `~/domains/<域名>`（含 `cronhub.db`、`config.json`）为 `~/<域名>-backup-<时间戳>.tar.gz` 并校验包内容 → `devil www del <域名>` → 再核对站点已不在列表中。默认保留 `~/backup.sh`、备份仓库 clone、deploy key 与 `~/cronhub_admin_password.txt`，只在 `--remove-backup` 时删除；`~/cronhub-src`（分支源码）不受影响，可手动删除。

恢复用 `restore.sh`（默认域名 `ct8.cronjob.loc.cc`，可用 `DOMAIN=` 指定；只恢复到已存在的站点）：

```bash
bash restore.sh                    # 从备份仓库 clone（~/cronhub-backup-repo）恢复最新备份
bash restore.sh --from-tar ~/ct8.cronjob.loc.cc-backup-20261207-120000.tar.gz
                                   # 从 uninstall 打的本地 tar 包恢复
DOMAIN=xxx.ct8.pl bash restore.sh  # 恢复到指定域名站点
bash restore.sh --yes              # 跳过交互确认
```

恢复流程：展示备份来源（仓库最新提交或包内文件清单）→ 交互确认（输入域名确认）→ 把当前站点的 `cronhub.db` + `config.json` 打包为 `~/cronhub-pre-restore-<时间戳>.tar.gz`（可回滚）→ 对当前库 WAL checkpoint → 覆盖 db 与 config（`config.json` 权限 600）→ 删 `-wal`/`-shm` → `devil www restart` → 验证（jobs/monitors 计数 + `GET /api/auth/me` 期望 401）。

注意事项：
- 卸载前确认 `DOMAIN=` 与实际安装域名一致；卸载后如需恢复，新建同名站点后用 `restore.sh --from-tar` 恢复，或用备份私库恢复
- `install` / `upgrade` 参数可与 `DOMAIN=`、`BACKUP_REPO=` 环境变量组合使用
- 卸载只删 DevilWEB 站点，不动 Cloudflare DNS 记录与小黄云设置；如不再使用，DNS 记录需另行删除
- 恢复会覆盖当前 `config.json`：备份里的 `BACKUP_TOKEN` 与密钥会还原为备份时的值（备份后轮换过令牌时注意）；管理员密码以恢复后的数据库为准（备份时的密码）
- 恢复目标站点必须已存在（先用 `oneclick.sh install` 建好同名站点）；恢复前当前数据会自动打回滚包，确认无误后再删

### 网站内热升级（仅 Node 版）

右上角管理员菜单 → 「退出登录」上面有一项「检查更新」（CF 版没有这个接口，菜单里不显示）。点开即自动检查：

- 有新版本 → 点「立即升级」，服务端先把当前站点目录备份到 `~/cronhub-upgrade-backup/<时间戳>/`，再后台跑 `oneclick.sh upgrade` 并重启站点；页面每 3 秒轮询版本，最多等 120 秒，成功后显示新版本号。
- 已是最新 → 直接显示当前版本。
- 升级超时或失败 → 弹窗给出回滚方法：把备份目录里的 `app.js`、`public`、`version.json` 拷回站点目录，删 `cronhub.db-wal` / `cronhub.db-shm` 后 `devil www restart <域名>`。

热升级不碰 `config.json` 与 `cronhub.db`（oneclick 只换程序文件），也不需要进 SSH；接口只允许已登录管理员调用。是否更新按整个 `dist-node/` 目录的内容哈希判断（远端用 GitHub 树 API 取整棵树、本地遍历站点目录，都按 `path blob-sha` 清单算组合哈希，`version.json` 每次构建都变、排除在外）；commit 只做展示，不参与判断。

## 数据备份（外部触发，不用主机 crontab）

`BACKUP_REPO=git@github.com:OWNER/REPO.git bash oneclick.sh` 会生成 deploy key（公钥打印出来，加到备份私库 Settings → Deploy keys 并勾选 Allow write access）、`~/backup.sh` 与 `BACKUP_TOKEN`（写入 `config.json` 并打印）。备份触发：在备份仓库建 GitHub Actions 定时 workflow（或任何外部 cron 服务）每日执行：

```bash
curl -fsS -X POST -H "Authorization: Bearer $BACKUP_TOKEN" https://<域名>/api/backup
```

`BACKUP_TOKEN` 存为仓库 Actions secret。手动验证同上；无令牌/错令牌返回 401，未配置令牌时端点 404。恢复：用 `restore.sh`（从备份仓库或本地 tar 包恢复，自动打回滚包并验证），见上节。

备份仓库的 workflow 示例（`.github/workflows/backup.yml`，每日 02:30 UTC ≈ 03:30 CET 触发）：

```yaml
name: daily-backup-trigger
on:
  schedule:
    - cron: "30 2 * * *"
  workflow_dispatch:
jobs:
  trigger:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger ct8 backup
        run: |
          curl -fsS -X POST -H "Authorization: Bearer ${{ secrets.BACKUP_TOKEN }}" https://<域名>/api/backup
```

注意事项：
- 静态文件必须可被 nginx 读取（a+rX），否则 403
- ct8/serv00 无 `devil cron` 模块，用用户 crontab
- Passenger 下进程可能被空闲回收：调度在进程内秒级进行，保活走外部（另一台 Cronhub 的心跳监控或外部 uptime 服务每分钟访问 `GET /api/auth/me`，期望 401）——主机 crontab 可能被管理员清理，不要依赖；即使进程被回收，下个请求拉起后漏跑任务只补发一次
- 换 deploy key 时须同步重建同名 `.pub` 文件（ssh 优先用 `.pub` 里的公钥）
- 备份包含 `config.json`（加密密钥 + 管理员密码），请用私库并只授权 deploy key

## 更新记录（serv00-ct8 分支）

只记本分支自己的事，最新在前，时间均为北京时间。约定：每次更新分支，先在这里加一条记录再推送。

- 2026-12-07 19:50 `7bf9b38` — 升级弹窗已是最新时直接显示发行版号（如 v1.0.0）而不是构建 commit；有更新时最新版本显示发行版 tag。
- 2026-12-07 19:40 `417e945` — 热升级改按发行版检查：检查接口先取 GitHub 最新发行版 tag，再按该 tag 的整棵树算 `dist-node/` 组合哈希；没有发行版时不报更新（显示“暂无发行版”）；入口探测改走本地 `/api/version`，只有用户点开「检查更新」才真正查 GitHub——小改动不再频繁报更新，发行版只能手动发。
- 2026-12-07 19:40 `417e945` — oneclick 自更新二次重执行修复：开头防护拷到 /tmp 的是拉取前的旧脚本，git pull 后部署仍按旧步骤走，导致 `80a9152` 新增的 version.json 拷贝没执行；现 git pull 后比较 `$SRC/oneclick.sh` 与执行中的副本，内容不同则以第二标记位重执行一次，确保部署步骤永远是拉取后的最新版（桩模拟验证：修复组拷上 version.json，对照组漏拷；注意该修复从下下次升级起对新增步骤生效，因为当次运行的脚本必须已含修复）。
- 2026-12-07 19:28 `76039d8` — 热升级的更新判断改按整个 `dist-node/` 目录的内容哈希：远端用 GitHub 树 API 取整棵树、本地遍历站点目录，都按 `path blob-sha` 清单算组合哈希（`version.json` 排除在外）；只改前端时 app.js 不变也能报出更新，内容没变时快照推送产生的新 commit 不再误报。
- 2026-12-07 19:15 `f65ab42` — 热升级的更新判断先从 commit 比较改按 `app.js` 内容哈希（后被整目录哈希取代）；前端升级后轮询改为调检查接口等无更新。
- 2026-12-07 19:01 `80a9152` — 网站内热升级：管理员菜单「退出登录」上方加「检查更新」，点开自动检查，有新版一键升级（先备份当前版本再后台跑 oneclick 升级重启，失败可回滚）；只在 Node 版显示，CF 版无接口不显示。
- 2026-12-07 18:43 `c2d93e5` — 备份恢复脚本 `restore.sh`：从备份仓库最新备份或本地 tar 包恢复，恢复前自动把当前数据打回滚包，覆盖后删 WAL、重启并验证计数与接口 401。
- 2026-12-07 18:08 `3357c58` — 安装/升级/卸载脚本：`oneclick.sh` 支持 `install` / `upgrade` 参数，新增 `uninstall.sh`（删前打包校验 db+config、精确匹配域名）。
- 2026-12-07 18:07 `a916c7c` — 同步 main 新功能到本分支：监控日历式调度 + 停用沉底 + 长链接截断（合并 main `49c31d5`，测试 60/60）；另补 `4eaa804` 清理合并后残留的旧版 hashed 前端文件。
- 2026-12-05 06:06 `fa2e83d` — 备份章节补 `backup.yml` workflow 全文示例。
- 2026-12-05 06:00 `4142940` — 分支文档去掉 CF 部署方法，主介绍 serv00/ct8。
- 2026-12-05 05:57 `30b7445` — `README-serv00-ct8` 补数据备份（外部触发）章节。
- 2026-12-05 05:54 `a801d80` — oneclick 自更新防护：先复制到 /tmp 再执行，防 bash 错读跳段。
- 2026-12-05 05:47 `7c1f506` — `/api/backup` 外部触发备份端点，备份不再用主机 crontab。
- 2026-12-05 05:43 `630a79d` — 保活改外部监控（另一台 Cronhub 心跳监控），不再用主机 crontab。
- 2026-12-05 05:29 `00b15d9` — oneclick 运行时 `package.json` 改 CJS 最小版，sed 改临时文件重写兼容 FreeBSD。
- 2026-12-05 05:25 `93cff6e` — Node 版进程内秒级精确调度（interval 默认），crontab 仅保活。
- 2026-12-05 05:21 `24f0c08` — README/WRITEBACK 更新为 serv00-ct8 分支双运行时说明。
- 2026-12-05 05:13 `6a3abaf` — serv00/ct8 Node 运行时适配上线：node:sqlite 垫片 + 一键部署 + 预构建产物，服务端代码零改动。
