# Cronhub serv00 / ct8 版（Node 运行时）

本分支在 Workers 版基础上增加普通 Node 运行时适配，服务端代码（`src/server/`、`src/worker.ts`）零改动，只替换运行时绑定：

| Workers 绑定 | Node 实现 |
|---|---|
| D1 | `node:sqlite` 垫片（`node/d1shim.ts`，实现 prepare/bind/all/first/run/batch/exec） |
| ASSETS 静态资源 | 本地文件 + SPA 回退（`node/assets.ts`） |
| Ratelimit binding | 进程内滑动窗口（`node/ratelimit.ts`） |
| Cron Trigger 每分钟 | 进程内精确调度（每秒查最近到期时间、到点即跑，秒级精度，60 秒保底一轮）；无外部触发接口 |
| （Node 版新增）备份触发 | `POST/GET /api/backup`（`BACKUP_TOKEN` 令牌，`Authorization: Bearer` 或 `?token=`）执行 `~/backup.sh`，供外部定时任务触发，不用主机 crontab |
| Secrets（ADMIN_PASSWORD / TOKEN_ENC_KEY） | 环境变量，或同目录 `config.json`（chmod 600） |

入口：`node/server.ts`（`@hono/node-server`），esbuild 打包为单文件 `app.js`（CJS）。

## 构建预构建产物（本地，提交到本分支）

```bash
npm install
npm run build:node   # 产出 dist-node/app.js + dist-node/public/，提交到 serv00-ct8 分支
```

## ct8 / serv00 一键部署

服务器上只需 `install.sh` 一个文件（从本分支下载），它会自己 git 拉取分支里的预构建文件部署：

```bash
curl -O https://raw.githubusercontent.com/yfzoyz/Cronhub/serv00-ct8/install.sh
bash install.sh
# 可选：DOMAIN=xxx 指定域名（默认 ct8: $USER.ct8.pl，serv00: $USER.serv00.net）
```

脚本只做全新安装与卸载（卸载见下节）：选带 `node:sqlite` 的 node（26/24 优先，22 用 `--experimental-sqlite` 包装器兜底）→ 建 Node.js 类型站点（Passenger，站点已存在时拒绝）→ 拉分支预构建文件部署 → 生成 `config.json`（只写 `SCHEDULER_MODE=interval`）→ 静态文件 a+rX → 重启冒烟 → 清理旧 trigger/保活 crontab（保活改外部监控，旧 cron 模式 config 会自动迁移）。

安装后尽快首次访问 `https://<域名>/setup` 设置管理员密码，或从备份恢复（见下节）。脚本不生成管理员密码，也不写 `~/cronhub_admin_password.txt`；升级走站内「检查更新」，备份与恢复走站内「备份与恢复」面板，卸载用 `bash install.sh uninstall`。

## 安装 / 卸载

安装与卸载都用 `install.sh`（无参数即全新安装，没有 `upgrade`；默认域名 ct8 为 `$USER.ct8.pl`、serv00 为 `$USER.serv00.net`，可用 `DOMAIN=` 指定自定义域名）：

```bash
bash install.sh                   # 全新安装；站点已存在时拒绝
DOMAIN=xxx.ct8.pl bash install.sh
bash install.sh uninstall         # 卸载：交互确认，输入域名确认后执行
DOMAIN=xxx.ct8.pl bash install.sh uninstall
bash install.sh uninstall --yes           # 跳过确认（脚本/定时任务用）
bash install.sh uninstall --keep-data     # 除 tar 备份外，另保留一份站点目录副本
bash install.sh uninstall --remove-backup # 连同删除 ~/backup.sh、备份仓库 clone 与 deploy key
```

卸载流程：核对 `devil www list` 确有该站点（精确匹配，域名不存在时直接退出、什么也不删）→ 打包 `~/domains/<域名>`（含 `cronhub.db`、`config.json`）为 `~/<域名>-backup-<时间戳>.tar.gz` 并校验包内容 → `devil www del <域名>` → 再核对站点已不在列表中。默认保留 `~/backup.sh`、备份仓库 clone、deploy key 与 `~/cronhub_admin_password.txt`，只在 `--remove-backup` 时删除；`~/cronhub-src`（分支源码）不受影响，可手动删除。

注意事项：
- 卸载前确认 `DOMAIN=` 与实际安装域名一致；卸载后如需恢复，全新安装后首次访问 `/setup` 选从备份恢复，或登录后在站内「备份与恢复」面板恢复
- 卸载只删 DevilWEB 站点，不动 Cloudflare DNS 记录与小黄云设置；如不再使用，DNS 记录需另行删除

## 首次访问设置（仅 Node 版）

全新安装后没有管理员密码，第一次打开站点会进设置页（`/setup`，登录页也会自动跳过去）：

- **设置新密码**：输两次密码（8–100 位），保存后去登录。密码存 PBKDF2 哈希；同时生成 `TOKEN_ENC_KEY` 写进 `config.json`，不用重启。
- **从备份恢复**：填备份仓库地址（备份在别的分支就再填分支名，留空用仓库默认分支）→ 点「获取部署公钥」，把公钥加到备份仓库 Settings → Deploy keys（勾选 Allow write access）→ 点「拉取备份列表」，仓库里的备份以 `Cronhub-<北京时间>.zip`（内含 cronhub.db 与 config.json）列出，单选一个（默认最新）→ 点「恢复选中备份」。仓库里没有可恢复的备份时会提示，无法恢复。恢复后任务、监控、配置和密码都回到备份那天的样子，恢复前现在的数据会自动留一份回滚包；恢复后还会自动配好 `~/backup.sh`（按恢复时用的分支），定时备份立即可用。只支持 zip 格式备份，旧格式散文件不再列为可恢复的备份。

