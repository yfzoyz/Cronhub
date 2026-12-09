# GitHub Actions 定时触发中心

定时任务服务：配置 GitHub 账号与任务规则，按计划自动触发目标仓库的 GitHub Actions workflow。本分支（`serv00-ct8`）是普通 Node + SQLite 运行时，面向 serv00 / ct8.pl 等共享主机；服务端代码与 main 分支的 Cloudflare Workers 版共用，只换运行时绑定，功能完全一致。Workers 版部署见 main 分支 README。

## 功能

- **定时任务**：cron（可指定时区）/ 固定间隔 / 随机间隔 / 脚本回写四种调度规则，支持 `workflow_dispatch` 与 `repository_dispatch` 两种触发方式，可随时启停
- **workflow 结果追踪**：自动轮询 GitHub Runs API 回填真实执行结论；触发失败与执行失败分别告警和统计
- **失败告警与自动停用**：企业微信 / 飞书 / Telegram / Bark / 通用 JSON 渠道，任务可自选推送路径；连续失败自动停用
- **多账号管理**：多个 GitHub 账号的 PAT，AES-GCM 加密存储，支持在线验证
- **心跳监控**：周期性探测公网 HTTP(S) 地址（浏览器 UA 模拟真实访问、期望状态码、关键词断言），离线 / 恢复推送告警并可联动触发任务或访问外部触发 URL；探测调度支持固定/随机间隔与 cron（每周一、每月 1 号等）
- **外部触发与脚本回写**：API 令牌 + `POST /api/trigger` 驱动调度、`POST /api/report` 回写精确下次运行时间（见 [WRITEBACK.md](WRITEBACK.md)），与进程内调度并存
- **公开状态页**：自定义路径免登录展示监控状态、心跳条带与在线率（不可被 iframe 嵌入，见下文）
- **Web 管理页**：单密码登录（会话 7 天，改密后旧会话失效），页面内改密，仪表盘总览

## 部署（serv00 / ct8.pl）

服务端代码零改动，只换运行时绑定：D1 → `node:sqlite` 垫片（`node/d1shim.ts`）、ASSETS → 本地文件、Ratelimit → 进程内计数、Cron Trigger → 进程内精确调度（`SCHEDULER_MODE=interval` 默认：每秒查最近到期时间、到点即跑，秒级精度；`cron` 模式则由外部 crontab `POST /api/trigger` 驱动）、Secrets → 环境变量或站点目录 `config.json`（chmod 600）。

一键部署（在 ct8/serv00 SSH 终端，脚本自己从本分支拉预构建文件 `dist-node/`，服务器上不用构建）：

```bash
curl -O https://raw.githubusercontent.com/yfzoyz/Cronhub/serv00-ct8/install.sh
bash install.sh
# 可选：DOMAIN=xxx 指定域名（默认 ct8: $USER.ct8.pl，serv00: $USER.serv00.net）
```

脚本会选带 `node:sqlite` 的 node（26/24 优先，22 用 `--experimental-sqlite` 包装器兜底）、建 Node.js 类型站点（Passenger）、生成 `config.json`、静态文件 a+rX、重启冒烟；只做全新安装与卸载（`bash install.sh uninstall`），站点已存在时拒绝覆盖（要重装先卸载），不生成管理员密码、不写密码文件（安装后首次访问 `/setup` 设置密码），升级走站内「检查更新」。已有配置不覆盖。

改代码后刷新预构建产物：本地 `npm run build:node`（产出 `dist-node/app.js` + `dist-node/public/`）并提交到本分支。细节与注意事项见 [README-serv00-ct8.md](README-serv00-ct8.md)。

数据备份（可选）：站内「备份与恢复」面板配置备份仓库（deploy key 认证，仓库地址可填简写 `账号/仓库`、可填分支，留空用默认分支），每次备份生成单个 `Cronhub-<北京时间>.zip`（根目录只有 `cronhub.db` 与 `config.json`），每分支只留最新 5 个；定时备份由站内定时每天一次，手动备份与令牌备份（`POST /api/backup`，`Authorization: Bearer <BACKUP_TOKEN>`）不占名额。触发不用主机 crontab：外部定时任务（GitHub Actions 定时 workflow / 外部 cron 服务）每日访问备份接口即可。注意 `config.json` 含加密密钥与管理员密码，请用私库并只授权 deploy key。细节见 [README-serv00-ct8.md](README-serv00-ct8.md) 的「备份与恢复」一节。

