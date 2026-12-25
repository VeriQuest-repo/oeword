import type { StudyItem } from "./study";

/**
 * 새 단어가 나왔을 때 자동으로 읽을 글자. 읽지 않을 때는 null (#104).
 * - 뜻→영단어는 소리가 곧 정답이라 읽지 않습니다.
 * - 이미 읽은 문제(시험에서 되돌아온 문제, 외우기 "되돌리기")는 다시 읽지 않습니다.
 */
export function autoSpeakText(
  item: Pick<StudyItem, "text" | "direction">,
  index: number,
  spoken: ReadonlySet<number>,
): string | null {
  return item.direction === "en_ko" && !spoken.has(index) ? item.text : null;
}
