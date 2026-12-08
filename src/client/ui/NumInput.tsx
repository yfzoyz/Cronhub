import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Input } from "./Input";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  invalid?: boolean;
  bare?: boolean;
  value: number;
  onChange: (value: number) => void;
};

/** 去掉无意义的前导零（"01" → "1"），但保留单个 "0" 与空串。 */
export function normalizeNumInputText(raw: string): string {
  return raw.replace(/^0+(?=\d)/, "");
}

/**
 * 数字输入的一次变更：显示文本与传给表单的数值分开算。
 * 删空时显示空串，数值仍按旧逻辑传 0，校验与保存口径不变；
 * 这样再输入 1 显示的就是 1，不会拼成 01。
 */
export function numInputChange(raw: string): { text: string; value: number } {
  const text = normalizeNumInputText(raw);
  return { text, value: Number(text) };
}

export function NumInput({ value, onChange, onFocus, onBlur, ...rest }: Props) {
  const [text, setText] = useState(() => String(value));
  const focusedRef = useRef(false);

  // 外部改值（切换模式、打开编辑表单等）时同步显示；聚焦编辑中不覆盖，
  // 否则删空后父组件传回的 0 会立刻把空框填回 0。
  useEffect(() => {
    if (!focusedRef.current) setText(String(value));
  }, [value]);

  return (
    <Input
      {...rest}
      type="number"
      value={text}
      onFocus={e => {
        focusedRef.current = true;
        onFocus?.(e);
      }}
      onBlur={e => {
        focusedRef.current = false;
        setText(String(value));
        onBlur?.(e);
      }}
      onChange={e => {
        const next = numInputChange(e.target.value);
        setText(next.text);
        onChange(next.value);
      }}
    />
  );
}
