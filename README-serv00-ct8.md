# Cronhub serv00 / ct8 版（Node 运行时）

本分支在 Workers 版基础上增加普通 Node 运行时适配，服务端代码（`src/server/`、`src/worker.ts`）零改动，只替换运行时绑定：

| Workers 绑定 | Node 实现 |
|---|---|
| D1 | `node:sqlite` 垫片（`node/d1shim.ts`，实现 prepare/bind/all/first/run/batch/exec） |
| ASSETS 静态资源 | 本地文件 + SPA 回退（`node/assets.ts`） |
| Ratelimit binding | 进程内滑动窗口（`node/ratelimit.ts`） |
| Cron Trigger 每分钟 | 外部 crontab 每分钟 `POST /api/trigger`（`SCHEDULER_MODE=cron`），或进程内定时器（`interval`） |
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

脚本会：选带 `node:sqlite` 的 node（26/24 优先，22 用 `--experimental-sqlite` 包装器兜底）→ 建/改 Node.js 类型站点（Passenger）→ 解包 → 生成 `config.json` 与管理员密码（`~/cronhub_admin_password.txt`）→ 静态文件 a+rX → 重启冒烟 → 建 API 令牌并装每分钟 trigger crontab。

注意事项：
- 静态文件必须可被 nginx 读取（a+rX），否则 403
- ct8/serv00 无 `devil cron` 模块，用用户 crontab
- Passenger 下进程可能被空闲回收，调度靠 crontab 外部驱动，不要依赖进程内定时器
- 换 deploy key 时须同步重建同名 `.pub` 文件（ssh 优先用 `.pub` 里的公钥）
- 备份包含 `config.json`（加密密钥 + 管理员密码），请用私库并只授权 deploy key
