import { useEffect, useRef, useState } from "react";
import { errText, get } from "../../api";
import type { Schedule } from "../../types";
import { Input, NumInput, Segmented, Select, cx } from "../../ui";
import { TimezoneSelect } from "../../ui/TimezoneSelect";
import { createPreviewSeq } from "../../utils/previewSeq";
import { fmtTimeTz, relativeTime } from "../../utils/time";
import { EMPTY_SCHEDULE, timezoneOptions } from "./schedule";

type Props = {
  value: Schedule;
  onChange: (s: Schedule) => void;
  /** cron 生效时区；空串 = UTC */
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  /** 把 /api/cron/preview 的报错上报给表单，用于禁用保存按钮 */
  onError: (msg: string | null) => void;
  /** 允许的调度类型；缺省全部四种（任务表单用）。监控只开放 interval + cron。 */
  types?: Array<Schedule["type"]>;
  /** cron 随机间隔输入（任务与监控表单都开） */
  cronJitter?: boolean;
};

const TABS: { type: Schedule["type"]; label: string }[] = [
  { type: "interval", label: "间隔" },
  { type: "cron", label: "cron 表达式" },
  { type: "script", label: "脚本回写" },
];

// number 输入的原生步进箭头既占宽度又与整体风格不符，隐藏之（键盘上下键仍可步进）
const noSpin = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

/** 连体输入组内的竖分隔线：一根发丝线把几个裸控件接成「一个」控件 */
function Divider() {
  return <div aria-hidden className="w-px shrink-0 bg-border" />;
}

