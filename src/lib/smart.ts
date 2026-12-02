// 시험 만들기 (#14): 스마트 출제와 시험 만들기 요청. 화면과 서버가 함께 씁니다.
//
// 스마트 출제 (노션 기획 4장 "문제 수 고민과 해결 방향")
//   틀린 단어 전부 + 맞힌 단어 중 오래 안 본 것 일부. 기본 30문제 (설정에서 30·40·50).
//   - 틀린 단어: 가장 최근 시험 결과가 틀림인 단어는 문제 수를 넘더라도 모두 냅니다.
//   - 남은 자리는 처음 보는 단어(아직 시험에 안 나온 단어)와 맞힌 단어로 채웁니다.
//     새 Day 가 범위에 들어오면 처음 보는 단어가 많아지므로 먼저 넣되,
//     맞힌 단어가 빠지지 않게 문제 수의 1/5 은 맞힌 단어 중 오래 안 본 것부터 남겨 둡니다.
//   - 처음 보는 단어가 모자라면 맞힌 단어로, 맞힌 단어가 모자라면 처음 보는 단어로 채웁니다.
// 같은 철자는 한 단어로 보고(여러 Day 에 있어도 한 문제), 가장 최근 결과를 따릅니다.
import { type StudyCard, shuffle } from "./study";
import { isValidDate } from "./schedule";
import type { TestDirection } from "./test";

export const QUESTION_COUNTS = [30, 40, 50] as const;
export type QuestionCount = (typeof QUESTION_COUNTS)[number];
/** 맞힌 단어(오래 안 본 것부터)에 남겨 두는 몫 */
export const OLD_SHARE = 1 / 5;

export type PickReason = "wrong" | "new" | "old";

/** 한 단어(같은 철자)의 시험 기록 */
export interface KeyStat {
  lastCorrect: boolean;
  lastSeenAt: string;
  wrongCount: number;
}

export interface SmartPick<T extends StudyCard> {
  cards: (T & { reason: PickReason })[];
  counts: Record<PickReason, number>;
}

/** 범위 카드에서 스마트 출제로 문제를 고릅니다. 순서는 섞어서 돌려줍니다. */
export function pickSmart<T extends StudyCard>(
  cards: readonly T[],
  stats: ReadonlyMap<string, KeyStat>,
  count: number,
  random: () => number = Math.random,
): SmartPick<T> {
  const wrong: T[] = [];
  const fresh: T[] = [];
  const seen: T[] = [];
  for (const card of cards) {
    const stat = stats.get(card.key);
    if (!stat) fresh.push(card);
    else if (!stat.lastCorrect) wrong.push(card);
    else seen.push(card);
  }
  const statOf = (card: T) => stats.get(card.key)!;
  // oxlint-disable-next-line unicorn/no-array-sort
  wrong.sort((a, b) => statOf(b).wrongCount - statOf(a).wrongCount);
  // oxlint-disable-next-line unicorn/no-array-sort
  seen.sort((a, b) => Date.parse(statOf(a).lastSeenAt) - Date.parse(statOf(b).lastSeenAt));

  const slots = Math.max(0, count - wrong.length);
  const oldReserve = Math.min(seen.length, Math.ceil(count * OLD_SHARE), slots);
  const freshTake = Math.min(fresh.length, slots - oldReserve);
  const oldTake = Math.min(seen.length, slots - freshTake);

  const picked = [
    ...wrong.map((c) => ({ ...c, reason: "wrong" as const })),
    ...shuffle(fresh, random)
      .slice(0, freshTake)
      .map((c) => ({ ...c, reason: "new" as const })),
    ...seen.slice(0, oldTake).map((c) => ({ ...c, reason: "old" as const })),
  ];
  return {
    cards: shuffle(picked, random),
    counts: { wrong: wrong.length, new: freshTake, old: oldTake },
  };
}

