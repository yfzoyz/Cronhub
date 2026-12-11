# Cronhub 脚本回写精确下次运行时间

在 Cronhub（GitHub Actions 调度平台，本分支为 serv00/ct8 Node + SQLite 运行时）上新增的「脚本回写」调度类型：
被触发的 workflow 运行结束后，把脚本算出的精确下次运行时间回写给调度器，覆盖兜底占位时间。

## 回写接口 POST /api/report

鉴权：链接带 `?token=<Cronhub API 令牌>`（账户菜单 → API 令牌创建，明文只展示一次）；也兼容 `Authorization: Bearer <令牌>` 请求头。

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
- 限流：按出口 IP 5 次/60 秒；同一 runner 出口一分钟内回写超过 5 个 workflow 会返回 429，错峰或等下一分钟重试即可
- 成功返回 `{"ok":true,"data":{"job_id":<id>,"next_run_at":<ms>}}`；无令牌 / 错令牌返回 401，未找到任务返回 404

## workflow 侧对接（脚本零改动）

续期脚本本身不动，只要求它在日志里打印一行 `NEXT_RUN_UTC=<ISO 时间>`。
workflow 里在执行步骤之后加一个回写步骤（全自动，不写死仓库/账号，10 个 yml 通用）：

```yaml
      - name: 回写 Cronhub 下次运行时间
        if: always() && steps.check_acc.outputs.has_acc == 'true'
        env:
          CRONJOB_REPORT: ${{ secrets.CRONJOB_REPORT }}
        run: |
          if [ ! -f output.log ]; then
            echo "::warning title=回写 Cronhub 失败::未找到 output.log，下次运行将按兜底间隔触发"
            exit 0
          fi
          NEXT_RUN_UTC=$(grep -oP 'NEXT_RUN_UTC=\K.*' output.log | tail -1)
          if [ -z "$NEXT_RUN_UTC" ]; then
            echo "::warning title=回写 Cronhub 失败::脚本未打印 NEXT_RUN_UTC，下次运行将按兜底间隔触发"
            exit 0
          fi
          WF_FILE=$(basename "$(echo "${{ github.workflow_ref }}" | cut -d@ -f1)")
          echo "回写下次运行时间 (UTC): $NEXT_RUN_UTC (workflow: $WF_FILE)"
          if ! RESP=$(curl -sS -X POST "$CRONJOB_REPORT" \
            -H "Content-Type: application/json" \
            -d "{\"repo\":\"${{ github.repository }}\",\"workflow\":\"$WF_FILE\",\"next_run_utc\":\"$NEXT_RUN_UTC\"}" \
            --max-time 15); then
            echo "::warning title=回写 Cronhub 失败::请求发不出去（网络/超时），下次运行将按兜底间隔触发"
            exit 0
          fi
          echo "$RESP"
          case "$RESP" in
            *'"ok":true'*) ;;
            *) echo "::warning title=回写 Cronhub 失败::服务端未确认成功：$RESP（下次运行将按兜底间隔触发）" ;;
          esac
```

注意 `workflow_ref` 形如 `owner/repo/.github/workflows/hax_f1.yml@refs/heads/main`，
必须先 `cut -d@` 再 `basename`，顺序反了会取到 `main`。

回写失败（没日志/没打印时间/网络不通/服务端未确认 `ok:true`）只打 GitHub 黄色警告标注
（`::warning`，运行页顶部可见），不让 workflow 标红——续期结果不被回写污染，
下次运行按兜底间隔触发，Cronhub 徽章会标「未回写（兜底中）」。

同时删掉 yml 里原有的 `schedule` 触发和自更新 cron 的步骤，避免与 Cronhub 双触发。

GitHub Secrets（workflow 所在仓库）：

- `CRONJOB_REPORT` = `https://<你的 Cronhub 域名>/api/report?token=<Cronhub API 令牌>`（完整请求链接，只配这一个变量）

## Cronhub 侧配置

1. 账户页添加 GitHub PAT（需能触发目标仓库 workflow：classic 勾 `repo`，或 fine-grained 给 Actions + Contents 读写）
2. 每个 workflow 建一个任务：触发方式 `workflow_dispatch`，调度规则选「脚本回写」
   - 兜底间隔：脚本回写缺失时的保险值。每日续期类任务建议 12 小时，几天一续的 24 小时即可
   - 建议打开「失败通知」并配通知渠道（触发失败/PAT 失效时脚本不会跑，靠这个告警补位）
3. 每个任务手动触发一次播种：脚本回写后，任务的下次运行时间即由脚本接管
   - 注意：之后在管理页**编辑**该任务会把下次运行重置为兜底占位时间（`now + fallback_hours`），精确时间被覆盖；编辑后需重新手动触发一次播种，或等下一次脚本回写覆盖回来

## 回写状态显示

回写成功时服务端落账（任务的最近回写时刻 + 该轮运行记录的回写时刻与回写的
下次时间），任务列表（卡片/列表）现算状态徽章，不用去 GitHub 查日志：

- **已回写 · 时间**：最近一轮的回写已收到（workflow 还在收尾也算）
- **等待回写**：最近一轮排队/运行中，或刚结束还在宽限内（有结束时间 5 分钟；
  追踪不到结束时间时按触发后 2 小时）
- **未回写（兜底中）**：结束超宽限仍没收到回写，当前下次运行是兜底占位时间。
  常见原因：脚本没打印 `NEXT_RUN_UTC`、回写请求被拒（令牌/任务对不上）、
  workflow 没跑到回写步
- **还没回写过**：从没回写过，或最近一轮在落账功能上线之前（无数据，不误报）

运行记录页每条脚本任务运行也标这轮已回写（带回写的下次时间）/ 等待回写 / 未回写。