## 使用说明

1. 用 `ADMIN_PASSWORD` 登录管理页，「账号」页添加 GitHub 账号与 PAT 并验证。
2. 「任务」页配置触发方式与调度规则；「运行记录」页查看触发详情与 workflow 执行结果。调度规则选「脚本回写」的任务按 [WRITEBACK.md](WRITEBACK.md) 对接（每个任务需先手动触发一次播种）。
3. 修改密码：账户菜单 →「修改密码」（新密码 8–100 位、不能与当前密码相同），页面内密码优先于 `ADMIN_PASSWORD`。改密成功后当前会话立即失效并跳回登录页，旧会话全部作废；从旧版升级到当前版本时存量会话也会一次性失效、需重新登录（预期行为）。忘记密码时删除库中的哈希即可恢复：

   ```bash
   node26 -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('cronhub.db').exec(\"DELETE FROM settings WHERE key='admin_password_hash'\")"
   ```

### PAT 权限要求

| 类型 | 权限 |
|---|---|
| classic | `repo` scope |
| fine-grained | Repository permissions 中 **Actions** 与 **Contents** 均设 **Read and write** |

### 触发方式

**workflow_dispatch**——需要指定分支或传参时使用：

```yaml
on:
  workflow_dispatch:
    inputs:
      environment:
        required: false
        default: dev
```

任务字段：仓库（owner/repo）、workflow 文件名、分支 ref、inputs JSON（读取 `github.event.inputs`）。

**repository_dispatch**——按事件类型与 JSON 参数触发：

```yaml
on:
  repository_dispatch:
    types: [cron-trigger]
```

任务字段：仓库、event_type（与 `types` 完全一致且大小写敏感）、inputs JSON（作为 `client_payload` 传入，读取 `github.event.client_payload`）。

| | workflow_dispatch | repository_dispatch |
|---|---|---|
| 运行分支 | 可指定任意分支 | 固定默认分支 |
| 传参 | `github.event.inputs` | `github.event.client_payload` |

被触发的 workflow 文件必须存在于目标仓库默认分支。故障排查：404 = 仓库 / workflow 不存在或 PAT 无权限；422 = ref 不存在或缺少触发器声明；403 = PAT 权限不足。

### 通知渠道与自动停用

账户菜单 →「通知设置」：添加渠道（企业微信群机器人 / 飞书 / Telegram / Bark / 通用 JSON，Webhook 地址明文可编辑，可单独「测试」）；设置连续失败自动停用阈值（0 = 不停用）。

- 任务表单的「失败通知」默认关闭，打开后可多选推送目标，不同任务可发往不同渠道组合；PAT 失效属于账号级事件，推送全部渠道。
- 通用 JSON 渠道 POST `{"event","title","body"}`，`event` 取值 `job_failed` / `job_auto_paused` / `account_invalid` / `workflow_failed` / `monitor_down` / `monitor_up` / `test`（联动触发失败复用 `job_failed`）。
- 连续失败只统计定时调度（手动触发失败当场可见，不计入）；手动启停清零计数。任务失败推送、成功不推送；删除渠道后引用它的任务自动停止推送。
- Webhook 地址必须是公网 `https://` 地址：内网 IP、`localhost`、云元数据地址、内嵌用户名密码的 URL 会被拦截（保存时提示「URL 不能指向内网地址」），发送前还会复验一次。

### 通知消息模板

文案由 `src/server/notify.ts` 统一构造，单行版式 `[对象名] [emoji 状态] 原因`，emoji：🔴 离线、✅ 恢复、❌ 失败、⛔ 自动停用、🔑 PAT 失效、🔔 测试。