设置完成前登录一律拒绝（包括空密码）；设置接口成功一次后永久关闭。已设置过的站（包括从旧版升上来的）不受影响，直接登录。

### 网站内热升级（仅 Node 版）

右上角管理员菜单 → 「退出登录」上面有一项「检查更新」（CF 版没有这个接口，菜单里不显示）。点开即自动检查：

- 有新版本 → 点「立即升级」，服务端先锁定最新发行版 tag 并把当前站点目录备份到 `~/cronhub-upgrade-backup/<时间戳>/`，再后台跑内置升级步骤（git 只拉取该发行版 tag 的文件 + 拷程序文件 + `devil www restart`）并重启站点；分支后续更新不会被带进来。页面每 2 秒轮询升级进度，最多等 180 秒，成功后显示新版本号，成功约 10 分钟后自动删除本次升级备份。
- 已是最新 → 直接显示当前版本。
- 升级超时或失败 → 升级脚本自动用备份回退到升级前版本（失败的备份保留备查），弹窗注明回退结果；如自动回退失败，弹窗给出手动回滚方法：把备份目录里的 `app.js`、`public`、`version.json` 拷回站点目录，删 `cronhub.db-wal` / `cronhub.db-shm` 后 `devil www restart <域名>`。

热升级不碰 `config.json` 与 `cronhub.db`（内置升级步骤只换程序文件），也不需要进 SSH；接口只允许已登录管理员调用。是否更新按整个 `dist-node/` 目录的内容哈希判断（远端用 GitHub 树 API 取整棵树、本地遍历站点目录，都按 `path blob-sha` 清单算组合哈希，`version.json` 每次构建都变、排除在外）；commit 只做展示，不参与判断。

### 手动发版（GitHub Release）

发版只走 `.github/workflows/release.yml`，仅 `workflow_dispatch`，只能手动触发，不响应 push / schedule。触发时输入发行版号（`vX.Y.Z` 或 `vX.Y.Z.W` 格式，如 `v1.0.2` / `v1.0.8.1`，已存在的号会直接失败）与发行说明（留空则自动生成）；工作流在 `serv00-ct8` 分支头上创建 Release，站内「检查更新」据此判断有无新版。

注意：Actions 网页只列出默认分支（main）上的工作流，这个文件在 `serv00-ct8` 分支上，网页上看不到它。触发走 GitHub API（需有 repo 权限的 token）：

```bash
curl -X POST -H "Authorization: Bearer <TOKEN>" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/yfzoyz/Cronhub/actions/workflows/release.yml/dispatches \
  -d '{"ref":"serv00-ct8","inputs":{"tag":"v1.0.2"}}'
```

发版后到线上站管理员菜单「检查更新」一键升级。想在 Actions 网页上直接点，就要把这个文件也放到 main 分支（只加一个工作流文件，不动 CF 代码）。

## 外部保活（必配）

调度在进程内每秒自驱，不需要外部触发接口；但 ct8/serv00 的 Passenger 进程可能被管理员杀掉或空闲回收，进程不在时调度就停了。必须配一个外部监控保活，进程被杀后靠它把站点唤醒（唤醒后到期任务补跑一次）：

- **地址**：`https://<你的域名>/api/auth/me`
- **方法**：GET 或 HEAD 都行
- **期望状态码**：401（未登录的正常返回，401 即代表站点活着；不要填 200）
- **频率**：每 60 秒一次足够（被杀后最多晚 1 分钟恢复）
- **不要带令牌**：不需要 API 令牌，也不要用旧的 `/api/trigger`（已删除）

用另一台 Cronhub 的心跳监控、Uptime Kuma 或任意 uptime 服务都可以。不要用主机 crontab 保活，管理员会随机清理。仪表盘调度器心跳行下面也有这条提示。

## 备份与恢复（UI 面板，仅 Node 版）

右上角管理员菜单 → 「退出登录」上面有一项「备份与恢复」（CF 版没有这个接口，菜单里不显示）。

**配置备份仓库**：在面板里填备份仓库地址，简写 `账号/仓库` 即可，也可填完整 git 地址（如 `git@github.com:账号/仓库.git`），点「保存设置」。服务端自动生成 deploy key 与 `~/backup.sh`，并给 `config.json` 补 `BACKUP_TOKEN`；点「查看部署公钥」复制公钥，加到备份仓库 Settings → Deploy keys（勾选 Allow write access）。已配置过的旧站（`~/backup.sh` 已存在）直接能用，仓库地址可以在面板里补填。

**分支选择**：仓库地址下面还有个「分支（可选）」输入框，留空用仓库默认分支；填分支名（如 `ct8`）就把备份存到该分支，远端还没有这个分支时第一次备份自动新建。改分支后保存，恢复列表会重新拉取该分支的备份。不同分支的备份互不干扰，每分支各留最新 5 个。分支名只能用字母、数字、`.` `_` `/` `-`，不能以 `/` 开头或结尾、不能含 `..`。

