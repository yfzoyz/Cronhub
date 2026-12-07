# Cronhub 脚本回写精确下次运行时间

在 Cronhub（GitHub Actions 调度平台，本分支为 serv00/ct8 Node + SQLite 运行时）上新增的「脚本回写」调度类型：
被触发的 workflow 运行结束后，把脚本算出的精确下次运行时间回写给调度器，覆盖兜底占位时间。


## 改动清单

| 文件 | 改动 |
|---|---|
| `src/server/schedule.ts` | 新增调度类型 `script`，含 `fallback_hours`（默认 24，范围 1–720）。调度器派发时先写 `now + fallback_hours` 占位；原认领/乐观锁逻辑不变 |
| `src/server/routes/report.ts` | 新增 `POST /api/report` 回写接口（复用现有 API 令牌鉴权 `requireApiToken`） |
| `src/worker.ts` | 挂载 `/api/report` 路由 |
| `src/client/types.ts` | Schedule 类型增加 `script` / `fallback_hours` |
| `src/client/pages/Jobs/schedule.ts` | 规则描述增加 script 分支；脚本任务描述按实际回写时间合成 cron 格式（UTC）展示，如 `cron 15 4 * * * · UTC`，未回写过显示 `脚本回写 · UTC`（2026-12-05，`3779a9b`） |
| `src/client/pages/Jobs/ScheduleEditor.tsx` | 新增第三个调度页签「脚本回写」+ 兜底间隔输入 |
| `src/server/schedule.script.test.ts` | 新增 5 项单元测试 |

无数据库结构变更（`schedule_json` 为 TEXT，`next_run_at` 为 epoch 毫秒），已有库直接升级。

后续加固（2026-12-04，行为口径见下文）：回写接口与全站统一请求体校验（`src/server/body.ts`，非 JSON 对象返回 400）；定位字段 `repo` / `workflow` / `platform` 增加格式校验（拒绝 `.` / `..` 段与 `?#`，拼 GitHub URL 前逐段编码）；限流按调用方拆桶（`report:<IP>` 与 `trigger:<IP>` 独立计数）。

## 回写接口 POST /api/report

鉴权：`Authorization: Bearer <Cronhub API 令牌>`（账户菜单 → API 令牌创建，明文只展示一次）。

请求体（JSON）：

- 任务定位（三选一）：
  - `job_id`：数字任务 ID
  - `repo` + `workflow`：`"owner/repo"` + workflow 文件名（如 `hax_f1.yml`）
  - `platform` + `account`：如 `"hax"` + `"F1"`，等价 workflow=`hax_f1.yml`（repo 可选）
- 时间（二选一）：
  - `next_run_utc`：ISO 字符串，如 `"2026-12-06T04:15:00Z"`
  - `next_run_at`：毫秒 epoch

语义与校验：

- 请求体必须是 JSON 对象，否则 400「请求体必须是 JSON 对象」（`null`、数组、坏 JSON 同样 400，不会 500）
- 只有调度类型为 `script` 的任务接受回写，其余返回 400
- 已过去的时间钳制到 now+5 分钟（防脚本反复回写过去时间形成热循环）
- 超过 366 天拒绝
- 定位字段有格式校验：`repo` 须为 `owner/repo`，`workflow` / `platform` 不得含 `.` / `..` 段或 `?#`，不合规返回 400
- 表单下拉创建的任务在库里存的是 workflow 的 GitHub **数字 ID** 而非文件名：按文件名未命中时，接口会用该仓库任务的 PAT 向 GitHub 反查数字 ID 再匹配（请求需带 `repo`）
- 限流：按出口 IP 5 次/60 秒（与 `/api/trigger` 独立计数）；同一 runner 出口一分钟内回写超过 5 个 workflow 会返回 429，错峰或等下一分钟重试即可
- 成功返回 `{"ok":true,"data":{"job_id":<id>,"next_run_at":<ms>}}`；无令牌 / 错令牌返回 401，未找到任务返回 404

## workflow 侧对接（脚本零改动）

续期脚本本身不动，只要求它在日志里打印一行 `NEXT_RUN_UTC=<ISO 时间>`。
workflow 里在执行步骤之后加一个回写步骤（全自动，不写死仓库/账号，10 个 yml 通用）：

```yaml
      - name: 回写 Cronhub 下次运行时间
        if: always() && steps.check_acc.outputs.has_acc == 'true'
        env:
          CF_WORKER_URL: ${{ secrets.CF_WORKER_URL }}
          CF_WORKER_TOKEN: ${{ secrets.CF_WORKER_TOKEN }}
        run: |
          if [ ! -f output.log ]; then
            echo "未找到 output.log，跳过回写"
            exit 0
          fi
          NEXT_RUN_UTC=$(grep -oP 'NEXT_RUN_UTC=\K.*' output.log | tail -1)
          if [ -z "$NEXT_RUN_UTC" ]; then
            echo "未检测到 NEXT_RUN_UTC，跳过回写"
            exit 0
          fi
          WF_FILE=$(basename "$(echo "${{ github.workflow_ref }}" | cut -d@ -f1)")
          echo "回写下次运行时间 (UTC): $NEXT_RUN_UTC (workflow: $WF_FILE)"
          curl -sS -X POST "$CF_WORKER_URL/report" \
            -H "Authorization: Bearer $CF_WORKER_TOKEN" \
            -H "Content-Type: application/json" \
            -d "{\"repo\":\"${{ github.repository }}\",\"workflow\":\"$WF_FILE\",\"next_run_utc\":\"$NEXT_RUN_UTC\"}" \
            --max-time 15 || echo "⚠️ 回写失败（不影响本次续期）"
```