/** 단어별 기록 여러 줄(같은 철자가 여러 Day 에 있으면 여러 줄)을 철자별로 합칩니다. 가장 최근 결과를 따릅니다. */
export function statsByKey(
  rows: readonly { key: string; lastCorrect: boolean; lastSeenAt: string; wrongCount: number }[],
): Map<string, KeyStat> {
  const map = new Map<string, KeyStat>();
  for (const row of rows) {
    const prev = map.get(row.key);
    if (!prev) {
      map.set(row.key, { lastCorrect: row.lastCorrect, lastSeenAt: row.lastSeenAt, wrongCount: row.wrongCount });
      continue;
    }
    const newer = Date.parse(row.lastSeenAt) > Date.parse(prev.lastSeenAt);
    map.set(row.key, {
      lastCorrect: newer ? row.lastCorrect : prev.lastCorrect,
      lastSeenAt: newer ? row.lastSeenAt : prev.lastSeenAt,
      wrongCount: prev.wrongCount + row.wrongCount,
    });
  }
  return map;
}

/** 시험지를 화면으로 보낼지(screen), 종이로 출력할지(paper) */
export type TestMedium = "screen" | "paper";

/** 커트라인 기본값 (12/2 대표 결정) */
export const DEFAULT_PASS_SCORE = 80;

/** POST /api/students/:id/tests 요청: 보호자(관리 권한)가 시험을 만듭니다. */
export interface MakeTestInput {
  /** smart: 스마트 출제, full: 범위 전체 */
  mode: "smart" | "full";
  /** 스마트 출제 문제 수 (full 이면 무시) */
  count: QuestionCount;
  direction: TestDirection;
  firstLetterHint: boolean;
  /** 학생 화면에 뜨는 날 (한국 시간 YYYY-MM-DD) */
  testDate: string;
  /** 커트라인 (0~100점) */
  passScore: number;
  dayIds: number[];
}

/** 시험 만들기 응답의 출제 구성 */
export interface MadeTest {
  id: number;
  testNumber: number;
  total: number;
  counts: Record<PickReason, number> | null;
}

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

const DIRECTIONS: readonly string[] = ["en_ko", "ko_en", "mixed"];

export function checkMakeTestInput(body: unknown): Checked<MakeTestInput> {
  if (typeof body !== "object" || body === null) return { ok: false, message: "시험 만들기 내용을 읽지 못했어요." };
  const { mode, count, direction, firstLetterHint, testDate, passScore, dayIds } = body as Record<string, unknown>;
  if (mode !== "smart" && mode !== "full") return { ok: false, message: "출제 방식을 골라 주세요." };
  const n = count === undefined ? 30 : count;
  if (!QUESTION_COUNTS.includes(n as QuestionCount)) return { ok: false, message: "문제 수는 30·40·50 중에서 골라 주세요." };
  if (typeof direction !== "string" || !DIRECTIONS.includes(direction)) {
    return { ok: false, message: "시험 형식을 골라 주세요." };
  }
  if (!isValidDate(testDate)) return { ok: false, message: "시험 날짜를 골라 주세요." };
  const pass = passScore === undefined ? DEFAULT_PASS_SCORE : passScore;
  if (!Number.isInteger(pass) || (pass as number) < 0 || (pass as number) > 100) {
    return { ok: false, message: "커트라인은 0점부터 100점 사이로 골라 주세요." };
  }
  if (
    !Array.isArray(dayIds) ||
    dayIds.length === 0 ||
    dayIds.length > 100 ||
    !dayIds.every((id) => Number.isSafeInteger(id) && id > 0)
  ) {
    return { ok: false, message: "시험 범위 Day를 골라 주세요." };
  }
  return {
    ok: true,
    value: {
      mode,
      count: n as QuestionCount,
      direction: direction as TestDirection,
      // 첫 알파벳 힌트는 한→영 문제가 있을 때만 의미가 있습니다.
      firstLetterHint: direction !== "en_ko" && firstLetterHint === true,
      testDate,
      passScore: pass as number,
      dayIds: [...new Set(dayIds as number[])],
    },
  };
}