**备份格式**：每次备份生成单个 `Cronhub-<北京时间>.zip`（北京时间，`TZ=Asia/Shanghai`；文件名和提交时间都是北京时间），zip 根目录只有两个文件：`cronhub.db` 与 `config.json`，不带目录前缀。压缩优先用 `zip -j`，没有则用 `python3 -m zipfile`，都没有就明确失败并记入 `backup_last_error`。每次备份成功后，仓库根目录的 `README.md` 会随 zip 在同一次提交里更新，写明最新备份的文件名、备份时间（北京时间）与文件大小；四行每行末尾两个空格（Markdown 硬换行，GitHub 渲染为四行）；文件大小用 `wc -c` 取 zip 的精确字节数再格式化，不用量磁盘块占用的 `du`。每个分支各写各的 README。**仓库只保留最新 5 个备份**：每次备份成功后，仓库工作树里只留按文件名排序最新的 5 个 zip（定宽命名，文件名排序即时间排序），更旧的 zip 与旧格式散文件（`cronhub.db` / `config.json`）在同一次备份 commit 里删掉，不改 git 历史；填了分支时按分支算，每分支各留 5 个。**升级后自动切换**：已配置备份仓库的旧站升级到新版后，不用重新保存设置，第一次定时/手动/token 备份执行前会自动按新模板重生成 `~/backup.sh`，直接切到 zip 格式（带分支配置的也一样；如果旧站的仓库地址只嵌在旧 `~/backup.sh` 里、settings 与 config 都没有，迁移时会先从旧脚本里提取地址再重生成）。只支持 zip 格式备份，旧格式散文件不再列为可恢复的备份。

**定时备份**：开关 + 每天几点（默认 02:30，时区默认 Asia/Shanghai）。定时是内置的：调度器每秒那轮里检查，到点直接在服务器上跑 `~/backup.sh`（WAL checkpoint 后推私库），**每天只备份一次**。失败时只发一条失败通知（走已有的通知渠道），成功不发。到点时进程如果被回收，下次请求拉起后会立即补跑一次（当天只补一次）。

**手动备份**：点「立即备份」随时跑，跑完显示结果；**手动备份不占每天一次的名额**。

**恢复**：面板列出当前分支的仓库备份（最多 5 个，文件名 + 日期 + 大小，标题注明分支；默认分支时写“默认分支”）和服务器上的卸载备份包，点一条的「恢复」确认后执行：恢复前把当前 `cronhub.db` + `config.json` 打包为 `~/cronhub-pre-restore-<时间戳>.tar.gz`（可回滚）→ 覆盖 db 与 config（`config.json` 权限 600）→ 删 `-wal`/`-shm` → 重启站点 → 刷新后重新登录。注意：恢复会把配置与管理员密码都还原成备份那天的样子（备份后轮换过 `BACKUP_TOKEN` 时也会被还原）。

**旧的「本机备份」任务**：以前靠 Cronhub 任务派发 GitHub workflow 再调 `/api/backup` 触发备份。改版后请在验证新定时备份跑通后，自行停用/删除那条旧任务（以及备份仓库里不再需要的定时 workflow）；token 版 `GET/POST /api/backup` 端点保留，供外部触发兼容（无令牌/错令牌返回 401，未配置令牌时 404）。

注意事项：
- 静态文件必须可被 nginx 读取（a+rX），否则 403
- ct8/serv00 无 `devil cron` 模块，用用户 crontab
- Passenger 下进程可能被空闲回收：必须配外部保活，见上「外部保活（必配）」一节
- 换 deploy key 时须同步重建同名 `.pub` 文件（ssh 优先用 `.pub` 里的公钥）
- 备份包含 `config.json`（加密密钥 + 管理员密码），请用私库并只授权 deploy key

## 更新记录（serv00-ct8 分支）

只记本分支自己的事，最新在前，时间均为北京时间。约定：每次更新分支，先在这里加一条记录再推送。

- 2026-12-10 20:26 — 修拖动排序在 QQ 浏览器拖不动：弃用 HTML5 draggable，改 Pointer Events 手柄拖动（任务/监控共用 useDragSort，落点按坐标命中行/卡片，边缘自动滚动），兼容 QQ 浏览器与触屏（`627f5ac`，测试 239/239）。随后发 v1.0.8.18 并站内升级部署。

- 2026-12-10 20:18 `e29942a` — 定时任务也加手动拖动排列：与监控同一套（卡片/列表拖手柄保存顺序，新增 sort_order 列与迁移 10，存量按原顺序回填、新建置顶；启用在前、停用沉底不变）。测试 235/235。随后发 v1.0.8.17 并站内升级部署。

- 2026-12-10 20:03 `66464b0` — 心跳监控改为手动拖动排列：卡片/列表都可拖手柄调整顺序并保存（新增 sort_order 列与迁移 9，存量按原顺序回填、新建置顶）；启用在前、停用沉底不变，组内按手动顺序。测试 234/234。随后发 v1.0.8.16 并站内升级部署。

- 2026-12-10 19:37 `5395358` — 仓库下拉分组标题改全称「私有仓库/公开仓库」并改醒目：大一号加粗深色字 + 底色条，滚动时吸顶。随后发 v1.0.8.15 并站内升级部署。

