// 공부 기록 (#17): 일주일 요약, 점수 변화, 시험 기록, 자주 틀리는 단어. 화면과 서버가 함께 씁니다.
//
// 날짜는 한국 시간(KST) 기준입니다. 시험 날짜는 시험을 시작한(종이 시험은 만든) 시각(test.created_at),
// 외우기는 단계를 끝까지 마친 시각(study_completion.completed_at)으로 셉니다.
import type { Language } from "./language";
import { addDays, isValidDate, todayKst } from "./schedule";
import type { TestDirection, TestMode } from "./test";
import { wordKey } from "./words";

export const RECORD_DAYS = 7;
export const FREQUENT_WRONG_MAX = 20;

/** 하루 칸 */
export interface RecordDay {
  /** YYYY-MM-DD (KST) */
  date: string;
  tests: number;
  /** 외우기 단계 완료 횟수 */
  studies: number;
}

/** 시험 한 줄 (그 주에 본 시험) */
export interface RecordTest {
  id: number;
  testNumber: number;
  mode: TestMode;
  direction: TestDirection;
  medium: "screen" | "paper";
  createdAt: string;
  dayLabels: string[];
  language: Language;
  correctCount: number;
  total: number;
  /** 틀린 단어 철자 (문제 번호 순서) */
  wrongWords: string[];
  /** 몇 차 시험인지 (재시험이면 2 이상, #70) */
  attempt: number;
  /** 커트라인 (없으면 null) */
  passScore: number | null;
}

/** 커트라인 시험 한 개와 회차별 점수 (#70). 처음 시험 + 재시험들 */
export interface CutoffRecord {
  /** 처음 시험 id */
  id: number;
  testNumber: number;
  /** 시험 날짜 (KST) */
  testDate: string;
  dayLabels: string[];
  passScore: number;
  attempts: CutoffAttempt[];
  /**
   * passed: 통과(passedAt 번째) / failed: 그날 통과하지 못하고 끝남 / open: 오늘이라 아직 진행 중 / waiting: 아직 안 봄(오늘 이후)
   */
  status: "passed" | "failed" | "open" | "waiting";
  /** 몇 번째에 통과했는지 (통과했을 때만) */
  passedAt: number | null;
}

export interface CutoffAttempt {
  id: number;
  testNumber: number;
  attempt: number;
  /** 점수. 아직 안 봤으면 null */
  score: number | null;
  passed: boolean | null;
}

/** 자주 틀리는 단어 (같은 철자는 하나로 합침) */
export interface FrequentWrongWord {
  text: string;
  language: Language;
  /** 품사별 뜻을 한 줄로. 예: "명사 선물 · 형용사 출석한" */
  meanings: string;
  wrongCount: number;
  correctCount: number;
  /** 가장 최근 시험에서 맞혔는지 */
  lastCorrect: boolean;
  lastSeenAt: string;
}

/** GET /api/students/:studentId/records?end=YYYY-MM-DD 응답 */
export interface StudyReport {
  studentId: number;
  /** 보는 기간 (KST, 양 끝 포함). end 부터 거슬러 7일 */
  start: string;
  end: string;
  /** 오늘 (KST). 다음 주 버튼을 막는 데 씁니다 */
  today: string;
  days: RecordDay[];
  /** 시험이나 외우기를 한 날 수 */
  studiedDays: number;
  /** 그 주 시험 (최근 것부터) */
  tests: RecordTest[];
  /** 그 주(시험 날짜 기준) 커트라인 시험과 몇 번째에 통과했는지 (#70, 최근 것부터) */
  cutoffTests: CutoffRecord[];
  /** 그 주 전체 정답률(%, 반올림). 시험이 없으면 null */
  average: number | null;
  /** 바로 앞 7일의 정답률. 비교용 */
  previousAverage: number | null;
  frequentWrong: FrequentWrongWord[];
}

/** end 날짜(없거나 이상하면 오늘)로 기간을 정합니다. 미래는 오늘로 당깁니다. */
export function recordRange(endParam: string | null, now: Date): { start: string; end: string; today: string } {
  const today = todayKst(now);
  const end = endParam !== null && isValidDate(endParam) && endParam < today ? endParam : today;
  return { start: addDays(end, -(RECORD_DAYS - 1)), end, today };
}