export default function ScheduleEditor({ value, onChange, timezone, onTimezoneChange, onError, types, cronJitter }: Props) {
  const [preview, setPreview] = useState<{ ms: number; text: string }[]>([]);
  const [err, setErr] = useState("");
  // 预览请求序号守卫（见 utils/previewSeq）：防抖计时器只能取消未发出的
  // 请求，发出后无法取消；旧响应晚到时直接丢弃，不覆盖新规则的预览。
  // useRef 的初始值每轮渲染都会求值，但只有第一次的会被保留。
  const seqRef = useRef(createPreviewSeq());
  const tabs = types ? TABS.filter(t => types.includes(t.type)) : TABS;

  // 预览与展示统一用「生效时区」：cron 任务显示所选时区的墙上时间（旧任务空值 = UTC），
  // 不再换算成本机时间——选了什么时区就看到什么时间，选择才明确。
  const effTz = value.type === "cron" ? (timezone || "UTC") : "";

  const key = JSON.stringify(value);
  useEffect(() => {
    // 脚本回写 / 不定时没有可预览的规则时间：前者由脚本回写决定，后者
    // 根本不自动触发，都跳过预览请求（也不报错、不挡保存）
    if (value.type === "script" || value.type === "manual") {
      setPreview([]);
      setErr("");
      onError(null);
      return;
    }
    const seq = seqRef.current;
    const id = seq.next();
    const t = setTimeout(async () => {
      try {
        const tzParam = effTz ? `&tz=${encodeURIComponent(effTz)}` : "";
        const data = await get<{ times: number[] }>(
          `/api/cron/preview?rule=${encodeURIComponent(key)}${tzParam}`,
        );
        if (!seq.isCurrent(id)) return; // 旧响应晚到：丢弃，不覆盖新规则的预览
        setPreview(data.times.map(ms => ({ ms, text: fmtTimeTz(ms, effTz || null) })));
        setErr("");
        onError(null);
      } catch (e) {
        if (!seq.isCurrent(id)) return; // 旧请求的报错不清除新规则的预览
        setPreview([]);
        setErr(errText(e));
        onError(errText(e));
      }
    }, 400); // 防抖
    return () => clearTimeout(t);
    // 依赖只写 key。onError 是父组件每次渲染新建的内联函数，
    // 加进依赖会让防抖计时器被反复重建，等效于取消防抖。
  }, [key, effTz]);

  return (
    <div>
      {/* 不定时由表单标题旁的开关控制（manual），这里不设页签；关着时整排收起，
          只剩下方说明面板 */}
      {value.type !== "manual" && (
        <div className="mb-3">
          <Segmented
            label="调度类型"
            value={value.type}
            options={tabs.map(t => ({ value: t.type, label: t.label }))}
            onChange={type => onChange(
              type === "cron" ? { type: "cron", expr: "30 3 * * *" }
                : type === "script" ? { type: "script", fallback_hours: 24 }
                : EMPTY_SCHEDULE,
            )}
          />
        </div>
      )}

      {value.type === "manual" ? null : value.type === "script" ? (
        // 脚本回写：下次运行时间由被触发的脚本经 POST /api/report 回写，
        // 这里只配回写缺失时的兜底间隔（派发时先占位，脚本回写后覆盖）。
        <div className={cx(
          "flex items-stretch overflow-hidden rounded-lg border border-border bg-panel",
          "transition-colors duration-fast ease-smooth",
          "focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-fg/12",
        )}>
          <span aria-hidden className="shrink-0 self-center whitespace-nowrap pl-3 pr-1 text-xs text-fg-subtle">
            兜底间隔
          </span>
          <div className="min-w-0 flex-1">
            <NumInput bare min={1} max={720} aria-label="兜底间隔（小时）" className={cx("text-center", noSpin)}
              value={value.fallback_hours ?? 24}
              onChange={fallback_hours => onChange({ ...value, fallback_hours })} />
          </div>
          <span aria-hidden className="shrink-0 self-center whitespace-nowrap px-3 text-xs text-fg-subtle">
            小时
          </span>
        </div>
      ) : value.type === "cron" ? (
        <div className="space-y-2">
        {/* 连体输入组：左右均分——cron 表达式 | 「时区」标注 + 下拉。与间隔模式
            的连体样式同构（一根边框、发丝分隔线、focus-within 整体强调）。
            「时区」为纯视觉标注（aria-hidden），读屏走下拉自身的 aria-label。 */}
        <div className={cx(
          "relative flex items-stretch rounded-lg border border-border bg-panel",
          "transition-colors duration-fast ease-smooth",
          "focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-fg/12",
        )}>
          <div className="min-w-0 flex-1">
            <Input bare aria-label="cron 表达式" className="font-mono" value={value.expr ?? ""}
              placeholder="分 时 日 月 周，如 30 3 * * *"
              onChange={e => onChange({ ...value, expr: e.target.value })} />
          </div>
          <Divider />
          {/* 右半：内嵌「Tz」标注 + 下拉。items-center 让下拉保持自然高度、
              文字垂直居中（items-stretch 会把 select 拉高导致文字贴顶）。
              标注为纯视觉（aria-hidden），读屏走下拉自身的 aria-label。 */}
          <div className="flex min-w-0 flex-1 items-center">
            <span aria-hidden className="shrink-0 whitespace-nowrap pl-2.5 pr-1 text-xs text-fg-subtle">
              Tz
            </span>
            <TimezoneSelect label="生效时区" value={timezone || "UTC"}
              options={timezoneOptions(timezone)} onChange={onTimezoneChange} />
          </div>
        </div>
        {cronJitter && (
          // 随机间隔：以 cron 基准时刻为中心，前后 N 分钟内随机触发，
          // 每次重新抽取。0 = 不随机。N 达到 cron 周期一半时会跳过部分
          // 轮次，由用户按任务周期自选（每天一次配 ±60、每小时配 ±10）。
          <div className={cx(
            "flex items-stretch overflow-hidden rounded-lg border border-border bg-panel",
            "transition-colors duration-fast ease-smooth",
            "focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-fg/12",
          )}>
            <span aria-hidden className="shrink-0 self-center whitespace-nowrap pl-3 pr-1 text-xs text-fg-subtle">
              随机间隔 ±
            </span>
            <div className="min-w-0 flex-1">
              <NumInput bare min={0} max={1440} aria-label="随机间隔（分钟，前后）" className={cx("text-center", noSpin)}
                value={value.jitter_minutes ?? 0}
                onChange={jitter_minutes => onChange({ ...value, jitter_minutes })} />
            </div>
            <span aria-hidden className="shrink-0 self-center whitespace-nowrap px-3 text-xs text-fg-subtle">
              分钟（0 = 不随机）
            </span>
          </div>
        )}
        </div>
      ) : (
        // 连体输入组：外层只画一圈边框和一份 focus-within 强调，内部是裸控件 +
        // 发丝分隔线。三个独立描边控件并排的割裂感来自「三圈边框」，合并后视觉上
        // 是一个控件。
        <div className={cx(
          "flex items-stretch overflow-hidden rounded-lg border border-border bg-panel",
          "transition-colors duration-fast ease-smooth",
          "focus-within:border-fg/60 focus-within:ring-2 focus-within:ring-fg/12",
        )}>
          <div className="w-28 shrink-0">
            <Select bare aria-label="间隔模式" value={value.mode ?? "fixed"}
              onChange={e => onChange({
                ...value,
                mode: e.target.value as "fixed" | "random",
                ...(e.target.value === "random" ? { min: 30, max: 90 } : { value: 45 }),
              })}>
              <option value="fixed">固定间隔</option>
              <option value="random">随机间隔</option>
            </Select>
          </div>
          <Divider />
          {value.mode === "random" ? (
            <>
              {/* 数字框 flex-1：宽度跟着行走，4 位数也不会被截断 */}
              <div className="min-w-0 flex-1">
                <NumInput bare min={1} aria-label="最小间隔" className={cx("text-center", noSpin)}
                  value={value.min ?? 30}
                  onChange={min => onChange({ ...value, min })} />
              </div>
              <span aria-hidden className="shrink-0 self-center px-0.5 text-fg-subtle">~</span>
              <div className="min-w-0 flex-1">
                <NumInput bare min={1} aria-label="最大间隔" className={cx("text-center", noSpin)}
                  value={value.max ?? 90}
                  onChange={max => onChange({ ...value, max })} />
              </div>
            </>
          ) : (
            <div className="min-w-0 flex-1">
              <NumInput bare min={1} aria-label="间隔数值" className={cx("text-center", noSpin)}
                value={value.value ?? 45}
                onChange={nextValue => onChange({ ...value, value: nextValue })} />
            </div>
          )}
          <Divider />
          <div className="w-24 shrink-0">
            <Select bare aria-label="间隔单位" value={value.unit ?? "m"}
              onChange={e => onChange({ ...value, unit: e.target.value as "m" | "h" | "d" | "s" })}>
              <option value="m">分钟</option>
              <option value="h">小时</option>
              <option value="d">天</option>
              <option value="s">秒</option>
            </Select>
          </div>
        </div>
      )}

      {/* 预览做成内嵌的「读数」面板：比控件低一级的面貌，把排布收拢成
          「选择 → 输入 → 读数」三段 */}
      <div className={cx("rounded-lg bg-surface px-3 py-2.5 text-xs", value.type !== "manual" && "mt-3")}>
        {value.type === "manual" ? (
          <p className="text-fg-muted">
            不定时触发：调度器不会自动运行这个任务，只靠任务列表的「立即触发」按钮，
            或在监控里把它设为离线 / 恢复联动任务时触发。
          </p>
        ) : value.type === "script" ? (
          <p className="text-fg-muted">
            下次运行时间由脚本回写决定：脚本运行结束后调用
            <span className="font-mono"> POST /api/report </span>
            （API 令牌鉴权）回写精确时间，覆盖兜底占位；回写缺失时按兜底间隔再次触发。新建任务后先手动触发一次，脚本回写后自动接管。
          </p>
        ) : err ? (
          <p role="alert" className="text-danger">{err}</p>
        ) : (
          <div className="text-fg-muted">
            <p className="mb-1.5">
              {value.type === "cron"
                ? `未来触发时间（${effTz}）${value.jitter_minutes ? `，基准时刻前后 ${value.jitter_minutes} 分钟内随机，每次重新抽取` : ""}`
                : "未来触发时间"}
            </p>
            <ul className="space-y-1">
              {preview.map(p => (
                <li key={p.ms} className="flex items-baseline justify-between gap-3 font-mono tabular-nums">
                  <span className="text-fg">{p.text}</span>
                  <span className="text-fg-subtle">{relativeTime(p.ms)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
