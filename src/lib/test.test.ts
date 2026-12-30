import { describe, expect, it } from "vitest";
import {
  attemptLabel,
  checkSubmitInput,
  decodeAnswer,
  durationLabel,
  encodeAnswer,
  firstLetter,
  finishAnswer,
  gradeItem,
  isBlank,
  passedOf,
  scoreOf,
} from "./test";

const NOW = new Date("2026-11-28T12:00:00Z");
const card = {
  text: "present",
  language: "en" as const,
  senses: [
    { pos: "명사", meanings: ["선물", "현재"] },
    { pos: "형용사", meanings: ["출석한"] },
  ],
};

describe("gradeItem", () => {
  it("영→한은 품사 이름으로 답을 찾아 채점한다 (순서가 달라도 됨)", () => {
    expect(gradeItem(card, "en_ko", { 형용사: "출석한", 명사: "현재" }).correct).toBe(true);
    const half = gradeItem(card, "en_ko", { 명사: "선물" });
    expect(half.correct).toBe(false);
    expect(half.senseGrades?.map((g) => g.correct)).toEqual([true, false]);
  });

  it("한→영은 대소문자·앞뒤 공백을 무시한다", () => {
    expect(gradeItem(card, "ko_en", " Present ").correct).toBe(true);
    expect(gradeItem(card, "ko_en", "presents").correct).toBe(false);
    expect(gradeItem(card, "ko_en", {}).correct).toBe(false);
  });

  it("한→일은 로마자도 받고, 답은 히라가나로 마무리한다 (#110)", () => {
    const book = { text: "ほん", language: "ja" as const, senses: [{ pos: "명사", meanings: ["책"] }] };
    expect(gradeItem(book, "ko_en", "ほん").correct).toBe(true);
    expect(gradeItem(book, "ko_en", "ほn").correct).toBe(true);
    expect(finishAnswer(book, "ko_en", "ほn")).toBe("ほん");
    expect(finishAnswer(card, "ko_en", "Hon ")).toBe("Hon ");
    expect(finishAnswer(book, "en_ko", { 명사: "book" })).toEqual({ 명사: "book" });
  });
});

describe("답 저장 형식", () => {
  it("영→한은 품사→답 JSON, 한→영은 글자 그대로", () => {
    const stored = encodeAnswer("en_ko", { 명사: "선물" });
    expect(stored).toBe('{"명사":"선물"}');
    expect(decodeAnswer("en_ko", stored)).toEqual({ 명사: "선물" });
    expect(encodeAnswer("ko_en", "gift")).toBe("gift");
    expect(decodeAnswer("ko_en", "gift")).toBe("gift");
  });

  it("읽지 못하는 답은 빈 답", () => {
    expect(decodeAnswer("en_ko", "깨진")).toEqual({});
    expect(decodeAnswer("en_ko", null)).toEqual({});
    expect(decodeAnswer("ko_en", null)).toBe("");
  });

  it("빈 답 판단", () => {
    expect(isBlank(undefined)).toBe(true);
    expect(isBlank({ 명사: "  " })).toBe(true);
    expect(isBlank({ 명사: "", 동사: "주다" })).toBe(false);
    expect(isBlank(" ")).toBe(true);
  });
});

describe("힌트·걸린 시간", () => {
  it("첫 알파벳은 괄호·물결을 건너뛴다", () => {
    expect(firstLetter("Apple")).toBe("a");
    expect(firstLetter("(be) able to")).toBe("b");
    expect(firstLetter("~ off")).toBe("o");
    expect(firstLetter("(お)みず")).toBe("お");
    expect(firstLetter("〜たい")).toBe("た");
  });

  it("걸린 시간", () => {
    expect(durationLabel("2026-11-28T12:00:00Z", "2026-11-28T12:12:30Z")).toBe("12분 30초");
    expect(durationLabel("2026-11-28T12:00:00Z", "2026-11-28T12:00:45Z")).toBe("45초");
    expect(durationLabel("2026-11-28T12:00:00Z", null)).toBeNull();
  });
});

