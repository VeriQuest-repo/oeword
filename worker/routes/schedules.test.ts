import { describe, expect, it } from "vitest";
import { addMember } from "../db/family";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies } from "./testing/api";

// NOW = 2026-11-24 (화) 한국 시간 14시
async function setup(options: { manageMode?: "guardian" | "self" } = {}) {
  const { db } = createTestDb();
  const ctx = await familyWithCookies(db, options);
  const cookie = options.manageMode === "self" ? ctx.student : ctx.guardian;
  const book = await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie });
  const bookId = book.body.book.id as number;
  const dayIds: number[] = [];
  for (let i = 0; i < 6; i++) {
    dayIds.push((await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie })).body.day.id);
  }
  return { db, ...ctx, bookId, dayIds };
}

const TUE_THU = 4 | 16;

describe("학원 일정", () => {
  it("보호자가 일정을 저장하면 다음 수업 범위가 자동으로 밀려 나온다", async () => {
    const { db, guardian, kid, bookId, dayIds } = await setup();
    const res = await call(db, `/api/students/${kid.id}/schedule`, {
      method: "PUT",
      cookie: guardian,
      body: { bookId, weekdays: TUE_THU, startDate: "2026-11-24", startDayNumber: 2 },
    });
    expect(res.status).toBe(200);
    expect(res.body.schedule).toMatchObject({
      studentId: kid.id,
      bookTitle: "예시 단어장",
      today: "2026-11-24",
      daysPerTest: 3,
      todayLesson: { date: "2026-11-24", dayNumbers: [2, 3, 4] },
    });
    const upcoming = res.body.schedule.upcoming;
    // 한 달치 (11/25 ~ 12/25)
    expect(upcoming.map((l: { date: string }) => l.date)).toEqual([
      "2026-11-26",
      "2026-12-01",
      "2026-12-03",
      "2026-12-08",
      "2026-12-10",
      "2026-12-15",
      "2026-12-17",
      "2026-12-22",
      "2026-12-24",
    ]);
    // 목요일 Day 3·4·5 → 단어장의 실제 Day 로 이어짐. 없는 Day 7·8 은 dayId null
    expect(upcoming[0].days).toEqual([
      { dayNumber: 3, dayId: dayIds[2] },
      { dayNumber: 4, dayId: dayIds[3] },
      { dayNumber: 5, dayId: dayIds[4] },
    ]);
    expect(upcoming[3].days.at(-1)).toEqual({ dayNumber: 8, dayId: null });

  });

  it("학생은 자기 일정만 보고, 일정을 바꿀 수 없다 (보호자 관리)", async () => {
    const { db, family, guardian, student, kid, bookId } = await setup();
    const kid2 = await addMember(db, { familyId: family.id, name: "둘째", role: "student", sortOrder: 2 });
    const body = { bookId, weekdays: TUE_THU, startDate: "2026-11-24", startDayNumber: 1 };
    await call(db, `/api/students/${kid.id}/schedule`, { method: "PUT", cookie: guardian, body });
    await call(db, `/api/students/${kid2.id}/schedule`, { method: "PUT", cookie: guardian, body });

    const all = await call(db, "/api/schedules", { cookie: guardian });
    expect(all.body.schedules.map((s: { studentId: number }) => s.studentId)).toEqual([kid.id, kid2.id]);
    const mine = await call(db, "/api/schedules", { cookie: student });
    expect(mine.body.schedules.map((s: { studentId: number }) => s.studentId)).toEqual([kid.id]);

    const denied = await call(db, `/api/students/${kid.id}/schedule`, { method: "PUT", cookie: student, body });
    expect(denied.status).toBe(403);
  });

  it("혼자 관리면 학생이 일정을 정한다", async () => {
    const { db, student, kid, bookId } = await setup({ manageMode: "self" });
    const res = await call(db, `/api/students/${kid.id}/schedule`, {
      method: "PUT",
      cookie: student,
      body: { bookId, weekdays: TUE_THU, startDate: "2026-11-26", startDayNumber: 1, daysPerTest: 2 },
    });
    expect(res.status).toBe(200);
    expect(res.body.schedule.todayLesson).toBeNull();
    expect(res.body.schedule.upcoming[0]).toMatchObject({ date: "2026-11-26", dayNumbers: [1, 2] });
  });

  it("잘못된 입력·다른 가족·보호자를 막고, 지우기도 된다", async () => {
    const { db, guardian, mom, kid, bookId } = await setup();
    const ok = { bookId, weekdays: TUE_THU, startDate: "2026-11-24", startDayNumber: 1 };
    const wed = await call(db, `/api/students/${kid.id}/schedule`, {
      method: "PUT",
      cookie: guardian,
      body: { ...ok, startDate: "2026-11-25" },
    });
    expect(wed.status).toBe(400);
    expect(wed.body.message).toContain("화·목");
    const noBook = await call(db, `/api/students/${kid.id}/schedule`, { method: "PUT", cookie: guardian, body: { ...ok, bookId: 999 } });
    expect(noBook.status).toBe(404);
    const toGuardian = await call(db, `/api/students/${mom.id}/schedule`, { method: "PUT", cookie: guardian, body: ok });
    expect(toGuardian.status).toBe(404);

    await call(db, `/api/students/${kid.id}/schedule`, { method: "PUT", cookie: guardian, body: ok });
    const del = await call(db, `/api/students/${kid.id}/schedule`, { method: "DELETE", cookie: guardian });
    expect(del.status).toBe(200);
    expect((await call(db, "/api/schedules", { cookie: guardian })).body.schedules).toEqual([]);
  });

  it("휴강하면 그날 범위가 다음 수업으로 넘어가고, 취소하면 되돌아온다 (#72)", async () => {
    const { db, guardian, student, kid, bookId } = await setup();
    await call(db, `/api/students/${kid.id}/schedule`, {
      method: "PUT",
      cookie: guardian,
      body: { bookId, weekdays: TUE_THU, startDate: "2026-11-24", startDayNumber: 2 },
    });
    const skip = (date: string, cancelled: boolean, cookie = guardian) =>
      call(db, `/api/students/${kid.id}/schedule/skip`, { method: "PUT", cookie, body: { date, cancelled } });

    const res = await skip("2026-11-26", true);
    expect(res.status).toBe(200);
    expect(res.body.schedule.cancelled).toEqual(["2026-11-26"]);
    expect(res.body.schedule.upcoming.slice(0, 2)).toMatchObject([
      { date: "2026-12-01", dayNumbers: [3, 4, 5] },
      { date: "2026-12-03", dayNumbers: [4, 5, 6] },
    ]);
    // 일정을 다시 저장해도 휴강은 남음
    const saved = await call(db, `/api/students/${kid.id}/schedule`, {
      method: "PUT",
      cookie: guardian,
      body: { bookId, weekdays: TUE_THU, startDate: "2026-11-24", startDayNumber: 2 },
    });
    expect(saved.body.schedule.cancelled).toEqual(["2026-11-26"]);

    // 수업 요일이 아닌 날·권한 없음은 막음
    expect((await skip("2026-11-25", true)).status).toBe(400);
    expect((await skip("2026-11-26", false, student)).status).toBe(403);

    const undone = await skip("2026-11-26", false);
    expect(undone.body.schedule.cancelled).toEqual([]);
    expect(undone.body.schedule.upcoming[0]).toMatchObject({ date: "2026-11-26", dayNumbers: [3, 4, 5] });
  });
});
