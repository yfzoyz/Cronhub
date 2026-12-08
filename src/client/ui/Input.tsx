import { useEffect, useState, type InputHTMLAttributes } from "react";
import { bareBase, controlBase, controlError, cx } from "./styles";

type Props = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; bare?: boolean };

export function Input({ invalid, bare, className, ...rest }: Props) {
  return <input aria-invalid={invalid || undefined}
    className={cx(bare ? bareBase : controlBase, invalid && controlError, className)} {...rest} />;
}

type NumProps = Omit<Props, "value" | "onChange" | "type"> & {
  value: number;
  onValueChange: (n: number) => void;
};

/**
 * 数字输入：本地保留文本态，删空时显示空而不是 0，
 * 避免删掉默认值后变成 0、再输入 1 成「01」。删空期间父级值为 0，
 * 失焦后回显 0 并触发校验提示。
 */
export function NumInput({ value, onValueChange, onFocus, onBlur, ...rest }: NumProps) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  return (
    <Input
      {...rest}
      type="number"
      value={text}
      onFocus={e => { setFocused(true); onFocus?.(e); }}
      onBlur={e => { setFocused(false); setText(String(value)); onBlur?.(e); }}
      onChange={e => {
        setText(e.target.value);
        onValueChange(e.target.value === "" ? 0 : Number(e.target.value));
      }}
    />
  );
}
