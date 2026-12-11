# 触发方式使用文档

新建 / 编辑任务时，「触发方式」一栏决定 Cronhub 用哪种方式去叫醒 GitHub Actions。本文按表单字段逐项说明，并给可直接照抄改的参考示例。示例里的 `owner/repo`、文件名、参数名都是占位，换成自己的即可。

## 先选哪种

| | `workflow_dispatch` | `repository_dispatch` |
|---|---|---|
| 触发对象 | 指定的**一个** workflow | 仓库里所有监听该事件的 workflow，**一起**触发 |
| 运行分支 | 可指定分支 / 标签 | 固定仓库默认分支 |
| 参数 | 只能传 workflow 里声明过的 `inputs`，多传、传错会被 GitHub 拒绝 | 自由 JSON（`client_payload`），可嵌套，GitHub 不校验字段 |
| 运行追踪 | 按 workflow + 分支匹配，最准 | 只按事件匹配，同仓库并发时可能认不准 |
| 适合 | 日常首选：定时跑某个任务、带参数跑 | 一次事件要同时叫醒多个 workflow，或参数结构复杂 |

一句话：**不知道选哪个就用 `workflow_dispatch`**。两种方式都要求 workflow 文件存在于目标仓库的**默认分支**（`workflow_dispatch` 可以再指定去别的分支上运行，但文件本身默认分支要有）。

## 表单字段逐项

### 触发方式

`workflow_dispatch` / `repository_dispatch` 二选一。选完下方字段会跟着变：前者显示「Workflow」和「分支 / Ref」，后者只显示「事件类型（event_type）」。「inputs / payload」两种都有。

### Workflow（仅 workflow_dispatch）

- 先选账号、填好仓库（`owner/repo`）后，这里会自动拉取该仓库的 workflow 列表，**从列表选择**即可；列表存的是数字 ID，改文件名也不受影响。
- 也可以切到手动输入，填**文件名**（如 `run.yml`，只写文件名，不要写 `.github/workflows/run.yml` 全路径）或**数字 ID**。
- 注意：列表里是仓库的全部 workflow，**没声明 `workflow_dispatch` 的也在里面**，选了那种触发时会报 422。

### 分支 / Ref（仅 workflow_dispatch）

这次运行用哪个分支（或标签）的代码，默认 `main`。仓库默认分支不叫 `main` 的（比如 `master`）记得改；填的分支不存在会报 422。

### 事件类型 event_type（仅 repository_dispatch）

自己起的事件名，如 `nightly-backup`。必须和 workflow 里 `types` 写的一模一样，**大小写敏感**。对不上时 GitHub 照样返回成功、但什么都不会跑——这是这种方式最常见的「触发了没反应」。

### inputs / payload

`workflow_dispatch` 不用手写：选完 workflow 后面板会自动读取 yml 里的参数声明，`choice` 出下拉框、`boolean` 出开关、其余出输入框（预填默认值，说明文字在控件下方），选完保存即可，JSON 由面板拼。想手写可点右上角「改为手动 JSON」；yml 读不到时也会自动退回文本框。`repository_dispatch` 的 payload 没有声明可读，始终是 JSON 文本框。

下面是手动 JSON 与 payload 的共同规则（`workflow_dispatch` 时作为 `inputs` 发出，`repository_dispatch` 时作为 `client_payload` 发出）：

- 必须是 **JSON 对象**：双引号、键名带引号、无尾逗号、不能写注释。`{'a':1}`、`{"a":1,}` 都是错的。
- 不需要参数就**留空**，等同于发 `{}`。
- 不要把密码、令牌写在这里——参数会出现在运行记录里，敏感值放仓库的 Secrets。

两种方式各自的规矩见下面示例。

## 示例一：最简单的定时任务（无参数）

workflow 文件 `.github/workflows/daily-report.yml`：

```yaml
name: Daily report
on:
  workflow_dispatch:

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/report.sh
```

Cronhub 任务这样填：

| 字段 | 填法 |
|---|---|
| 触发方式 | `workflow_dispatch` |
| 仓库 | `owner/repo` |
| Workflow | 从列表选 Daily report（或手填 `daily-report.yml`） |
| 分支 / Ref | `main` |
| inputs / payload | 留空 |