注意 `workflow_ref` 形如 `owner/repo/.github/workflows/hax_f1.yml@refs/heads/main`，
必须先 `cut -d@` 再 `basename`，顺序反了会取到 `main`。

同时删掉 yml 里原有的 `schedule` 触发和自更新 cron 的步骤，避免与 Cronhub 双触发。

GitHub Secrets（workflow 所在仓库）：

- `CF_WORKER_URL` = `https://<Cronhub 域名>/api`（末尾不加斜杠；Node 版部署同理，secret 名沿用不改）
- `CF_WORKER_TOKEN` = Cronhub API 令牌字符串本身

注：`cronjob.loc.cc` 与 `cronjob.vipoyz.workers.dev` 是同一个 Worker（2026-12-06 实测两域名 `/api/auth/me` 均返回一致的 401），`CF_WORKER_URL` 指任一域名均可。

## Cronhub 侧配置

1. 账户页添加 GitHub PAT（需能触发目标仓库 workflow：classic 勾 `repo`，或 fine-grained 给 Actions + Contents 读写）
2. 每个 workflow 建一个任务：触发方式 `workflow_dispatch`，调度规则选「脚本回写」
   - 兜底间隔：脚本回写缺失时的保险值。每日续期类任务建议 12 小时，几天一续的 24 小时即可
   - 建议打开「失败通知」并配通知渠道（触发失败/PAT 失效时脚本不会跑，靠这个告警补位）
3. 每个任务手动触发一次播种：脚本回写后，任务的下次运行时间即由脚本接管
   - 注意：之后在管理页**编辑**该任务会把下次运行重置为兜底占位时间（`now + fallback_hours`），精确时间被覆盖；编辑后需重新手动触发一次播种，或等下一次脚本回写覆盖回来

## 验证记录

- 2026-12-03：typecheck、build 通过，新增 5 项 vitest 全过
- 2026-12-03 23:31 CST：Hax F1 端到端验证通过——续期成功后回写返回 `{"ok":true}`，
  Cronhub 下次运行与脚本 `NEXT_RUN_UTC` 一致（2026-12-06 04:15 UTC）
- 2026-12-04：全站加固后回归——`npm run typecheck` 通过、vitest 31/31（会话验签 / SSRF / 请求体校验 / DST / 脚本回写调度）、`npm run build` 通过；本地 `wrangler dev --local` + 本地 D1 全功能联调通过（按 `job_id` 与 `repo`+`workflow` 两种定位回写均更新 `next_run_at`，错令牌 401，非 script 任务拒绝回写），线上未受影响
- 2026-12-05：监控 URL 触发上线（`1335e095`，部署后线上 chunk 哈希与本地构建一致）；脚本任务描述统一为合成 cron 格式（`3779a9b`，Tanaka 三选一选定）；vitest 40/40；线上 `/login` 200、`/api/auth/me` 401
- 2026-12-06 13:30 复查：Hax F1/F2 当天均未运行（GitHub 与 Cronhub 运行记录均无当日记录）；Cronhub 下次运行显示 12-08 12:15/12:30 CST，为 12-05 手动运行回写的精确时间（非兜底占位），回写链路正常；下次复查 12-08 13:30
- 2026-12-07：监控日历式调度上线（`6fc50b4`，迁移 7 增加 `schedule_json`，旧监控按原间隔自动转为固定间隔；cron + 固定间隔，cron 按监控时区算墙上时间）；vitest 54/54；部署成功（run `47781599916`），线上 `/login` 200、`/api/auth/me` 401，主 chunk 与本地构建一致
- 2026-12-07：停用沉底上线（`68a3078`，任务与监控列表按「启用在前、停用在后」排序，点启用开关立即沉底/上浮；备份分支 `backup/6fc50b4-20261207`）；vitest 60/60；部署成功（run `47785492052`），线上 `/login` 200、`/api/auth/me` 401，主 chunk 与本地构建一致
- 2026-12-07：监控列表长链接修复（`8f7dd7d`，列表行 URL 从行内元素改为块级截断，悬停看完整地址；卡片/详情页本来就正常；备份分支 `backup/68a3078-20261207`）；vitest 60/60；部署成功（run `47787266748`），线上 `/login` 200、`/api/auth/me` 401，主 chunk 与本地构建一致
