// 내 데이터 내려받기 (#86): 가족 전체의 단어장·시험 기록·공부 기록을 엑셀 시트로 만듭니다.
// 기록 보관용이라 다시 올리기(가져오기)는 없습니다 (2026-12-05 결정).
// 시험 기록은 문항별 시트 없이 "틀린 단어" 칸만 둡니다 (2026-12-05 결정).
import { directionLabel, type Language, languageOfDays, languageText } from "./language";
import { todayKst } from "./schedule";
import { STAGES, type StudyDirection, type StudyStage } from "./study";
import { attemptLabel, MODE_LABELS, passedOf, scoreOf, type TestDirection, type TestMode } from "./test";
import type { Cell, Sheet } from "./xlsx";

/** 단어장 뜻 한 줄 (뜻이 없는 단어는 pos·meaning 이 null) */
export interface ExportMeaningRow {
  bookTitle: string;
  language: Language;
  archived: boolean;
  dayNumber: number;
  wordId: number;
  word: string;
  pos: string | null;
  meaning: string | null;
}

export interface ExportDay {
  bookId: number;
  bookTitle: string;
  language: Language;
  dayNumber: number;
}

export interface ExportTestRow {
  studentName: string;
  testNumber: number;
  attempt: number;
  /** 보호자가 정한 시험 날짜. 없으면(셀프 테스트) 채점한 날 */
  testDate: string | null;
  finishedAt: string;
  medium: "screen" | "paper";
  mode: TestMode;
  direction: TestDirection;
  passScore: number | null;
  total: number;
  correct: number;
  days: ExportDay[];
  wrongWords: string[];
}

export interface ExportStudyRow {
  studentName: string;
  completedAt: string;
  stage: StudyStage;
  direction: StudyDirection;
  wordCount: number;
  days: ExportDay[];
}

export interface ExportData {
  meanings: ExportMeaningRow[];
  tests: ExportTestRow[];
  study: ExportStudyRow[];
}

const MEDIUM_LABELS = { screen: "화면", paper: "종이" } as const;

/** 범위 이름. 단어장이 둘 이상이면 단어장 이름을 붙입니다. 예: "Day 1, Day 2" */
export function rangeText(days: ExportDay[]): string {
  const multiBook = new Set(days.map((d) => d.bookId)).size > 1;
  return days.map((d) => (multiBook ? `${d.bookTitle} Day ${d.dayNumber}` : `Day ${d.dayNumber}`)).join(", ");
}

/** 단어장 시트: 한 줄 = 단어 하나의 품사 하나. 같은 품사의 뜻은 ", " 로 잇습니다. */
export function wordSheet(rows: ExportMeaningRow[]): Sheet {
  const out: Cell[][] = [["단어장", "언어", "Day", "단어", "품사", "뜻"]];
  let last: { wordId: number; pos: string | null } | null = null;
  for (const row of rows) {
    const current = out[out.length - 1]!;
    if (last && last.wordId === row.wordId && last.pos === row.pos && row.meaning !== null) {
      current[5] = current[5] ? `${current[5]}, ${row.meaning}` : row.meaning;
      continue;
    }
    const book = row.archived ? `${row.bookTitle} (보관)` : row.bookTitle;
    out.push([book, languageText(row.language).name, row.dayNumber, row.word, row.pos, row.meaning]);
    last = { wordId: row.wordId, pos: row.pos };
  }
  return { name: "단어장", rows: out, widths: [18, 8, 6, 18, 8, 40] };
}

export function testSheet(rows: ExportTestRow[]): Sheet {
  const out: Cell[][] = [
    ["이름", "시험 날짜", "시험 이름", "화면/종이", "출제", "방향", "범위", "문제 수", "맞힌 수", "점수", "커트라인", "통과", "틀린 단어"],
  ];
  for (const t of rows) {
    const passed = passedOf({ passScore: t.passScore, correctCount: t.correct, total: t.total });
    out.push([
      t.studentName,
      t.testDate ?? todayKst(new Date(t.finishedAt)),
      attemptLabel(t),
      MEDIUM_LABELS[t.medium],
      MODE_LABELS[t.mode],
      directionLabel(t.direction, languageOfDays(t.days)),
      rangeText(t.days),
      t.total,
      t.correct,
      scoreOf(t.correct, t.total),
      t.passScore,
      passed === null ? null : passed ? "통과" : "통과 못 함",
      t.wrongWords.join(", "),
    ]);
  }
  return { name: "시험 기록", rows: out, widths: [10, 12, 16, 9, 10, 7, 24, 8, 8, 6, 8, 10, 50] };
}

const STAGE_LABELS = Object.fromEntries(STAGES.map((s) => [s.value, s.label])) as Record<StudyStage, string>;

export function studySheet(rows: ExportStudyRow[]): Sheet {
  const out: Cell[][] = [["이름", "날짜", "단계", "방향", "범위", "단어 수"]];
  for (const s of rows) {
    out.push([
      s.studentName,
      todayKst(new Date(s.completedAt)),
      STAGE_LABELS[s.stage],
      directionLabel(s.direction, languageOfDays(s.days)),
      rangeText(s.days),
      s.wordCount,
    ]);
  }
  return { name: "공부 기록", rows: out, widths: [10, 12, 8, 7, 24, 8] };
}

export function exportSheets(data: ExportData): Sheet[] {
  return [wordSheet(data.meanings), testSheet(data.tests), studySheet(data.study)];
}

/** 내려받는 파일 이름 (한국 날짜). 예: 외워드-기록-2026-12-05.xlsx */
export function exportFileName(now: Date): string {
  return `외워드-기록-${todayKst(now)}.xlsx`;
}
