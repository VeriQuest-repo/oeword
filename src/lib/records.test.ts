import { describe, expect, it } from "vitest";
import { averageOf, buildDays, cutoffRecord, frequentWrong, kstDateOf, kstStartIso, meaningsLine, recordRange } from "./records";

describe("공부 기록 기간", () => {
  const now = new Date("2026-12-02T16:30:00Z"); // 한국 시간 12/3 01:30
  it("end 가 없거나 미래면 오늘(KST)까지 7일", () => {
    expect(recordRange(null, now)).toEqual({ start: "2026-11-27", end: "2026-12-03", today: "2026-12-03" });
    expect(recordRange("2026-12-10", now).end).toBe("2026-12-03");
    expect(recordRange("엉터리", now).end).toBe("2026-12-03");
  });
  it("지난 날짜를 주면 그날까지 7일", () => {
    expect(recordRange("2026-11-26", now)).toMatchObject({ start: "2026-11-20", end: "2026-11-26" });
  });
  it("KST 날짜 경계", () => {
    expect(kstStartIso("2026-12-01")).toBe("2026-11-30T15:00:00Z");
    expect(kstDateOf("2026-11-30T14:59:59Z")).toBe("2026-11-30");
    expect(kstDateOf("2026-11-30T15:00:00Z")).toBe("2026-12-01");
  });
});

describe("날마다 횟수", () => {
  it("시험·외우기를 한국 시간 날짜로 센다", () => {
    const days = buildDays(
      "2026-11-30",
      "2026-12-06",
      ["2026-11-30T15:10:00Z", "2026-12-01T03:00:00Z", "2026-11-29T10:00:00Z"],
      ["2026-12-05T23:00:00Z"],
    );
    expect(days).toHaveLength(7);
    expect(days[1]).toEqual({ date: "2026-12-01", tests: 2, studies: 0 });
    expect(days[0]).toEqual({ date: "2026-11-30", tests: 0, studies: 0 });
    expect(days[6]).toEqual({ date: "2026-12-06", tests: 0, studies: 1 });
  });
});

describe("정답률", () => {
  it("시험 여러 개는 전체 문제 수로 합쳐 계산한다", () => {
    expect(averageOf([{ correctCount: 27, total: 30 }, { correctCount: 5, total: 10 }])).toBe(80);
    expect(averageOf([])).toBeNull();
  });
});

const row = (text: string, wrongCount: number, lastSeenAt: string, extra = {}) => ({
  text,
  language: "en" as const,
  meanings: `명사 ${text}뜻`,
  wrongCount,
  correctCount: 1,
  lastCorrect: false,
  lastSeenAt,
  ...extra,
});

describe("자주 틀리는 단어", () => {
  it("틀린 횟수 많은 순, 같으면 최근 순. 안 틀린 단어는 빠진다", () => {
    const list = frequentWrong([
      row("gift", 1, "2026-12-01T00:00:00Z"),
      row("river", 3, "2026-11-30T00:00:00Z"),
      row("apple", 1, "2026-12-02T00:00:00Z"),
      row("quiet", 0, "2026-12-02T00:00:00Z"),
    ]);
    expect(list.map((w) => w.text)).toEqual(["river", "apple", "gift"]);
  });
  it("같은 철자(다른 Day)는 합친다", () => {
    const list = frequentWrong([
      row("Gift", 1, "2026-12-01T00:00:00Z"),
      row("gift", 2, "2026-12-02T00:00:00Z", { lastCorrect: true }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ text: "Gift", wrongCount: 3, correctCount: 2, lastCorrect: true });
  });
});

describe("뜻 한 줄", () => {
  it("같은 품사는 묶는다", () => {
    expect(
      meaningsLine([
        ["명사", "선물"],
        ["명사", "현재"],
        ["동사", "(~을) 주다"],
      ]),
    ).toBe("명사 선물, 현재 · 동사 (~을) 주다");
  });
});

/** N차 시험 (20문제). correctCount 가 null 이면 아직 안 봄 */
const attemptOf = (attempt: number, correctCount: number | null) => ({
  id: attempt,
  testNumber: attempt,
  attempt,
  finished: correctCount !== null,
  correctCount: correctCount ?? 0,
  total: 20,
});

describe("커트라인 시험 (#70)", () => {
  const root = { id: 1, testNumber: 1, testDate: "2026-12-02", dayLabels: ["Day 1"], passScore: 80 };
  const t = attemptOf;
  it("몇 번째에 통과했는지와 회차별 점수", () => {
    const r = cutoffRecord(root, [t(2, 17), t(1, 12)], "2026-12-02");
    expect(r).toMatchObject({ status: "passed", passedAt: 2 });
    expect(r.attempts.map((a) => [a.attempt, a.score, a.passed])).toEqual([
      [1, 60, false],
      [2, 85, true],
    ]);
  });
  it("오늘은 진행 중, 날짜가 지나면 통과 못 함, 미래는 아직 안 봄", () => {
    expect(cutoffRecord(root, [t(1, 12), t(2, null)], "2026-12-02")).toMatchObject({ status: "open", passedAt: null });
    expect(cutoffRecord(root, [t(1, 12), t(2, null)], "2026-12-03")).toMatchObject({ status: "failed" });
    expect(cutoffRecord(root, [t(1, null)], "2026-12-01")).toMatchObject({ status: "waiting" });
  });
});