/** KST 날짜의 시작 시각(UTC ISO). 예: 2026-12-01 → 2026-11-30T15:00:00Z */
export function kstStartIso(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 9 * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** UTC ISO 시각의 KST 날짜 */
export function kstDateOf(iso: string): string {
  return todayKst(new Date(iso));
}

/** 정답률(%) 반올림. 문제가 없으면 null */
export function percent(correct: number, total: number): number | null {
  return total > 0 ? Math.round((correct / total) * 100) : null;
}

/** 기간 안의 날마다 시험·외우기 횟수를 셉니다. */
export function buildDays(start: string, end: string, testTimes: readonly string[], studyTimes: readonly string[]): RecordDay[] {
  const days: RecordDay[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) days.push({ date, tests: 0, studies: 0 });
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const t of testTimes) {
    const d = byDate.get(kstDateOf(t));
    if (d) d.tests += 1;
  }
  for (const t of studyTimes) {
    const d = byDate.get(kstDateOf(t));
    if (d) d.studies += 1;
  }
  return days;
}

/** 품사·뜻 쌍을 한 줄로. 같은 품사는 묶습니다. 예: [["명사","선물"],["명사","현재"],["동사","주다"]] → "명사 선물, 현재 · 동사 주다" */
export function meaningsLine(pairs: readonly (readonly [string, string])[]): string {
  const groups: { pos: string; texts: string[] }[] = [];
  for (const [pos, text] of pairs) {
    const same = groups.find((g) => g.pos === pos);
    if (same) same.texts.push(text);
    else groups.push({ pos, texts: [text] });
  }
  return groups.map((g) => `${g.pos} ${g.texts.join(", ")}`).join(" · ");
}

/** 여러 시험을 합친 정답률 */
export function averageOf(tests: readonly { correctCount: number; total: number }[]): number | null {
  return percent(
    tests.reduce((sum, t) => sum + t.correctCount, 0),
    tests.reduce((sum, t) => sum + t.total, 0),
  );
}

/**
 * 자주 틀리는 단어: 틀린 횟수가 많은 순서(같으면 최근에 본 순서). 같은 철자(다른 Day)는 횟수를 합칩니다.
 * 한 번이라도 틀린 단어만 넣습니다.
 */
export function frequentWrong(
  rows: readonly {
    text: string;
    language: Language;
    meanings: string;
    wrongCount: number;
    correctCount: number;
    lastCorrect: boolean;
    lastSeenAt: string;
  }[],
  max = FREQUENT_WRONG_MAX,
): FrequentWrongWord[] {
  const byKey = new Map<string, FrequentWrongWord>();
  for (const row of rows) {
    const key = wordKey(row.text);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...row });
      continue;
    }
    const newer = row.lastSeenAt > prev.lastSeenAt;
    byKey.set(key, {
      text: prev.text,
      language: prev.language,
      meanings: prev.meanings || row.meanings,
      wrongCount: prev.wrongCount + row.wrongCount,
      correctCount: prev.correctCount + row.correctCount,
      lastCorrect: newer ? row.lastCorrect : prev.lastCorrect,
      lastSeenAt: newer ? row.lastSeenAt : prev.lastSeenAt,
    });
  }
  // filter 가 만든 복사본을 정렬합니다 (toSorted 는 tsconfig lib ES2022 에 없음).
  const list = [...byKey.values()].filter((w) => w.wrongCount > 0);
  // oxlint-disable-next-line unicorn/no-array-sort
  list.sort((a, b) => b.wrongCount - a.wrongCount || (a.lastSeenAt < b.lastSeenAt ? 1 : a.lastSeenAt > b.lastSeenAt ? -1 : 0));
  return list.slice(0, max);
}

/**
 * 커트라인 시험의 회차별 점수와 결과 (#70).
 * 시험 날짜가 지났는데 통과하지 못했으면 '통과 못 함'(그날 지나면 재시험이 사라짐, 12/2 대표 결정).
 */
export function cutoffRecord(
  root: { id: number; testNumber: number; testDate: string; dayLabels: string[]; passScore: number },
  tests: readonly { id: number; testNumber: number; attempt: number; finished: boolean; correctCount: number; total: number }[],
  today: string,
): CutoffRecord {
  const attempts: CutoffAttempt[] = [...tests]
    // oxlint-disable-next-line unicorn/no-array-sort
    .sort((a, b) => a.attempt - b.attempt)
    .map((t) => {
      const score = t.finished ? (percent(t.correctCount, t.total) ?? 0) : null;
      return { id: t.id, testNumber: t.testNumber, attempt: t.attempt, score, passed: score === null ? null : score >= root.passScore };
    });
  const passedAt = attempts.find((a) => a.passed === true)?.attempt ?? null;
  const taken = attempts.some((a) => a.score !== null);
  const status: CutoffRecord["status"] =
    passedAt !== null ? "passed" : root.testDate < today ? "failed" : taken || root.testDate === today ? "open" : "waiting";
  return { ...root, attempts, status, passedAt };
}