- 2026-12-10 19:05 `b895693` — 任务表单仓库改可搜索下拉：选账号后一次拉取 PAT 可访问的全部仓库（每页 100、超量分页，不逐个筛 workflow），下拉按私库/公库分组、本地搜索，仍可手动输入任意 owner/repo；列表 5 分钟缓存，获取失败可重试或手填。测试 232/232。随后发 v1.0.8.14 并站内升级部署。

- 2026-12-10 17:58 — 回写变量合并为一个：`CRONJOB_REPORT=https://<域名>/api/report?token=<令牌>`。服务端令牌校验新增 `?token=` 查询参数（Bearer 头仍兼容），WRITEBACK.md 与令牌弹窗示例同步改单变量。随后发 v1.0.8.13 并站内升级部署。

- 2026-12-10 17:45 — 仪表盘保活提示改显示当前域名完整地址，去掉「不带令牌」字样。类型检查通过、build:node 通过。随后发 v1.0.8.13 并站内升级部署。

- 2026-12-10 17:43 — API 令牌弹窗的回写接口示例改用当前访问域名（不再是占位符）。类型检查通过、build:node 通过。随后发 v1.0.8.13 并站内升级部署。

- 2026-12-10 17:41 `8d094c2` — 提示（Toast）升到顶层：弹窗是原生 dialog 顶层、z-index 压不过，提示容器改 Popover 进顶层，每来一条重新顶到当前弹窗之上，不再被遮罩盖住。类型检查通过、build:node 通过。随后发 v1.0.8.13 并站内升级部署。

- 2026-12-10 13:08 `f07600f` — 通知设置改两步式（参考 baihu-panel）：添加先出「选择通知渠道」卡片网格（搜索 + 全部/办公协作/移动推送/基础服务分类、图标卡片），选中后「配置通知渠道」按类型填字段（Telegram Bot Token/Chat ID/API 地址、Bark Key、钉钉 Token/加签密钥、PushPlus Token 等），保存时拼成后端单 URL，编辑时反解预填；渠道列表加类型图标。类型检查通过、build:node 通过。随后发 v1.0.8.12 并站内升级部署。

- 2026-12-10 12:34 `d27cb6d` — 通知渠道扩充（参考 baihu-panel，只收单 URL 简单渠道）：新增钉钉（含加签）、PushPlus、Server酱、PushMe、Gotify、ntfy，加上原有企业微信/飞书/Telegram/Bark/通用 JSON 共 11 种；邮件/短信/企业微信应用/微信公众号/WxPusher/VoceChat 等多字段渠道未收。令牌编码在渠道 URL 里，弹窗有格式提示。测试 227/227、类型检查通过、build:node 通过。曾发 v1.0.8.10（复用已删版号）但服务器本地旧 tag 冲突致拉取代码失败、自动回退；删版改发 v1.0.8.11 并给升级拉取加 `--force` 防同类冲突，随后站内升级部署。

- 2026-12-10 12:07 `ae1c3e5` — 分支一并撤回 v1.0.8.9 内容：绿字改动与 WRITEBACK-TEMPLATE.md 移除，分支树与 v1.0.8.9 tag 一致（仅本条记录除外）。线上已回退 v1.0.8.9，v1.0.8.10 Release+tag 已删。

