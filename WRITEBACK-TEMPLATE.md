# Cronhub 脚本回写规则样板（发给 AI 用）

把下面整段发给 AI，让它按规则给脚本/workflow 加 Cronhub 脚本回写。

---

请给这个脚本（及其 GitHub Actions workflow）加上 Cronhub 脚本回写，规则如下：

## 背景

Cronhub 是调度平台。任务调度类型选「脚本回写」后，Cronhub 按兜底间隔触发 workflow，脚本运行结束后把自己算出的**精确下次运行时间**回写给 Cronhub，覆盖兜底时间。回写缺失时 Cronhub 按兜底间隔再次触发，不断链。

## 回写接口

```
POST https://<Cronhub域名>/api/report
Authorization: Bearer <Cronhub API 令牌>
Content-Type: application/json

{"repo":"owner/repo","workflow":"xxx.yml","next_run_utc":"2026-12-06T04:15:00Z"}
```

- 任务定位三选一：`job_id`（数字）／`repo`+`workflow`（workflow 文件名）／`platform`+`account`（如 `"hax"`+`"F1"`，等价 `hax_f1.yml`，repo 可选）。优先用 `repo`+`workflow` 自动推导，不要写死。
- 时间二选一：`next_run_utc`（ISO 字符串，UTC，带 `Z`）／`next_run_at`（毫秒 epoch）。优先 `next_run_utc`。
- 成功返回 `{"ok":true,"data":{"job_id":<id>,"next_run_at":<ms>}}`；无令牌/错令牌 401，未找到任务 404，非「脚本回写」类型任务 400。
- 过去的时间会被钳制到 now+5 分钟，超过 366 天拒绝。所以下次时间必须是未来时间，算出来已过期就改成「明天同一时刻」或「now+兜底间隔」，不要原样回写过去时间。
- 限流按出口 IP 5 次/60 秒，超了返回 429。

## 做法（二选一，优先 A）

### A. 脚本打印 + workflow 回写（脚本逻辑零改动）

1. 脚本在所有结束路径（成功、已续期无需操作、失败但可重试）打印一行：
   ```
   NEXT_RUN_UTC=2026-12-06T04:15:00Z
   ```
   时间由脚本按业务规则算（如到期日提前 2 天、明天同一时刻），统一转 UTC、ISO 格式带 `Z`，不要用本地时区裸时间。
2. workflow 执行步骤把输出存到 `output.log`（如 `python script.py 2>&1 | tee output.log`，注意保留退出码用 `set -o pipefail`）。
3. workflow 末尾加回写步骤（通用版，不要写死仓库/账号/workflow 名）：

```yaml
      - name: 回写 Cronhub 下次运行时间
        if: always()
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
            --max-time 15 || echo "⚠️ 回写失败（不影响本次任务）"
```

注意 `github.workflow_ref` 形如 `owner/repo/.github/workflows/xxx.yml@refs/heads/main`，必须先 `cut -d@ -f1` 再 `basename`，顺序反了会取到 `main`。

### B. 脚本直接回写（没有 workflow 或不方便改 yml 时）

脚本结束前自己 POST（Python 示例，标准库即可，不要新增依赖）：

```python
import json, os, urllib.request

def report_next_run(next_run_utc: str) -> None:
    url = os.environ.get("CF_WORKER_URL", "").rstrip("/")
    token = os.environ.get("CF_WORKER_TOKEN", "")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    workflow = os.path.basename(os.environ.get("GITHUB_WORKFLOW_REF", "").split("@")[0])
    if not (url and token and repo and workflow):
        print("未配置回写环境变量，跳过回写")
        return
    body = json.dumps({"repo": repo, "workflow": workflow,
                       "next_run_utc": next_run_utc}).encode()
    req = urllib.request.Request(
        f"{url}/report", data=body, method="POST",
        headers={"Authorization": f"Bearer {token}",
                 "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            print("回写结果:", resp.read().decode())
    except Exception as e:  # 回写失败不能影响主任务
        print(f"⚠️ 回写失败（不影响本次任务）: {e}")
```

## 硬性规则

1. **令牌和地址只走环境变量/Secrets**：`CF_WORKER_URL=https://<Cronhub域名>/api`（末尾不加斜杠）、`CF_WORKER_TOKEN=<Cronhub API 令牌>`。禁止把令牌写死在代码/yml 里，禁止在日志打印令牌。
2. **回写失败不影响主任务**：网络错误、401、404、429 只打警告日志，不改脚本退出码、不重试轰炸（最多重试 1 次）。
3. **删掉 workflow 原有的 `schedule` 触发**和自更新 cron 的步骤，避免与 Cronhub 双触发；保留 `workflow_dispatch`。
4. **下次时间按业务算，不要写死固定间隔糊弄**：如续期类 = 到期时间提前 N 天的固定时刻；签到类 = 明天同一时刻。多个账号错峰时在分钟上加账号序号偏移，避免同一时刻扎堆。
5. **失败路径也要回写**（只要能算出下次重试时间）：如登录失败回写 now+几小时重试；完全算不出才跳过，靠 Cronhub 兜底间隔。
6. 不要改脚本原有业务逻辑，只加打印/回写和必要的下次时间计算。

## Cronhub 侧配置（人工做，AI 只需提醒）

1. workflow 所在仓库 Secrets 加 `CF_WORKER_URL`、`CF_WORKER_TOKEN`。
2. Cronhub 建任务：触发方式 `workflow_dispatch`，调度规则选「脚本回写」，兜底间隔按节奏填（每日类 12 小时，几天一续的 24 小时），建议开失败通知。
3. 手动触发一次播种，确认日志回写返回 `{"ok":true}`、Cronhub 下次运行时间与脚本算的一致。
4. 注意：在 Cronhub 编辑该任务会把下次运行重置为兜底时间，编辑后需重新手动触发一次。

## 验收标准

- [ ] 脚本日志有 `NEXT_RUN_UTC=<UTC ISO 时间>`（方案 A）或回写结果日志（方案 B）
- [ ] 回写返回 `{"ok":true,...}`，Cronhub 任务下次运行 = 脚本算的时间
- [ ] workflow 无 `schedule` 触发，令牌不在代码和日志里
- [ ] 回写接口不可达时主任务照常成功
