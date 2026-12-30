import { type ComponentProps, useLayoutEffect, useRef } from "react";
import type { Language } from "../lib/language";
import { convertTyping } from "../lib/romaji";

/**
 * 단어를 적는 칸 (#110). 영어는 보통 입력칸과 같고, 일본어는 영어 자판으로 친 로마자를 바로 히라가나로 바꿉니다.
 *
 * 펜 글씨(아이패드 '손글씨 입력')도 이 칸에 바로 쓸 수 있게 보통 input 을 그대로 씁니다.
 * 키보드가 글자를 조합하는 동안(일본어 키보드의 변환 등)에는 값을 바꾸면 입력이 깨지므로, 조합이 끝난 뒤에 바꿉니다.
 */
export function AnswerInput({
  language,
  onValue,
  value,
  inputRef,
  ...rest
}: Omit<ComponentProps<"input">, "onChange" | "value" | "lang" | "ref"> & {
  language: Language;
  value: string;
  onValue: (value: string) => void;
  inputRef?: (el: HTMLInputElement | null) => void;
}) {
  const element = useRef<HTMLInputElement | null>(null);
  const caret = useRef<number | null>(null);

  // 바꾼 글자를 그린 뒤 커서를 제자리에 둡니다.
  useLayoutEffect(() => {
    if (caret.current !== null) element.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  function update(el: HTMLInputElement, composing: boolean) {
    if (language !== "ja" || composing) return onValue(el.value);
    const next = convertTyping(el.value, el.selectionStart);
    if (next.value !== el.value) caret.current = next.caret;
    onValue(next.value);
  }

  return (
    <input
      {...rest}
      ref={(el) => {
        element.current = el;
        inputRef?.(el);
      }}
      lang={language}
      value={value}
      onChange={(e) => update(e.currentTarget, (e.nativeEvent as InputEvent).isComposing === true)}
      onCompositionEnd={(e) => update(e.currentTarget, false)}
    />
  );
}
