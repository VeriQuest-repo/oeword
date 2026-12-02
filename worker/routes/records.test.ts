import { describe, expect, it } from "vitest";
import { addMember } from "../db/family";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies } from "./testing/api";

// 공부 기록 (#17). 직접 만든 짧은 예시 단어만 씁니다 (CLAUDE.md 6장). NOW = 2026-11-24 14:00 KST
async function setup() {
  const { db } = createTestDb();
  const ctx = await familyWithCookies(db);
  const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: ctx.guardian })).body.book
    .id as number;
  const d1 = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: ctx.guardian })).body.day.id as number;
  const words = [
    { text: "apple", senses: [{ pos: "명사", meanings: ["사과"] }] },
    { text: "brave", senses: [{ pos: "형용사", meanings: ["용감한"] }] },
    { text: "gift", senses: [{ pos: "명사", meanings: ["선물"] }, { pos: "동사", meanings: ["주다"] }] },
    { text: "river", senses: [{ pos: "명사", meanings: ["강"] }] },
  ];
  const added = await call(db, `/api/days/${d1}/words/bulk`, { method: "POST", body: { words }, cookie: ctx.guardian });
  const ids = Object.fromEntries(added.body.words.map((w: { id: number; text: string }) => [w.text, w.id])) as Record<string, number>;
  return { db, ...ctx, d1, ids };
}

describe("공부 기록", () => {
  it("화면 시험·종이 시험·외우기를 한 주 기록으로 모아 보여 준다", async () => {
    const { db, guardian, student, kid, d1, ids } = await setup();
    // 화면 시험: apple 맞음, gift 틀림 (어제 저녁 KST 시작은 막히므로 오늘 오전 시작)
    const startedAt = "2026-11-24T01:00:00Z"; // 10:00 KST
    await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: {
        mode: "full",
        direction: "en_ko",
        firstLetterHint: false,
        dayIds: [d1],
        startedAt,
        items: [
          { wordId: ids.apple, direction: "en_ko", answer: { 명사: "사과" } },
          { wordId: ids.gift, direction: "en_ko", answer: { 명사: "선물", 동사: "받다" } },
        ],
      },
    });
    // 종이 시험 4문제: 2번 틀림
    const paper = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: { mode: "full", direction: "en_ko", firstLetterHint: false, testDate: "2026-11-24", dayIds: [d1] },
    });
    const sheet = await call(db, `/api/tests/${paper.body.id}/sheet`, { cookie: guardian });
    const secondWord = sheet.body.questions[1].text as string;
    await call(db, `/api/tests/${paper.body.id}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [2] } });
    // 외우기 한 단계 완료
    await call(db, "/api/study/completions", {
      method: "POST",
      cookie: student,
      body: { stage: "blind", direction: "en_ko", dayIds: [d1], wordCount: 4 },
    });

    const res = await call(db, `/api/students/${kid.id}/records`, { cookie: guardian });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ studentId: kid.id, start: "2026-11-18", end: "2026-11-24", today: "2026-11-24", studiedDays: 1 });
    expect(res.body.days).toHaveLength(7);
    expect(res.body.days[6]).toEqual({ date: "2026-11-24", tests: 2, studies: 1 });
    // 최근 것부터: 종이 시험(05:00Z) → 화면 시험(01:00Z)
    expect(res.body.tests.map((t: { medium: string }) => t.medium)).toEqual(["paper", "screen"]);
    expect(res.body.tests[0]).toMatchObject({ correctCount: 3, total: 4, wrongWords: [secondWord], dayLabels: ["Day 1"] });
    expect(res.body.tests[1]).toMatchObject({ correctCount: 1, total: 2, wrongWords: ["gift"] });
    // (1 + 3) / (2 + 4) = 67%
    expect(res.body.average).toBe(67);
    expect(res.body.previousAverage).toBeNull();
    // 자주 틀리는 단어: gift 는 두 번 다 틀렸으면 2회, 뜻은 품사와 함께
    const gift = res.body.frequentWrong.find((w: { text: string }) => w.text === "gift");
    expect(gift).toMatchObject({ meanings: "명사 선물 · 동사 주다", lastCorrect: secondWord !== "gift" });
    expect(res.body.frequentWrong[0].wrongCount).toBeGreaterThanOrEqual(1);

    // 학생 본인도 볼 수 있음
    expect((await call(db, `/api/students/${kid.id}/records`, { cookie: student })).status).toBe(200);
  });

  it("지난 주를 고르면 그 주만 보이고, 미래 날짜는 오늘로 당긴다", async () => {
    const { db, student, guardian, kid, d1, ids } = await setup();
    await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: {
        mode: "full",
        direction: "en_ko",
        firstLetterHint: false,
        dayIds: [d1],
        startedAt: "2026-11-24T01:00:00Z",
        items: [{ wordId: ids.apple, direction: "en_ko", answer: { 명사: "사과" } }],
      },
    });
    const last = await call(db, `/api/students/${kid.id}/records?end=2026-11-17`, { cookie: guardian });
    expect(last.body).toMatchObject({ start: "2026-11-11", end: "2026-11-17", tests: [], average: null, studiedDays: 0 });
    // 그 다음 주(11/18~11/24)를 보면 앞 7일(11/11~11/17)은 시험이 없음
    const next = await call(db, `/api/students/${kid.id}/records?end=2026-12-01`, { cookie: guardian });
    expect(next.body).toMatchObject({ start: "2026-11-18", end: "2026-11-24", today: "2026-11-24", average: 100, previousAverage: null });
  });

  it("다른 학생의 기록은 학생이 볼 수 없다", async () => {
    const { db, student, family } = await setup();
    const other = await addMember(db, { familyId: family.id, name: "둘째", role: "student", sortOrder: 2 });
    expect((await call(db, `/api/students/${other.id}/records`, { cookie: student })).status).toBe(403);
    expect((await call(db, `/api/students/${other.id}/records`)).status).toBe(401);
  });

  it("커트라인 시험은 처음 시험과 재시험을 묶어 몇 번째에 통과했는지 보여 준다 (#70)", async () => {
    const { db } = createTestDb();
    const { guardian, kid } = await familyWithCookies(db);
    const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: guardian })).body.book.id;
    const d1 = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: guardian })).body.day.id;
    const words = Array.from({ length: 5 }, (_, i) => ({ text: `word${i}`, senses: [{ pos: "명사", meanings: [`뜻${i}`] }] }));
    await call(db, `/api/days/${d1}/words/bulk`, { method: "POST", body: { words }, cookie: guardian });
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: { mode: "full", direction: "en_ko", firstLetterHint: false, testDate: "2026-11-24", passScore: 80, dayIds: [d1] },
    });
    // 1차 종이 결과 3/5 = 60점 → 재시험 2차, 2차 5/5 통과
    const first = await call(db, `/api/tests/${made.body.id}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [1, 2] } });
    await call(db, `/api/tests/${first.body.retake.id}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [] } });

    const res = await call(db, `/api/students/${kid.id}/records`, { cookie: guardian });
    expect(res.body.cutoffTests).toHaveLength(1);
    expect(res.body.cutoffTests[0]).toMatchObject({ id: made.body.id, testDate: "2026-11-24", passScore: 80, status: "passed", passedAt: 2, dayLabels: ["Day 1"] });
    expect(res.body.cutoffTests[0].attempts.map((a: { score: number }) => a.score)).toEqual([60, 100]);
    expect(res.body.tests.map((t: { attempt: number }) => t.attempt).toSorted()).toEqual([1, 2]);
  });
});