- 2026-12-10 00:22 `b20000c` — 外部保活说明补齐：README-serv00-ct8 新增「外部保活（必配）」专节（地址 `/api/auth/me`、GET/HEAD、期望 401、每 60 秒、不带令牌）；仪表盘调度器心跳行下加同口径提示（仅 Node 版显示，靠 `/api/version` 探活区分，CF 版不显示）。类型检查通过、build:node 通过。随后发 v1.0.8.9 并站内升级部署。
- 2026-12-10 00:15 `7e29bd9` — 删除外部触发接口 `/api/trigger`（含 `SCHEDULER_MODE=cron` 外部驱动模式）：ct8 进程内每秒自驱调度，外部只需保活 ping 唤醒进程。脚本回写 `/api/report` 与 API 令牌原样保留（令牌校验中间件移至 `api-token.ts`，回写测试新增覆盖带令牌成功/无令牌 401）；API 令牌弹窗接口示例改 `/api/report`。测试 223/223、类型检查通过、build:node 通过。随后发 v1.0.8.9 并站内升级部署。
- 2026-12-10 00:08 `81ae248` — `/api/trigger` 支持 GET/HEAD（随后按上条整体删除，未发版）：外部保活监控用 HEAD 带令牌探测时此前只认 POST、鉴权过了也 404。
- 2026-12-09 17:30 `5951a12` — 心跳监控探测调度 cron 也加随机间隔：监控表单 cron 下同样出现「随机间隔 ±N 分钟」，以基准时刻为中心、前后 N 分钟内随机抽取触发探测（服务端与任务共用同一规则，推进防同一基准重复探测）；0 = 不随机，旧监控不变。新建/编辑/启停监控仍立即探测一次，之后按随机窗口推进。测试 221/221、类型检查通过、build:node 通过。随后发 v1.0.8.8 并站内升级部署。
- 2026-12-09 16:50 `d4ae685` — 定时任务 cron 表达式加随机间隔：任务表单 cron 下新增「随机间隔 ±N 分钟」（0 = 不随机，旧任务不变），以 cron 基准时刻为中心、前后 N 分钟内均匀随机触发（带秒级随机，每次重新抽取），打散固定时刻的 bot 特征；推进按实际触发时刻算下一基准，提前触发不会把同一基准重复抽一次，实际时刻严格递增不漂移。N 达到 cron 周期一半时会跳过部分轮次（每天一次配 ±60、每小时配 ±10 为宜）。监控探测不随机。测试 219/219、类型检查通过、build:node 通过。随后发 v1.0.8.7 并站内升级部署。
- 2026-12-09 16:31 `6a9190c` — install.sh 一批改动收尾发版：合并安装/卸载为 `install.sh`、默认域名按主机区分并转小写、默认 PHP 站点确认后重建 nodejs、空 nodejs 站点可直接部署；serv00 与 ct8 测试号新号路径（默认 PHP 站点 + binexec 关闭）实测均通过，冒烟 200、`/setup` 可达。站点程序 dist-node 未变，线上站不提示升级。发 v1.0.8.6。
- 2026-12-09 15:58 `6ae9065` — serv00 测试号卸载→全新安装实测通过（默认域名正确、冒烟 200、/setup 可达）；install 遇新账号自带默认 PHP 站点先让用户确认、确认后删掉重建为 nodejs，已手动创建的空 nodejs 站点（无 cronhub.db）直接部署、有数据或其他类型仍拒绝；卸载未打包时不再误报备份路径。
- 2026-12-09 15:51 `a35e98f` — serv00 测试号实测发现合并时漏掉 `REPO`/`BRANCH` 赋值（`set -u` 下直接退出），已补回；默认域名按主机区分：ct8 `$USER.ct8.pl`、serv00 `$USER.serv00.net`；账号名含大写时域名统一转小写。
- 2026-12-09 15:44 `f67a463` — `oneclick.sh` 与 `uninstall.sh` 合并为 `install.sh`（无参数全新安装，`uninstall` 子命令卸载，选项不变），删除旧两个脚本；全分支清理个人域名/账号事例（测试夹具、注释与文档改通用写法，源码仓库地址为拉取/升级必需保留）。只推分支，未发版未部署。
- 2026-12-09 15:39 `c81509b` — `uninstall.sh` 默认域名改回 `$USER.ct8.pl`，与 `oneclick.sh` 一致，不再默认某个固定域名；自定义域名仍用 `DOMAIN=` 指定。只推分支，未发版未部署。
- 2026-12-08 23:03 `2220eb2` — ct8 审查优化一批：换备份仓库时同步更新旧克隆 origin（此前备份仍推旧仓库）；首次设置加互斥并先写密钥再写密码哈希，失败不锁死；升级 apply 只认 POST 并关闭日志 fd；SQLite 加 busy_timeout/页缓存/内存临时表与有界语句缓存（synchronous 保持 FULL）；任务重新启用按任务时区算下次运行；闰日 cron 不再被可达性预检误拒；runtrack 列表缓存按账号隔离、占用查询只查候选集；监控联动抛错转 linkError 不吞通知、暂停窗口推进加乐观锁；迁移冷启动合并并发；仪表盘 latest-by-job 改逐任务索引 LIMIT、运行分页加 id 次序键；前端配置弹窗加载完才可保存、任务页上次运行改用 latest-by-job、仪表盘刷新失败保留已有数据、换仓库清旧 workflow 列表、切回前台补刷、畸形静态路径返回 400。测试 217/217、类型检查通过、build:node 通过。随后发 v1.0.8.5。
- 2026-12-08 11:15 `ec2fc31` — 检查更新少打 GitHub API：本地已是最新版只调 2 次，本地是上一版调 4 次并匹配上立即停，不再把最近 10 个发行版的树全取一遍（未认证 API 每 IP 每小时 60 次，ct8 共享出口已实测 403 限流）；限流时弹窗显示恢复时间且恢复前不再打 API；检查失败原因不再被弹窗吞掉。升级相关测试 20/20、类型检查通过、build:node 通过。随后发 v1.0.8.4。
- 2026-12-08 11:07 `fd5e03f` — 升级进度当前步骤行加百分比（如 `2/6 步，33%`），与进度条宽度同口径。类型检查通过、build:node 通过。随后发 v1.0.8.3 供实测新进度弹窗。
- 2026-12-08 11:01 `8fb7b98` — 升级弹窗只显示进度：删掉「正在升级…」与「不要关闭页面…」两行重复文案，点下升级立刻显示进度条/当前步骤/步骤清单，apply 返回后第一次进度轮询不再等 2 秒，升级全程都留给进度展示。类型检查通过、build:node 通过。随后发 v1.0.8.2。
- 2026-12-08 10:55 `cce3507` — 发行版号支持四段 `vX.Y.Z.W`（如 `v1.0.8.1`）：站内升级 tag 校验与本分支手动发版工作流同步放宽，仍只允许数字与点、非法值不拼进 bash。升级测试 52/52、类型检查通过、build:node 通过。随后发 v1.0.8.1（含按发行版 tag 拉取修复）。
- 2026-12-08 10:51 `f12932a` — 站内升级改按发行版 tag 拉取：此前检查更新按最新发行版判断，但升级脚本实际 `git fetch/reset --hard origin/serv00-ct8` 拉分支最新头，升级前分支若又更新会把未发版文件一起升上去。现在 apply 先取最新发行版 tag 并锁定（只认 `vX.Y.Z`，取不到发行版不启动升级、不建备份），升级脚本只 `git fetch --depth 1 origin tag <tag>` 后重置到 `FETCH_HEAD`；没有 `~/cronhub-src` 时 clone 该 tag。新增回归测试 3 个（非法 tag 不拼进 bash、apply 锁定 tag 不拉分支、无发行版不启动）。测试 213/213、类型检查通过、build:node 通过。只推分支，未发版未部署；线上 v1.0.8 仍是旧升级逻辑，升到含本修复的下一版后，后续升级才按 tag 拉取。
- 2026-12-08 10:14 `4bebb3a` — 修数字输入框删空变 0、再输入拼成 01（借鉴 CF 版已验证修法）：新增共享 `NumInput`，显示文本与传给表单的数值分开，删空时显示空（数值仍按旧逻辑传 0，校验/保存不变），输入 `01` 归一化为 `1`；覆盖间隔/随机间隔/兜底间隔、监控超时/失败阈值、通知自动停用阈值，清理弹窗天数同款归一化。新增回归测试 3 个。测试 210/210、类型检查通过、build:node 通过。只推分支，未发版未部署。
- 2026-12-08 05:43 `72ef0ce` — 性能优化 1–4 项（审计报告 `~/workspace/cronhub-db-audit/REPORT.md`）：① 静态资源缓存（`node/assets.ts`）：`/assets/*`（Vite 输出自带 content hash）→ `public, max-age=31536000, immutable`，回访零请求；`index.html`、`theme-init.js`、`favicon.svg` → `no-cache`（SPA 回退的 index.html 同样 no-cache），旧版 index.html 绝不被长期缓存，新版 JS 一定能拿到。② `/api/*` 动态数据一律不缓存：Node 入口统一给 `/api/*` 响应补 `no-store`（已有明确 `Cache-Control` 的不动，如公开状态页的 15 秒短缓存），仪表盘、任务、监控、运行、心跳、备份、版本与升级进度每次读到的都是最新数据。③ 检查更新加缓存/节流（`node/upgrade.ts`）：只缓存 GitHub 侧发行版数据（最新 tag + 最新 tag 的树哈希 + 发行版列表 + 各 tag 树哈希并行取），5 分钟短窗口，缓存命中时零外部调用；冷检查从最多 13 次串行调用降为 5 次；本地 version.json / 内容哈希每次实时算，不参与缓存，升级进度读进度文件实时算；失败不缓存可立即重试，升级启动时清缓存；刚发版后 5 分钟内检查可能仍显示旧发行版。④ 心跳分页 `ORDER BY id DESC` → `ORDER BY created_at DESC, id DESC`（`routes/monitors.ts:374`，与 `beats.ts` 对齐），走索引无临时排序（审计满保留期实测 4.47ms→0.13ms）；顺序与旧 `id DESC` 一致（created_at 随 id 单调，同毫秒由 id 兜底）。⑤ 监控详情合并两条 heartbeats 请求（`MonitorDetail.tsx`）：只调一次 `limit=51`，条带取前 50 reverse、表格取前 50、`hasMore = length > 50`，详情打开请求数 3→2，语义不变。新增回归测试 16 个（心跳分页 EXPLAIN 守卫 + 顺序一致性 2 个；静态缓存头 6 个；API no-store 3 个；检查更新缓存 5 个）。测试 207/207、类型检查通过、build:node 通过。未做：PRAGMA、synchronous、数据量大了再做的第 7/8 项。
- 2026-12-08 04:50 `852bb72` — 清理 CF 相关无用文件：删 `.github/workflows/deploy.yml`（CF 部署工作流，触发条件只含 main，分支上从不运行；main 那份不动）、`wrangler.jsonc`（CF Workers 配置）、`public/_headers`（CF 边缘响应头；Node 版响应头由 `src/worker.ts` 代码内设置，`build-node.sh` 原先还要特意把它从产物里删掉）；`package.json` 删 `db:init`/`db:local`/`deploy` 三个 wrangler 脚本与 `wrangler`、`@cloudflare/vite-plugin` 两个 dev 依赖（lockfile 同步清理，85 个包移除、其余包版本零变动）；`vite.config.ts` 去掉 `cloudflare()` 插件并固定输出目录为 `dist/client`（构建产物与清理前逐字节一致，40 个带哈希资源文件名全同，`dist/cronjob` 不再产出，产物里的 `.assetsignore` 随重建消失）；`migrations.ts` 一处注释里的 `db:local` 改称 Node 版删 `./cronhub.db` 重跑。保留：`src/worker.ts`（Node 入口复用其 fetch/scheduled 处理器）、`@cloudflare/workers-types`（共享代码的 D1Database/Fetcher 等全局类型所需，仅类型）、`release.yml`、README.md/WRITEBACK.md。测试 191/191、类型检查通过、build:node 通过。
- 2026-12-08 03:08 `c83711d` — 修监控新建/编辑表单“未来触发时间”预览算错：根因是 ScheduleEditor 的预览请求竞态——400ms 防抖只能取消未发出的请求，发出后无法取消；用户先把单位改成“秒”（旧规则 {value:5, unit:"s"}）再把数值改成 60 时，旧响应可能比新响应晚到并无条件覆盖预览，导致预览停在 5 秒一跳（服务端 previewRuns 本身验证无误，60 秒就是 60 秒一跳）。修法：新增 `utils/previewSeq.ts` 请求序号守卫，预览响应/报错只有最新一次请求的能写回，旧的到达即丢弃（任务与监控表单共用同一编辑器，一并修掉）。新增回归测试 10 个（守卫乱序 4 个 + previewRuns 60 秒/5 分钟/cron/随机 4 个 + 预览接口 60 秒与非法规则 2 个）。测试 191/191、类型检查通过、build:node 通过。
- 2026-12-08 02:23 `1f3180e` — 全分支审查删冗余 + 全量测试：删确认无用的导出/函数/组件与重复实现，行为不变。node/：删 `beijingIso`/`formatBackupZipName`/`beijingParts`、`D1Shim.exec()`，25 个仅本文件自用符号去 `export`，`jsonOk`/`jsonErr`/`readJsonBody` 三处合并到新建 `node/http.ts`，`isValidTimezone` 改调 `schedule.ts`，升级 bash 模板 `"totalSteps":6` 改动态，`tsconfig.json` 的 include 删不存在项并补上 `node/`（此前 typecheck 根本不检查 node/）；为此新增 dev 依赖 `@types/node` 22.20.7，并删已冗余的本地 `node-sqlite.d.ts`。src/server：删 `_resetAuthState`、`HeartbeatRow`、`ListRunsOk`、budget 3 个 getter、`password.ts` 多余 import；新建 `monitor-stats.ts` 统一三处心跳统计（列表/状态页的条件聚合与详情页原先的 8 条标量子查询），新建 `repo.ts` 统一三处仓库/workflow/ref 校验，新建 `test-db.ts` 统一三处测试适配器；通知渠道选择与收尾发送三处合并到 `notify.ts` 的 `notifyTargets`/`sendNotifications`，保留期读写与自动清理合并到 `settings.ts`，`assertChannelsExist`/`assertLinkJobsExist` 共用 `findMissingIds`，`drainBody`/`BeatRow`/`getAuthState`/`githubHeaders` 各合并一处。src/client：删 `SkeletonText`、`iconAction`、`Check` 图标、Button `ghost`、Card `interactive`、桶重导出、StatCard 多余字段、Switch/Checkbox `disabled`、ConfirmDialog `cancelText`/tone `"primary"`、一批未读类型字段与死亡 fade-in CSS；`sleep`/`fmtBackupDate`/`loadView`+`saveView`/`tzOffset` 各合并一处。文档过期修复：README.md 部署章节（oneclick 只做全新安装、不生成密码、无 BACKUP_REPO 参数，备份走站内面板）与测试计数；本文件升级轮询改为 2 秒/180 秒并注明自动回退、删旧格式恢复句；theme.ts 注释改称防闪脚本已外置到 `public/theme-init.js`。新增回归测试 13 个（详情统计、通知、仓库校验、保留期）。测试 181/181、类型检查通过、build:node 通过。
- 2026-12-08 00:34 `6c3d857` — 升级成功自动删旧备份、失败自动回退：任一步骤失败时升级脚本先自动回退（备份里的 app.js、version.json、public/、src/schema.sql 拷回站点目录，删 -wal/-shm 后重启服务，再写 failed 进度注明已回退/回退失败），失败的备份保留备查；成功后由新进程每分钟清理已完成超过 10 分钟宽限期的升级备份（失败/进行中/手动备份不动，宽限期盖住前端 180 秒轮询窗口）。数据库文件本身不覆盖（升级脚本从不写库，拷库会丢窗口内写入的数据；迁移追加式，旧代码跑在已迁移的库上没问题），与面板原有手动回滚口径一致。弹窗文案同步：成功页注明备份将自动删除，失败页不再只给手动方法。新增回归测试 5 个（回退命令、清理规则、验证失败回退端到端、成功后进度接口与清理端到端）。测试 168/168、类型检查通过。
- 2026-12-08 00:28 `0e82bed` — 修版号显示：检查接口把本地 dist-node 内容哈希与各发行版的树哈希逐个比对，匹配上就把对应发行版号（如 v1.0.1）作为“当前版本”返回，对不上才回退到 version.json 的构建 commit；升级判定本身不变（仍按最新发行版哈希比对），列表或某发行版树取不到时只回退显示、不让整个检查报错。新增回归测试 6 个（旧版/新版/无匹配/容错 + check 端到端）。测试 163/163、类型检查通过。
- 2026-12-07 23:58 `da36770` — 修两条烧 D1 额度的热查询（分支 SQLite 实现）：/beats 不再 ROW_NUMBER() 全表扫描，改逐监控走索引 LIMIT 取最新 40 条（与旧写法结果逐项比对一致）；监控列表 7 个统计子查询合并成一条条件聚合 GROUP BY（只扫 7 天窗口），last_status 改索引查找；心跳索引补 id 列 (monitor_id, created_at DESC, id DESC)（迁移 8，老库先 DROP 再建）；状态页心跳条带同源共用新取法。新增回归测试 6 个（结果一致性 + EXPLAIN QUERY PLAN 无 SCAN 守卫 + 迁移 8）。测试 157/157、类型检查通过。
- 2026-12-07 23:48 `0670509` — 站内升级加进度条与实时步骤：升级过程每 2 秒轮询进度，进度条显示已完成步数/总步数，6 步清单（备份数据库、备份站点目录、拉取代码、复制文件、重启服务、验证上线）实时显示当前步骤；成功/失败改按进度本身判定，不再拿“没有可用更新”当成功标准，修掉站上代码比最新发行版新时 120 秒超时误报失败的问题。测试 151/151、类型检查通过。
- 2026-12-07 23:27 `755b6f0` — 备份仓库 README.md 修复：四行每行末尾加两个空格（Markdown 硬换行，GitHub 渲染不再连成一行）；文件大小改用 wc -c 取 zip 精确字节数再格式化，修掉 du 量磁盘块占用导致的错值（168054 字节的 zip 曾被报成 512B）。测试 139/139、类型检查通过。
- 2026-12-07 22:55 `a99d673` — 去掉旧格式备份支持，只用 zip：列表与恢复不再有旧格式兜底项，传 legacy 恢复报 400；备份仓库地址的事例不再用真实仓库名，统一写“账号/仓库”；自迁移修复：settings/config 里没配仓库时，从旧 ~/backup.sh 里提取仓库地址再重生成（22:20/22:22 两次备份仍跑旧脚本的原因，旧站 config 里没有 BACKUP_REPO）；每次备份成功后仓库 README.md 随 zip 在同一次提交里更新（最新备份文件名、北京时间、真实大小）。测试 139/139、类型检查通过。
- 2026-12-07 22:28 `0e64cfd` — 备份仓库地址支持简写：面板「备份仓库」与 `/setup` 恢复都可直接填 `账号/仓库`，内部归一化成 SSH 地址再用；完整 SSH 与 HTTPS 写法继续保留，已保存的完整地址配置不受影响。简写校验与完整写法同款字符规则，拒绝空段、前导/尾随斜杠、空格、`..` 与带主机头的地址。前端提示与占位改成简写优先。测试 139/139、类型检查通过。
- 2026-12-07 22:07 `81c7769` — 备份支持分支选择：面板「备份仓库」与 `/setup` 恢复都可填分支（留空用仓库默认分支）；填了分支就备份到该分支，远端还没有时自动新建（clone -b 失败则 clone 默认分支再建分支），恢复列表与恢复都按该分支；每分支各留最新 5 个 zip。分支名校验（字母、数字、. _ / -，不能以 / 开头或结尾、不能含 ..）。默认行为不变，不填分支就是原来的默认分支；升级后第一次备份自动按新模板生效，不用重新保存设置。测试 137/137、类型检查通过；本地冒烟验证了设置→登录→保存分支→非法分支 400→恢复列表全流程。
- 2026-12-07 21:24 `edc7c5f` — 备份改 zip 格式：每次备份生成单个 `Cronhub-<北京时间>.zip`（根目录只有 cronhub.db 与 config.json，zip -j 优先、没有则 python3 zipfile，都没有就明确失败；文件名和提交时间都是北京时间）；仓库只留最新 5 个 zip，更旧的与旧格式散文件在同一次备份 commit 里删掉（不改历史）。恢复改为按文件名选（zip / 旧格式兜底 / 本地 tar 包），全新部署 `/setup` 也能拉取列表选备份恢复；升级后第一次备份自动切新格式，不用重新保存设置。测试 117/117、类型检查通过；本地冒烟验证了设置→登录→备份列表全流程。
- 2026-12-07 20:50 `7bb797b`（main） — 手动发版工作流同时放了一份到 main（只有这一个文件，CF 代码没动），Actions 网页可点：Actions → Release（手动）→ Run workflow，填 tag 即可；分支选 main 或 serv00-ct8 都行，发行版永远建在 serv00-ct8 上。注意：推 main 触发了一次 deploy.yml 的 CF 部署（代码没变，只是重部署一次）。
- 2026-12-07 20:44 `d8565ca` — 新增手动发版工作流 `.github/workflows/release.yml`：仅 `workflow_dispatch`，只能手动触发；输入发行版号（vX.Y.Z）与发行说明（留空自动生成），在 `serv00-ct8` 分支头上创建 GitHub Release。Actions 网页只列默认分支的工作流，分支上的这个看不到，触发走 API（助手侧已加 `dispatch-workflow` 命令）。
- 2026-12-07 20:28 `0a1ad6a` — 安装脚本只留全新安装与卸载，备份/升级/恢复移出脚本：`oneclick.sh` 删 `install`/`upgrade`/`auto` 模式与 `BACKUP_REPO` 配置（无参数即安装，站点已存在拒绝；不再生成管理员密码与 `~/cronhub_admin_password.txt`），`restore.sh` 删除；站内热升级改内置步骤（git 拉取分支 + 拷程序文件 + 重启，不再调 `oneclick.sh upgrade`）。新增首次访问设置（`/setup`：设置新密码，或填仓库拉取备份恢复；未设置前登录一律拒绝）与站内「备份与恢复」面板（定时备份改内置定时、每天只一次、手动不占名额；恢复列出仓库最近 10 次与本地 tar 包，恢复前打回滚包）。测试 103/103、类型检查通过；本地冒烟验证了设置→登录→备份状态全流程，桩模拟验证了安装/拒绝覆盖/卸载。旧「本机备份」任务（派发 GitHub workflow 那条）请在验证新定时备份跑通后自行停用/删除。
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