describe("checkSubmitInput", () => {
  const base = {
    mode: "full",
    direction: "en_ko",
    firstLetterHint: false,
    dayIds: [1, 1, 2],
    startedAt: "2026-11-28T11:50:00.123Z",
    items: [{ wordId: 5, direction: "en_ko", answer: { 명사: "선물" } }],
  };

  it("정상 입력은 Day 중복을 없애고 시각을 초까지로 맞춘다", () => {
    const result = checkSubmitInput(base, NOW);
    expect(result.ok && result.value.dayIds).toEqual([1, 2]);
    expect(result.ok && result.value.startedAt).toBe("2026-11-28T11:50:00Z");
  });

  it("같은 단어 두 번, 다른 형식, 이상한 답은 받지 않는다", () => {
    const twice = { ...base, items: [...base.items, ...base.items] };
    expect(checkSubmitInput(twice, NOW).ok).toBe(false);
    expect(checkSubmitInput({ ...base, items: [{ wordId: 5, direction: "ko_en", answer: "x" }] }, NOW).ok).toBe(false);
    expect(checkSubmitInput({ ...base, items: [{ wordId: 5, direction: "en_ko", answer: "x" }] }, NOW).ok).toBe(false);
    expect(checkSubmitInput({ ...base, mode: "smart" }, NOW).ok).toBe(false);
  });

  it("섞기는 두 방향 문제를 함께 받는다", () => {
    const mixed = {
      ...base,
      direction: "mixed",
      items: [...base.items, { wordId: 6, direction: "ko_en", answer: "gift" }],
    };
    expect(checkSubmitInput(mixed, NOW).ok).toBe(true);
  });
});

describe("점수·커트라인 (#68)", () => {
  it("100점 만점으로 반올림", () => {
    expect(scoreOf(24, 30)).toBe(80);
    expect(scoreOf(2, 3)).toBe(67);
    expect(scoreOf(0, 0)).toBe(0);
  });
  it("커트라인 이상이면 통과, 커트라인이 없으면 null", () => {
    expect(passedOf({ passScore: 80, correctCount: 24, total: 30 })).toBe(true);
    expect(passedOf({ passScore: 80, correctCount: 23, total: 30 })).toBe(false);
    expect(passedOf({ passScore: null, correctCount: 0, total: 30 })).toBeNull();
  });
  it("시험 이름: 재시험이면 몇 차인지 붙인다", () => {
    expect(attemptLabel({ testNumber: 12, attempt: 1 })).toBe("12회");
    expect(attemptLabel({ testNumber: 14, attempt: 2 })).toBe("14회 재시험(2차)");
  });
});

const passed = (passScore: number, correctCount: number, total: number) => passedOf({ passScore, correctCount, total });

// #20 테스트 보강: 커트라인 경계
describe("커트라인 경계 (#20)", () => {

  it("30·40·50문제에서 커트라인 80점 바로 위·아래", () => {
    expect([passed(80, 24, 30), passed(80, 23, 30)]).toEqual([true, false]);
    expect([passed(80, 32, 40), passed(80, 31, 40)]).toEqual([true, false]);
    expect([passed(80, 40, 50), passed(80, 39, 50)]).toEqual([true, false]);
  });

  it("화면에 보이는 점수(반올림)로 판단한다: 79.5점은 80점으로 보이고 통과", () => {
    expect(scoreOf(159, 200)).toBe(80);
    expect(passed(80, 159, 200)).toBe(true);
    expect(scoreOf(158, 200)).toBe(79);
    expect(passed(80, 158, 200)).toBe(false);
  });

  it("재시험처럼 문제가 적어도 같은 기준", () => {
    expect([passed(80, 4, 5), passed(80, 3, 5)]).toEqual([true, false]);
    expect(passed(80, 1, 1)).toBe(true);
    expect(passed(80, 0, 1)).toBe(false);
  });

  it("커트라인 0점은 늘 통과, 100점은 다 맞혀야 통과", () => {
    expect(passed(0, 0, 30)).toBe(true);
    expect(passed(100, 30, 30)).toBe(true);
    expect(passed(100, 29, 30)).toBe(false);
  });

  it("재시험 3차 이상도 차수를 붙인다", () => {
    expect(attemptLabel({ testNumber: 7, attempt: 3 })).toBe("7회 재시험(3차)");
    expect(attemptLabel({ testNumber: 7, attempt: 10 })).toBe("7회 재시험(10차)");
  });
});