| 事件 | 触发时机 | 消息 |
|---|---|---|
| `job_failed` | 定时触发失败且未达停用阈值 | `[{任务名}] [❌ 触发失败] {错误信息}` |
| `job_auto_paused` | 连续失败达到阈值被自动停用 | `[{任务名}] [⛔ 已自动停用] {最近错误}` |
| `workflow_failed` | dispatch 成功但 conclusion 非 success | `[{任务名}] [❌ 执行失败] {conclusion}`，run 链接另起一行 |
| `account_invalid` | PAT 触发 401（按账号去重） | `[{账号名}] [🔑 PAT 已失效] 请到「账号」页更新令牌` |
| `monitor_down` | 判定离线的当轮 | `[{监控名}] [🔴 离线] {错误信息}`，联动时追加 `已联动触发「{任务名}」` / `已访问触发URL {地址}` |
| `monitor_up` | 离线中的监控恢复 | `[{监控名}] [✅ 恢复] HTTP {状态码} · {ms}ms`，联动追加同上 |
| `test` | 渠道连通性测试 | `[{渠道名}] [🔔 连通正常]` |

企业微信首行加粗；Telegram 走 HTML 转义；飞书 / Bark / 通用 JSON 为纯文本透传。

### 心跳监控与任务联动

- **探测**：按调度规则发起 GET/HEAD，默认浏览器 UA，可自定义请求头；期望状态码（默认 200-299，支持多码与区间）+ 关键词断言（仅 GET，读取上限 1MB）。
- **地址限制**：只允许公网 http/https 地址。内网 IP（含 IPv4-mapped / NAT64 嵌入形式）、`localhost`、`.local` / `.internal` 主机名、云元数据地址、内嵌用户名密码的 URL 一律拒绝（提示「URL 不能指向内网地址」）；自定义请求头不能覆盖 `Host`、`Content-Length`、`X-Forwarded-*`、`cf-*` 等危险头；重定向逐跳复验，跨域跳转会剥离 `Authorization` / `Cookie`。域名解析到私网（DNS rebinding）无法预解析，不在拦截范围。
- **状态机**：连续失败达阈值（默认 1）判离线，成功即恢复并清零；仅状态切换的当轮推送与联动，不重复发送。
- **任务联动**：可为监控配置「离线时触发」/「恢复时触发」的任务，像手动触发一样记录运行并追踪结果；删除任务后引用自动置空。
- **URL 触发**：可为监控配置「离线时访问 URL」/「恢复时访问 URL」，状态切换瞬间 GET 访问一次（如 `https://example.com/restart?pwd=xxx&account=yyy`），与任务联动并行、互不影响。只允许公网 http(s)（含重定向逐跳复验，防跳内网），10 秒超时，最终状态码 200-399 算成功；通知里只显示不带参数的地址，URL 本身明文存库（与通知 Webhook 同口径），公开状态页不返回。
- **启用与联动显示**：监控列表/卡片上有「启用监控」开关，编辑表单里也有；停用的监控不探测、不告警。卡片的联动行同时显示任务联动与 URL 触发，URL 触发只显示「访问 URL」四个字，脱敏后的地址（域名 + 路径，不带参数）放在悬停标题里，完整 URL（含密码参数）不直接显示。
- **调度**：与任务共用调度规则——固定间隔（分钟/小时/天/秒）、随机间隔、cron 表达式；cron 按监控时区算墙上时间，如 `15 4 * * 1` 每周一 04:15、`15 4 1 * *` 每月 1 号 04:15；每 15 天用固定间隔 15 天。旧监控按原间隔自动迁移为固定间隔，探测节律不变；调度损坏时下次探测推迟 30 分钟降温，不热循环。
- **暂停时段**：每日 HH:MM-HH:MM 窗口（可跨天、自定义时区）内跳过探测，不产生心跳 / 告警 / 联动。
- **粒度与保留期**：进程内每秒扫描，探测间隔最小 1 秒；心跳默认保留 30 天（监控页「清理心跳」可调）。手动「立即检测」记录心跳并可恢复 up，但不参与离线判定。

### 外部触发与调度来源

账户菜单 →「API 令牌」创建令牌（明文只展示一次），外部系统调用：

```bash
curl -X POST https://<你的域名>/api/trigger \
  -H "Authorization: Bearer chb_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

每次执行一轮完整调度（到期任务 + 到期监控），返回 `{ triggered, failed, probed, down }`，并刷新调度器心跳。

脚本回写任务在 workflow 结束后用同一令牌回写精确下次运行时间（完整对接见 [WRITEBACK.md](WRITEBACK.md)）：

```bash
curl -X POST https://<你的域名>/api/report \
  -H "Authorization: Bearer chb_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"repo":"owner/repo","workflow":"run.yml","next_run_utc":"2026-12-06T04:15:00Z"}'
