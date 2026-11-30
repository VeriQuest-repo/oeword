// 시험지 출력 (#15): A4 시험지·정답지에 쓰는 순수 도우미.
import { dateLabel, todayKst } from "./schedule";
import type { Sense } from "./words";

const POS_SHORT: Record<string, string> = {
  명사: "명",
  동사: "동",
  형용사: "형",
  부사: "부",
  전치사: "전",
  접속사: "접",
  대명사: "대",
  감탄사: "감",
};

/** 시험지에 쓰는 짧은 품사 이름. 예: "형용사" → "형". 목록에 없는 품사(숙어 등)는 그대로. */
export function posShort(pos: string): string {
  return POS_SHORT[pos] ?? pos;
}

/** 한→영 문제·정답지에 쓰는 뜻 한 줄. 예: "명 선물, 현재 / 형 출석한" */
export function sensesLine(senses: readonly Sense[]): string {
  return senses.map((s) => `${posShort(s.pos)} ${s.meanings.join(", ")}`).join(" / ");
}

/**
 * 문제 수에 맞춘 시험지 밀도. 한 장(2단)에 들어가게 줄 높이를 줄입니다.
 * - 30문제까지: 넉넉하게 (한 단 15줄)
 * - 50문제까지: 보통 (한 단 25줄)
 * - 그보다 많으면: 촘촘하게 (2장 이상)
 */
export function sheetDensity(count: number): "roomy" | "normal" | "dense" {
  if (count <= 30) return "roomy";
  if (count <= 50) return "normal";
  return "dense";
}

/** 시험지에 찍는 날짜 (한국 시간). 예: "12월 1일 (화)" */
export function sheetDate(createdAt: string): string {
  return dateLabel(todayKst(new Date(createdAt)));
}
