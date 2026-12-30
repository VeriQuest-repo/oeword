import { describe, expect, it } from "vitest";
import { exportFileName, type ExportTestRow, rangeText, studySheet, testSheet, wordSheet } from "./export";

// 직접 만든 짧은 예시만 씁니다 (CLAUDE.md 6장).
const meaning = (wordId: number, word: string, pos: string | null, text: string | null, extra = {}) => ({
  bookTitle: "예시 단어장",
  language: "en" as const,
  archived: false,
  dayNumber: 1,
  wordId,
  word,
  pos,
  meaning: text,
  ...extra,
});

describe("단어장 시트", () => {
  it("한 줄 = 단어의 품사 하나, 같은 품사의 뜻은 쉼표로 잇는다", () => {
    const sheet = wordSheet([
      meaning(1, "present", "명사", "선물"),
      meaning(1, "present", "명사", "현재"),
      meaning(1, "present", "형용사", "출석한"),
      meaning(2, "give", "동사", "(~을) 주다"),
      meaning(3, "blank", null, null, { archived: true, bookTitle: "지난 단어장", dayNumber: 2 }),
    ]);
    expect(sheet.rows).toEqual([
      ["단어장", "언어", "Day", "단어", "품사", "뜻"],
      ["예시 단어장", "영어", 1, "present", "명사", "선물, 현재"],
      ["예시 단어장", "영어", 1, "present", "형용사", "출석한"],
      ["예시 단어장", "영어", 1, "give", "동사", "(~을) 주다"],
      ["지난 단어장 (보관)", "영어", 2, "blank", null, null],
    ]);
  });

  it("일본어 단어장은 언어 칸에 일본어로 적는다", () => {
    const sheet = wordSheet([meaning(1, "みず", "명사", "물", { language: "ja" })]);
    expect(sheet.rows[1]).toEqual(["예시 단어장", "일본어", 1, "みず", "명사", "물"]);
  });

  it("다른 Day 의 같은 단어는 따로 적는다", () => {
    const sheet = wordSheet([meaning(1, "present", "명사", "선물"), meaning(9, "present", "명사", "선물", { dayNumber: 2 })]);
    expect(sheet.rows).toHaveLength(3);
  });
});

const test = (over: Partial<ExportTestRow> = {}): ExportTestRow => ({
  studentName: "첫째",
  testNumber: 3,
  attempt: 1,
  testDate: "2026-12-04",
  finishedAt: "2026-12-04T10:00:00Z",
  medium: "screen",
  mode: "smart",
  direction: "en_ko",
  passScore: 80,
  total: 30,
  correct: 24,
  days: [
    { bookId: 1, bookTitle: "예시 단어장", language: "en", dayNumber: 4 },
    { bookId: 1, bookTitle: "예시 단어장", language: "en", dayNumber: 5 },
  ],
  wrongWords: ["give", "present"],
  ...over,
});

describe("시험 기록 시트", () => {
  it("이름·날짜·시험 이름·점수·커트라인·통과·틀린 단어", () => {
    const sheet = testSheet([
      test(),
      test({ attempt: 2, medium: "paper", correct: 20, total: 30, testDate: "2026-12-05" }),
      // 셀프 테스트: 커트라인·시험 날짜가 없으면 채점한 날(한국 날짜), 통과 칸은 비움
      test({ passScore: null, testDate: null, finishedAt: "2026-12-04T15:30:00Z", mode: "full", direction: "mixed", wrongWords: [] }),
    ]);
    expect(sheet.rows[0]).toEqual([
      "이름",
      "시험 날짜",
      "시험 이름",
      "화면/종이",
      "출제",
      "방향",
      "범위",
      "문제 수",
      "맞힌 수",
      "점수",
      "커트라인",
      "통과",
      "틀린 단어",
    ]);
    expect(sheet.rows[1]).toEqual(["첫째", "2026-12-04", "3회", "화면", "스마트", "영→한", "Day 4, Day 5", 30, 24, 80, 80, "통과", "give, present"]);
    expect(sheet.rows[2]!.slice(1, 4)).toEqual(["2026-12-05", "3회 재시험(2차)", "종이"]);
    expect(sheet.rows[2]!.slice(9, 12)).toEqual([67, 80, "통과 못 함"]);
    expect(sheet.rows[3]).toEqual(["첫째", "2026-12-05", "3회", "화면", "전체", "섞기", "Day 4, Day 5", 30, 24, 80, null, null, ""]);
  });

  it("범위에 단어장이 둘 이상이면 단어장 이름을 붙인다", () => {
    expect(
      rangeText([
        { bookId: 1, bookTitle: "가", language: "en", dayNumber: 1 },
        { bookId: 2, bookTitle: "나", language: "en", dayNumber: 3 },
      ]),
    ).toBe("가 Day 1, 나 Day 3");
    expect(rangeText([])).toBe("");
  });
});

describe("공부 기록 시트", () => {
  it("이름·날짜(한국)·단계·방향·범위·단어 수", () => {
    const sheet = studySheet([
      {
        studentName: "첫째",
        completedAt: "2026-12-04T15:10:00Z",
        stage: "choice",
        direction: "ko_en",
        wordCount: 12,
        days: [{ bookId: 1, bookTitle: "예시 단어장", language: "en", dayNumber: 2 }],
      },
    ]);
    expect(sheet.rows).toEqual([
      ["이름", "날짜", "단계", "방향", "범위", "단어 수"],
      ["첫째", "2026-12-05", "객관식", "한→영", "Day 2", 12],
    ]);
  });
});

it("일본어 단어장의 방향은 일→한·한→일로 적는다", () => {
  const days = [{ bookId: 2, bookTitle: "일본어 예시", language: "ja" as const, dayNumber: 1 }];
  expect(testSheet([test({ days })]).rows[1]![5]).toBe("일→한");
  const study = studySheet([
    { studentName: "첫째", completedAt: "2026-12-04T15:10:00Z", stage: "write", direction: "ko_en", wordCount: 3, days },
  ]);
  expect(study.rows[1]![3]).toBe("한→일");
});

it("파일 이름은 한국 날짜", () => {
  expect(exportFileName(new Date("2026-12-05T15:00:00Z"))).toBe("외워드-기록-2026-12-06.xlsx");
});
