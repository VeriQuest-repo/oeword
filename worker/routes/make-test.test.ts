import { describe, expect, it } from "vitest";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies, NOW } from "./testing/api";

// 직접 만든 짧은 예시 단어만 씁니다 (CLAUDE.md 6장).
async function setup() {
  const { db, sqlite } = createTestDb();
  const ctx = await familyWithCookies(db);
  const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: ctx.guardian })).body
    .book.id as number;
  const d1 = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: ctx.guardian })).body.day.id as number;
  const d2 = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: ctx.guardian })).body.day.id as number;
  const words = Array.from({ length: 40 }, (_, i) => ({ text: `word${i}`, senses: [{ pos: "명사", meanings: [`뜻${i}`] }] }));
  await call(db, `/api/days/${d1}/words/bulk`, { method: "POST", body: { words: words.slice(0, 20) }, cookie: ctx.guardian });
  await call(db, `/api/days/${d2}/words/bulk`, { method: "POST", body: { words: words.slice(20) }, cookie: ctx.guardian });
  return { db, sqlite, ...ctx, bookId, d1, d2 };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 쿼리마다 한 번 다른 작업에 차례를 넘기는 D1. 동시에 들어온 요청이 실제처럼 섞여 실행됩니다 (#89). */
function slowDb(db: D1Database): D1Database {
  const wrap = (stmt: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(stmt, {
      get(target, key) {
        if (key === "bind") return (...values: unknown[]) => wrap(target.bind(...values));
        if (key === "first" || key === "all" || key === "run" || key === "raw") {
          return async (...args: unknown[]) => {
            await tick();
            return (target[key] as (...a: unknown[]) => unknown).apply(target, args);
          };
        }
        return Reflect.get(target, key);
      },
    });
  return new Proxy(db, {
    get(target, key) {
      if (key === "prepare") return (sql: string) => wrap(target.prepare(sql));
      if (key === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          await tick();
          return target.batch(statements);
        };
      }
      return Reflect.get(target, key);
    },
  });
}

const make = (dayIds: number[], extra: Record<string, unknown> = {}) => ({
  mode: "smart",
  count: 30,
  direction: "en_ko",
  firstLetterHint: false,
  testDate: "2026-11-24", // NOW 의 한국 날짜
  passScore: 80,
  dayIds,
  ...extra,
});

describe("시험 만들기", () => {
  it("보호자가 스마트 출제로 30문제 화면 시험을 만들면 학생의 '오늘 시험'에 뜬다", async () => {
    const { db, guardian, student, kid, d1, d2 } = await setup();
    const res = await call(db, `/api/students/${kid.id}/tests`, { method: "POST", cookie: guardian, body: make([d1, d2]) });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ testNumber: 1, total: 30, counts: { wrong: 0, new: 30, old: 0 } });

    const pending = await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: student });
    expect(pending.body.tests).toHaveLength(1);
    expect(pending.body.tests[0]).toMatchObject({
      mode: "smart",
      medium: "screen",
      finishedAt: null,
      total: 30,
      correctCount: 0,
      testDate: "2026-11-24",
      passScore: 80,
      attempt: 1,
      retakeOf: null,
    });
    // 아직 안 본 시험은 지난 시험 목록에 없음
    expect((await call(db, `/api/tests?studentId=${kid.id}`, { cookie: student })).body.tests).toEqual([]);

    const sheet = await call(db, `/api/tests/${res.body.id}/sheet`, { cookie: student });
    expect(sheet.status).toBe(200);
    expect(sheet.body).toMatchObject({ testNumber: 1, medium: "screen", dayLabels: ["Day 1", "Day 2"], passScore: 80 });
    expect(sheet.body.questions).toHaveLength(30);
    expect(sheet.body.questions[0]).toMatchObject({ direction: "en_ko", senses: [{ pos: "명사" }] });
  });

  it("학생이 풀면 그 시험에 채점이 남고, 다음 스마트 출제에 틀린 단어가 모두 들어간다", async () => {
    const { db, guardian, student, kid, d1, d2 } = await setup();
    // 커트라인 0점: 재시험 없이 보기 (재시험은 아래 '커트라인과 재시험')
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1, d2], { passScore: 0 }),
    });
    const sheet = (await call(db, `/api/tests/${made.body.id}/sheet`, { cookie: student })).body;
    // 앞 10문제만 맞게 쓰고 나머지는 비움 → 20개 틀림
    const items = sheet.questions.map((q: { wordId: number; senses: { pos: string; meanings: string[] }[] }, i: number) => ({
      wordId: q.wordId,
      direction: "en_ko",
      answer: i < 10 ? { 명사: q.senses[0]!.meanings[0] } : {},
    }));
    const startedAt = new Date(NOW.getTime() - 10 * 60 * 1000).toISOString();
    const done = await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: { testId: made.body.id, mode: "smart", direction: "en_ko", firstLetterHint: false, dayIds: [d1], startedAt, items },
    });
    expect(done.status).toBe(201);
    expect(done.body).toMatchObject({ id: made.body.id, testNumber: 1, mode: "smart", correctCount: 10, total: 30, dayLabels: ["Day 1", "Day 2"] });
    expect(done.body.createdAt).toBe("2026-11-24T04:50:00Z");

    const history = await call(db, `/api/tests?studentId=${kid.id}`, { cookie: student });
    expect(history.body.tests).toHaveLength(1);
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=1`, { cookie: student })).body.tests).toEqual([]);

    // 다시 보내면 막음
    const again = await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: { testId: made.body.id, mode: "smart", direction: "en_ko", dayIds: [d1], startedAt, items },
    });
    expect(again.status).toBe(409);

    // 다음 스마트 출제: 틀린 20개 모두 + 남은 10자리 중 1/5(6개)는 맞힌 단어, 나머지 4개는 처음 보는 단어
    const next = await call(db, `/api/students/${kid.id}/tests`, { method: "POST", cookie: guardian, body: make([d1, d2]) });
    expect(next.body).toMatchObject({ testNumber: 2, total: 30, counts: { wrong: 20, new: 4, old: 6 } });
  });

  it("전체 출제, 미래 날짜·출력, 지우기, 권한", async () => {
    const { db, guardian, student, kid, mom, d1 } = await setup();
    const full = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1], { mode: "full", direction: "mixed", firstLetterHint: true, testDate: "2026-11-26", passScore: 90 }),
    });
    expect(full.body).toMatchObject({ total: 20, counts: null });
    const sheet = (await call(db, `/api/tests/${full.body.id}/sheet`, { cookie: guardian })).body;
    // 모든 시험은 화면으로 보냅니다
    expect(sheet).toMatchObject({ medium: "screen", firstLetterHint: true, direction: "mixed", testDate: "2026-11-26", passScore: 90 });
    const dirs = sheet.questions.map((q: { direction: string }) => q.direction);
    expect(dirs.filter((d: string) => d === "ko_en")).toHaveLength(10);

    // 미래 날짜 시험은 오늘의 시험에 아직 안 나옴 (그날 뜸). 보호자의 아직 안 본 시험에는 나옴
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: student })).body.tests).toEqual([]);
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=1`, { cookie: guardian })).body.tests).toHaveLength(1);

    // 출력하면 체크할 종이 시험에 나옴. 출력은 관리 권한만
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=paper`, { cookie: guardian })).body.tests).toEqual([]);
    expect((await call(db, `/api/tests/${full.body.id}/printed`, { method: "POST", cookie: student })).status).toBe(403);
    expect((await call(db, `/api/tests/${full.body.id}/printed`, { method: "POST", cookie: guardian })).status).toBe(200);
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=paper`, { cookie: guardian })).body.tests).toHaveLength(1);

    // 잘못된 날짜·커트라인은 막음
    expect(
      (await call(db, `/api/students/${kid.id}/tests`, { method: "POST", cookie: guardian, body: make([d1], { testDate: "내일" }) })).status,
    ).toBe(400);
    expect(
      (await call(db, `/api/students/${kid.id}/tests`, { method: "POST", cookie: guardian, body: make([d1], { passScore: 120 }) })).status,
    ).toBe(400);
    // 지난 날짜(어제)는 막음 (#82): 화면을 켜 둔 채 날이 바뀌어 남은 어제 날짜
    const past = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1], { testDate: "2026-11-23" }),
    });
    expect(past.status).toBe(400);
    expect(past.body).toMatchObject({ error: "past_test_date" });

    // 학생은 시험을 만들거나 지울 수 없음 (보호자 관리)
    expect((await call(db, `/api/students/${kid.id}/tests`, { method: "POST", cookie: student, body: make([d1]) })).status).toBe(403);
    expect((await call(db, `/api/tests/${full.body.id}`, { method: "DELETE", cookie: student })).status).toBe(403);
    // 보호자에게는 시험을 만들 수 없음
    expect((await call(db, `/api/students/${mom.id}/tests`, { method: "POST", cookie: guardian, body: make([d1]) })).status).toBe(404);

    expect((await call(db, `/api/tests/${full.body.id}`, { method: "DELETE", cookie: guardian })).status).toBe(200);
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=1`, { cookie: guardian })).body.tests).toEqual([]);
  });

  it("기본 문제 수 설정", async () => {
    const { db, guardian, student } = await setup();
    expect((await call(db, "/api/settings", { cookie: student })).body).toEqual({ questionCount: 30 });
    expect((await call(db, "/api/settings", { method: "PATCH", cookie: guardian, body: { questionCount: 45 } })).status).toBe(400);
    expect((await call(db, "/api/settings", { method: "PATCH", cookie: student, body: { questionCount: 40 } })).status).toBe(403);
    expect((await call(db, "/api/settings", { method: "PATCH", cookie: guardian, body: { questionCount: 40 } })).body).toEqual({
      questionCount: 40,
    });
  });
});

describe("커트라인과 재시험 (#69)", () => {
  type Q = { wordId: number; senses: { pos: string; meanings: string[] }[] };
  /** 앞 right 문제만 맞게 쓰고 나머지는 비워 제출 */
  async function solve(db: D1Database, cookie: string, testId: number, right: number) {
    const sheet = (await call(db, `/api/tests/${testId}/sheet`, { cookie })).body;
    const items = sheet.questions.map((q: Q, i: number) => ({
      wordId: q.wordId,
      direction: "en_ko",
      answer: i < right ? { 명사: q.senses[0]!.meanings[0] } : {},
    }));
    return call(db, "/api/tests", {
      method: "POST",
      cookie,
      body: { testId, mode: "full", direction: "en_ko", firstLetterHint: false, dayIds: sheet.dayIds, startedAt: "2026-11-24T04:50:00Z", items },
    });
  }

  it("커트라인 미만이면 같은 단어로 재시험이 오늘의 시험에 생기고, 통과할 때까지 이어진다", async () => {
    const { db, guardian, student, kid, d1 } = await setup();
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1], { mode: "full", passScore: 80 }),
    });
    const firstWords = (await call(db, `/api/tests/${made.body.id}/sheet`, { cookie: student })).body.questions
      .map((q: Q) => q.wordId)
      .toSorted();

    // 1차 15/20 = 75점 → 재시험 2차
    const first = await solve(db, student, made.body.id, 15);
    expect(first.body).toMatchObject({ passed: false, passScore: 80, attempt: 1, retake: { attempt: 2, pending: true } });
    const today = (await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: student })).body.tests;
    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({ id: first.body.retake.id, attempt: 2, retakeOf: made.body.id, passScore: 80, testDate: "2026-11-24" });
    const retakeWords = (await call(db, `/api/tests/${first.body.retake.id}/sheet`, { cookie: student })).body.questions
      .map((q: Q) => q.wordId)
      .toSorted();
    expect(retakeWords).toEqual(firstWords);

    // 2차 10/20 → 3차, 3차 16/20 = 80점 통과
    const second = await solve(db, student, first.body.retake.id, 10);
    expect(second.body).toMatchObject({ passed: false, attempt: 2, retake: { attempt: 3 } });
    const third = await solve(db, student, second.body.retake.id, 16);
    expect(third.body).toMatchObject({ passed: true, attempt: 3, retake: null });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: student })).body.tests).toEqual([]);

    // 지난 결과를 다시 열면 다음 재시험이 함께 보임
    const opened = await call(db, `/api/tests/${made.body.id}`, { cookie: guardian });
    expect(opened.body).toMatchObject({ passed: false, retake: { attempt: 2, pending: false } });
  });

  it("채점을 여러 번 눌러 요청이 동시에 와도 한 번만 저장하고 재시험은 하나만 만든다 (#89)", async () => {
    const { db, sqlite, guardian, student, kid, d1 } = await setup();
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1], { mode: "full", passScore: 80 }),
    });
    // 1차 10/20 = 50점, 같은 답을 동시에 세 번 보냄
    const sheet = (await call(db, `/api/tests/${made.body.id}/sheet`, { cookie: student })).body;
    const body = {
      testId: made.body.id,
      mode: "full",
      direction: "en_ko",
      firstLetterHint: false,
      dayIds: sheet.dayIds,
      startedAt: "2026-11-24T04:50:00Z",
      items: sheet.questions.map((q: Q, i: number) => ({
        wordId: q.wordId,
        direction: "en_ko",
        answer: i < 10 ? { 명사: q.senses[0]!.meanings[0] } : {},
      })),
    };
    // 실제 D1 처럼 쿼리마다 잠깐 기다리게 해서 세 요청이 서로 섞여 실행되게 함
    const slow = slowDb(db);
    const results = await Promise.all([1, 2, 3].map(() => call(slow, "/api/tests", { method: "POST", cookie: student, body })));
    const ok = results.filter((r) => r.status < 300);
    expect(ok.length).toBeGreaterThan(0);
    // 늦게 온 요청은 같은 결과를 받거나 '이미 채점한 시험'(409)
    expect(results.every((r) => r.status < 300 || r.status === 409)).toBe(true);
    for (const r of ok) {
      expect(r.body).toMatchObject({ passed: false, attempt: 1, retake: { attempt: 2, pending: true } });
    }
    expect(new Set(ok.map((r) => r.body.retake.id)).size).toBe(1);
    const today = (await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: student })).body.tests;
    expect(today).toHaveLength(1);
    // 단어별 기록도 한 번만 쌓임
    const stat = sqlite
      .prepare("SELECT sum(correct_count) AS correct, sum(wrong_count) AS wrong FROM word_stat WHERE student_id = ?")
      .get(kid.id);
    expect(stat).toEqual({ correct: 10, wrong: 10 });
  });

  it("종이로 본 시험도 결과를 넣으면 재시험이 생기고, 고쳐서 통과하면 안 본 재시험은 지운다", async () => {
    const { db, guardian, kid, d1 } = await setup();
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: make([d1], { mode: "full", passScore: 90 }),
    });
    const failed = await call(db, `/api/tests/${made.body.id}/paper-result`, {
      method: "PUT",
      cookie: guardian,
      body: { wrongPositions: [1, 2, 3] },
    });
    expect(failed.body).toMatchObject({ medium: "paper", passed: false, retake: { attempt: 2, pending: true } });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: guardian })).body.tests).toHaveLength(1);

    const fixed = await call(db, `/api/tests/${made.body.id}/paper-result`, {
      method: "PUT",
      cookie: guardian,
      body: { wrongPositions: [1] },
    });
    expect(fixed.body).toMatchObject({ passed: true, retake: null });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=today`, { cookie: guardian })).body.tests).toEqual([]);
  });

  it("커트라인이 없는 시험(셀프 테스트)은 재시험을 만들지 않는다", async () => {
    const { db, student, kid, d1 } = await setup();
    const sheet = await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: {
        mode: "full",
        direction: "en_ko",
        firstLetterHint: false,
        dayIds: [d1],
        startedAt: "2026-11-24T04:50:00Z",
        items: [{ wordId: 1, direction: "en_ko", answer: {} }],
      },
    });
    expect(sheet.body).toMatchObject({ passed: null, retake: null, passScore: null, testDate: null });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=1`, { cookie: student })).body.tests).toEqual([]);
  });
});