```

只有调度类型为「脚本回写」的任务接受回写；过去的时间钳制到 now+5 分钟，超过 366 天拒绝。调度来源三种形态：

| 形态 | 配置 |
|---|---|
| 进程内驱动（默认） | `SCHEDULER_MODE=interval`：进程每秒查最近到期时间、到点即跑（秒级精度），60 秒保底一轮；保活走外部监控每分钟访问 `/api/auth/me`（期望 401）防 Passenger 空闲回收，不用主机 crontab |
| 外部驱动 | `config.json` 设 `SCHEDULER_MODE=cron`，由外部定时任务每分钟调用本接口 |
| 两者并存 | 任务按 `next_run_at` 乐观锁认领，重复唤醒只空跑 |

限频（配额均为 5 次/60 秒，进程内计数）：登录按 IP 计数（成功也计数，限流在验密之前）；`/api/trigger` 认证前按 IP、认证后全局各一层；`/api/report` 按 IP 独立计数（与 trigger 互不抢配额），同一出口 IP 一分钟内回写超过 5 次会返回 429。令牌明文只在创建时展示一次，库里只存 SHA-256 哈希（列表只显示前缀）；令牌可随时撤销，撤销即 401。

### 公开状态页

监控页「状态页」按钮配置：启用开关、自定义路径（`/status/<slug>`）、标题、勾选公开的监控（≤20 个，仅启用中的，停用自动隐藏）。访客免登录访问，页面 30 秒自动刷新；展示名称、状态、心跳条带、24h 在线率与平均延迟，地址与错误详情不公开。状态页只能直接链接打开，不能被其他网站用 iframe 嵌入（全站 `frame-ancestors 'none'` + `X-Frame-Options: DENY`）。

### 其他

- cron 默认按 UTC；任务可指定生效时区（IANA 名称），按该时区墙上时间触发与展示。
- 调度器进程内秒级扫描（60 秒保底一轮）。漏跑任务只补发一次，不逐轮追赶积压。
- 编辑任务会按新规则重算下次运行时间；「脚本回写」任务编辑后下次运行会重置为兜底占位时间，需重新手动触发一次播种（或等下一次回写覆盖）。
- 「脚本回写」任务在列表/卡片上的调度行按 `next_run_at` 合成 cron 格式展示，如 `cron 15 4 * * * · UTC`，「下次运行」同样按 UTC 显示；尚未回写过显示 `脚本回写 · UTC`。表达式仅作展示，实际触发仍按 `next_run_at`。
- **停用沉底**：任务与监控列表都按「启用在前、停用在后」排序，组内按新建在前；点启用开关后立即沉底/上浮，监控的状态筛选结果内部同样排序。列表里的长链接截断显示省略号，悬停看完整地址。
- 每次唤醒的外部请求（fetch）总量封顶 40 次：预算耗尽时未派发的到期任务保持到期、留到下一轮，不记失败；探测与通知同理跳过本轮。
- 全站安全响应头（CSP `script-src 'self'`、HSTS、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY` 等）覆盖 HTML、静态资源与 API。
- API 约定：请求体必须是 JSON 对象，否则 400「请求体必须是 JSON 对象」；路径里的 id 必须是正整数，否则 400；清理接口（运行记录 / 心跳）的 `days` 显式给出时必须是 1–3650 的整数（传 `{}` 用默认保留期：运行记录 90 天、心跳 30 天；完全无 body 的 POST 返回 400）。