调度规则另选（cron / 固定间隔 / 随机间隔 / 脚本回写），和触发方式互不影响。

## 示例二：带参数（inputs）

workflow 声明了三个参数：一个下拉选项、一个开关、一个天数。

```yaml
name: Cleanup
on:
  workflow_dispatch:
    inputs:
      environment:
        description: '目标环境'
        required: false
        default: 'staging'
        type: choice
        options:
          - staging
          - production
      dry_run:
        description: '只演练不真删'
        required: false
        default: true
        type: boolean
      keep_days:
        description: '保留最近几天'
        required: false
        default: '30'
        type: string

jobs:
  cleanup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: |
          echo "环境=${{ inputs.environment }}"
          echo "演练=${{ inputs.dry_run }}"
          echo "保留天数=${{ inputs.keep_days }}"
```

想让定时任务跑「正式环境、真执行、保留 7 天」，inputs / payload 框里填：

```json
{"environment": "production", "dry_run": "false", "keep_days": "7"}
```

要点：

- **键名必须和声明一一对应**。声明里没有的键（拼错也算）会被 GitHub 拒绝，报 422。
- `choice` 的值必须是 `options` 里的一个，写别的值同样 422。
- **有默认值的可以不填**。只想改天数、其余用默认，就只填 `{"keep_days": "7"}`；全用默认就留空。
- `required: true` 且没默认值的参数**必须给**，缺了 422。
- 值统一写成**字符串**最稳妥：开关写 `"true"` / `"false"`，数字写 `"7"`，GitHub 会按声明的类型转换。
- workflow 里读参数用 `${{ inputs.<键名> }}`（布尔值保持布尔类型）；`${{ github.event.inputs.<键名> }}` 也能读，但全是字符串，判断开关时容易写错，优先用前者。

## 示例三：repository_dispatch（事件 + 自由参数）

一次事件同时叫醒两个 workflow，或者参数想传嵌套结构时用这种。workflow 这样声明：

```yaml
name: Nightly backup
on:
  repository_dispatch:
    types: [nightly-backup]

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: |
          echo "目标=${{ github.event.client_payload.target }}"
          echo "保留份数=${{ github.event.client_payload.options.keep }}"
          echo "压缩=${{ github.event.client_payload.options.compress }}"
```

Cronhub 任务这样填：

| 字段 | 填法 |
|---|---|
| 触发方式 | `repository_dispatch` |
| 仓库 | `owner/repo` |
| 事件类型（event_type） | `nightly-backup`（和 `types` 完全一致） |
| inputs / payload | 见下 |

```json
{"target": "database", "options": {"keep": 5, "compress": true}}
```

要点：

- 没有 Workflow 和分支字段：跑的是默认分支上**所有**监听 `nightly-backup` 的 workflow。只想跑其中一个，就给它单独的事件名，或改用 `workflow_dispatch`。
- payload 是自由 JSON：数字、布尔、嵌套对象、数组都可以，不用在 workflow 里预先声明；顶层字段别超过 10 个。
- workflow 里读参数用 `${{ github.event.client_payload.<键名> }}`，嵌套的继续点下去。
- 不需要参数同样留空，workflow 里 `client_payload` 就是空对象。

## 常见报错对照

| 现象 | 多半是 |
|---|---|
| 404 | 仓库 / workflow 不存在，或 PAT 无权访问该仓库（fine-grained PAT 没勾这个仓库也报 404） |
| 422 | 分支不存在；workflow 没声明 `workflow_dispatch`；inputs 有未声明的键、choice 值不在 options 里、必填参数没给 |
| 403 | PAT 权限不足（fine-grained 需 Actions 与 Contents 均 Read and write，见 README「PAT 权限要求」） |
| 触发成功但没运行 | `repository_dispatch` 的 event_type 和 `types` 对不上（查拼写和大小写）；或 workflow 文件不在默认分支；或 workflow 在 GitHub 上被禁用了 |
| 保存任务时提示 JSON 错误 | inputs / payload 不是合法 JSON 对象：查单引号、尾逗号、键名没带引号 |

排查顺序建议：先在 GitHub 仓库的 Actions 页确认 workflow 能手动跑（`workflow_dispatch` 会出现 Run workflow 按钮），再回来对 Cronhub 这边的仓库、分支和 JSON。
