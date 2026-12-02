import { describe, expect, it } from "vitest";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies } from "./testing/api";

// 종이 시험 결과 체크 (#16). 직접 만든 짧은 예시 단어만 씁니다 (CLAUDE.md 6장).
async function setup(options: { manageMode?: "guardian" | "self" } = {}) {
  const { db } = createTestDb();
  const ctx = await familyWithCookies(db, options);
  const manager = options.manageMode === "self" ? ctx.student : ctx.guardian;
  const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: manager })).body.book
    .id as number;
  const d1 = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: manager })).body.day.id as number;
  const words = Array.from({ length: 10 }, (_, i) => ({ text: `word${i}`, senses: [{ pos: "명사", meanings: [`뜻${i}`] }] }));
  await call(db, `/api/days/${d1}/words/bulk`, { method: "POST", body: { words }, cookie: manager });
  const made = await call(db, `/api/students/${ctx.kid.id}/tests`, {
    method: "POST",
    cookie: manager,
    body: { mode: "full", direction: "en_ko", firstLetterHint: false, testDate: "2026-11-24", passScore: 80, dayIds: [d1] },
  });
  // 모든 시험은 화면으로 보내고, 출력해서 종이로 본 시험은 결과를 입력합니다 (#68)
  await call(db, `/api/tests/${made.body.id}/printed`, { method: "POST", cookie: manager });
  return { db, ...ctx, manager, d1, testId: made.body.id as number, testNumber: made.body.testNumber as number };
}

/** 문제 번호 → 단어 철자 */
async function wordsByPosition(db: D1Database, cookie: string, testId: number): Promise<string[]> {
  const sheet = await call(db, `/api/tests/${testId}/sheet`, { cookie });
  return sheet.body.questions.map((q: { text: string }) => q.text);
}

async function reviewTexts(db: D1Database, cookie: string, studentId: number): Promise<string[]> {
  const res = await call(db, `/api/review-words?studentId=${studentId}`, { cookie });
  return res.body.words.map((w: { text: string }) => w.text).toSorted();
}

describe("종이 시험 결과 체크", () => {
  it("시험 번호로 찾아 틀린 문제만 보내면 화면 시험과 같은 기록에 남고 다시 볼 단어에 들어간다", async () => {
    const { db, guardian, kid, testId, testNumber } = await setup();
    const found = await call(db, `/api/tests?studentId=${kid.id}&number=${testNumber}`, { cookie: guardian });
    expect(found.body.tests).toHaveLength(1);
    expect(found.body.tests[0]).toMatchObject({ id: testId, medium: "screen", finishedAt: null });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=paper`, { cookie: guardian })).body.tests).toHaveLength(1);
    expect((await call(db, `/api/tests?studentId=${kid.id}&number=99`, { cookie: guardian })).body.tests).toEqual([]);

    const texts = await wordsByPosition(db, guardian, testId);
    const res = await call(db, `/api/tests/${testId}/paper-result`, {
      method: "PUT",
      cookie: guardian,
      body: { wrongPositions: [2, 5] },
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: testId, medium: "paper", correctCount: 8, total: 10 });
    expect(res.body.finishedAt).toBe("2026-11-24T05:00:00Z");
    expect(res.body.items.filter((item: { correct: boolean }) => !item.correct).map((item: { position: number }) => item.position)).toEqual([2, 5]);

    // 지난 시험 목록(화면 시험과 같은 곳)에 남음
    const history = await call(db, `/api/tests?studentId=${kid.id}`, { cookie: guardian });
    expect(history.body.tests).toHaveLength(1);
    expect(history.body.tests[0]).toMatchObject({ medium: "paper", correctCount: 8, total: 10 });
    expect((await call(db, `/api/tests?studentId=${kid.id}&pending=paper`, { cookie: guardian })).body.tests).toEqual([]);

    // 틀린 두 단어가 다시 볼 단어에
    expect(await reviewTexts(db, guardian, kid.id)).toEqual([texts[1], texts[4]].toSorted());
  });

  it("고치면 바뀐 문제만 맞음↔틀림이 바뀌고 다시 볼 단어도 따라 바뀐다", async () => {
    const { db, guardian, kid, testId } = await setup();
    const texts = await wordsByPosition(db, guardian, testId);
    await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [2, 5] } });
    const fixed = await call(db, `/api/tests/${testId}/paper-result`, {
      method: "PUT",
      cookie: guardian,
      body: { wrongPositions: [5, 7] },
    });
    expect(fixed.status).toBe(200);
    expect(fixed.body).toMatchObject({ correctCount: 8, total: 10 });
    // 채점 시각은 처음 체크한 때 그대로
    expect(fixed.body.finishedAt).toBe("2026-11-24T05:00:00Z");
    expect(await reviewTexts(db, guardian, kid.id)).toEqual([texts[4], texts[6]].toSorted());

    // 모두 맞음으로 고치면 다시 볼 단어가 없음
    await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [] } });
    expect(await reviewTexts(db, guardian, kid.id)).toEqual([]);
  });

  it("관리 권한이 없으면 저장할 수 없고, 학생이 화면에서 푼 시험·없는 번호는 막는다", async () => {
    const { db, guardian, student, kid, d1, testId } = await setup();
    const denied = await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: student, body: { wrongPositions: [] } });
    expect(denied.status).toBe(403);

    const bad = await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [11] } });
    expect(bad.status).toBe(400);
    const notList = await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: "2" } });
    expect(notList.status).toBe(400);

    const screen = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: { mode: "full", direction: "en_ko", firstLetterHint: false, testDate: "2026-11-24", dayIds: [d1] },
    });
    const sheet = (await call(db, `/api/tests/${screen.body.id}/sheet`, { cookie: student })).body;
    const solved = await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: {
        testId: screen.body.id,
        mode: "full",
        direction: "en_ko",
        firstLetterHint: false,
        dayIds: [d1],
        startedAt: "2026-11-24T04:50:00Z",
        items: sheet.questions.map((q: { wordId: number }) => ({ wordId: q.wordId, direction: "en_ko", answer: {} })),
      },
    });
    expect(solved.status).toBe(201);
    const res = await call(db, `/api/tests/${screen.body.id}/paper-result`, { method: "PUT", cookie: guardian, body: { wrongPositions: [] } });
    expect(res.status).toBe(409);
  });

  it("혼자 관리면 학생이 자기 종이 시험을 체크한다", async () => {
    const { db, student, testId } = await setup({ manageMode: "self" });
    const res = await call(db, `/api/tests/${testId}/paper-result`, { method: "PUT", cookie: student, body: { wrongPositions: [1] } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ correctCount: 9, total: 10 });
  });
});