## 本地开发与测试

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest（181 项：会话验签 / SSRF / 请求体校验 / DST / 脚本回写调度 / 监控 URL 触发 / 监控日历调度 / 停用沉底 / 热查询回归 / 升级回退 / 备份恢复 / 通知渠道选择 / 保留期）
npm run build       # vite build，产物在 dist/client（含 _headers、theme-init.js）
npm run build:node  # serv00/ct8 预构建：dist-node/app.js + dist-node/public/
```

Node 版本地运行（需 Node ≥22.5 的 `node:sqlite`，24/26 免 flag）：

```bash
npm run build:node
ADMIN_PASSWORD=test TOKEN_ENC_KEY=$(openssl rand -hex 32) node dist-node/app.js
# 数据文件默认 ./cronhub.db；SCHEDULER_MODE=interval 时进程内秒级自驱
```

## 更新记录

接手（2026-12-03）以来的每次修改，最新在前，时间均为北京时间：

- 2026-12-07 17:11 `8f7dd7d` — 监控列表长链接无限展开修复：列表里那行 URL 从行内元素改为块级截断，长链接显示省略号、悬停看完整地址；卡片与详情页本来就正常，不用改。
- 2026-12-07 17:02 `68a3078` — 停用沉底：任务与监控列表按「启用在前、停用在后」排序，组内新建在前；点启用开关后立即沉底/上浮。
- 2026-12-07 16:36 `6fc50b4` — 监控日历式调度：监控调度从固定间隔升级为与任务共用的调度规则（固定/随机间隔 + cron），如每周一、每月 1 号、每 15 天；迁移 7 增加 `schedule_json`，旧监控按原间隔自动迁移，探测节律不变；cron 按监控时区算墙上时间。
- 2026-12-05 02:44 `3779a9b` — 脚本回写任务的调度描述统一为合成 cron 格式 `cron 分 时 * * * · UTC`（三选一选定）。
- 2026-12-05 02:40 `465f045` — 脚本回写任务的描述与下次运行改为 UTC 显示。
- 2026-12-05 02:38 `30defcb` — 脚本回写任务的描述改为实际回写时刻 + 时区。
- 2026-12-05 02:35 `221b3a4` — 脚本回写任务的描述去掉兜底小时括号，只留「脚本回写」。
- 2026-12-05 02:22 `4df84b1` — 监控卡片联动行：任务联动与 URL 触发并列显示，URL 触发只写「访问 URL」，脱敏地址放悬停标题。
- 2026-12-05 02:05 `c68827b` — 监控编辑表单加「启用监控」开关。
- 2026-12-05 01:43 `1335e095` — 监控 URL 触发：离线/恢复时 GET 访问外部 URL（10 秒超时、重定向逐跳复验、通知只显示脱敏地址）。
- 2026-12-04 21:04 `340e183` — 文档更新（README 功能/用法、WRITEBACK）。
- 2026-12-04 约 20:22 `97746ea` — 安全响应头补到边缘层（`public/_headers` 覆盖 HTML/静态资源），`api.ts` 修正，弹窗 ErrorBoundary 拆分。
- 2026-12-04 约 20:06 `8d8010e0` — Worker 加安全响应头，内联主题脚本外置到 `public/theme-init.js`。
- 2026-12-04 约 19:50 `75463255` — 前端小修：变更后清空进行中的 GET 缓存，加 ErrorBoundary。
- 2026-12-04 19:40 `bb48f64` — 第三轮：中危项（JSON 统一解析、`:id` 校验、清理接口校验）+ 性能（状态页 61→3 查询等）+ 前端优化（懒加载、GET 去重等）。
- 2026-12-04 18:54 `ef9f346` — 第二轮：SSRF 绕过修复（IPv4-mapped IPv6、尾点域名等）、跨域重定向剥离敏感头、子请求预算 40、runtrack 竞态修复。
- 2026-12-04 17:55 `5c5196b` — 第一轮：严重+高危修复（会话 HMAC 改签 epoch+exp、SSRF 公网校验、登录限流前置、GitHub URL 校验等），部署后旧会话失效、需重新登录。
- 2026-12-04 17:28 — 接手审查：对原始版本 `e26873e` 的安全与可靠性审查（会话、SSRF、配额、竞态、性能等），审查结论见当时的审查记录。
- 2026-12-03 23:31 — 脚本回写功能上线：新增「脚本回写」调度类型 + `POST /api/report`，workflow 侧零改动、yml 里 grep `NEXT_RUN_UTC=` 回写；Hax F1 端到端验证通过。

## 技术栈

Hono · React 18 · Vite · Tailwind CSS v4 · @hono/node-server · node:sqlite · esbuild · Vitest（服务端代码与 main 分支 Workers 版共用，运行时绑定在 `node/` 适配层）

## 许可证

[MIT](LICENSE)
