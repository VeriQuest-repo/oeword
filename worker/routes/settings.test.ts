import { describe, expect, it } from "vitest";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies } from "./testing/api";

// 관리 방식·구성원·가족 비밀번호 설정 (#18)
async function setup() {
  const { db, sqlite } = createTestDb();
  const ctx = await familyWithCookies(db);
  return { db, sqlite, ...ctx };
}

describe("관리 방식", () => {
  it("보호자가 혼자 관리로 바꾸면 메뉴와 서버 권한이 함께 학생에게 간다", async () => {
    const { db, guardian, student } = await setup();
    expect((await call(db, "/api/settings", { cookie: student })).body).toEqual({ manageMode: "guardian", questionCount: 30 });
    // 처음엔 학생이 단어장을 못 만든다
    expect((await call(db, "/api/books", { method: "POST", body: { title: "예시" }, cookie: student })).status).toBe(403);

    const changed = await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "self" }, cookie: guardian });
    expect(changed.body).toEqual({ manageMode: "self", questionCount: 30 });

    // 학생: 전체 메뉴와 관리 권한
    const kid = (await call(db, "/api/session", { cookie: student })).body;
    expect(kid).toMatchObject({ manageMode: "self", canManage: true });
    expect(kid.menu.map((m: { label: string }) => m.label)).toContain("단어장");
    expect((await call(db, "/api/books", { method: "POST", body: { title: "예시" }, cookie: student })).status).toBe(201);

    // 보호자: 홈·기록·설정만, 관리 권한 없음
    const mom = (await call(db, "/api/session", { cookie: guardian })).body;
    expect(mom).toMatchObject({ canManage: false });
    expect(mom.menu.map((m: { label: string }) => m.label)).toEqual(["홈", "기록", "설정"]);
    expect((await call(db, "/api/books", { method: "POST", body: { title: "예시2" }, cookie: guardian })).status).toBe(403);
    expect((await call(db, "/api/settings", { method: "PATCH", body: { questionCount: 40 }, cookie: guardian })).status).toBe(403);

    // 혼자 관리여도 보호자는 관리 방식을 되돌릴 수 있다
    const back = await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "guardian" }, cookie: guardian });
    expect(back.body.manageMode).toBe("guardian");
    expect((await call(db, "/api/session", { cookie: student })).body).toMatchObject({ canManage: false });
  });

  it("학생은 혼자 관리여도 관리 방식을 바꿀 수 없고, 문제 수는 바꿀 수 있다", async () => {
    const { db, guardian, student } = await setup();
    await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "self" }, cookie: guardian });
    expect((await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "guardian" }, cookie: student })).status).toBe(403);
    expect((await call(db, "/api/settings", { method: "PATCH", body: { questionCount: 40 }, cookie: student })).body).toEqual({
      manageMode: "self",
      questionCount: 40,
    });
  });

  it("잘못된 값은 400", async () => {
    const { db, guardian } = await setup();
    expect((await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "student" }, cookie: guardian })).status).toBe(400);
    expect((await call(db, "/api/settings", { method: "PATCH", body: {}, cookie: guardian })).status).toBe(400);
  });
});

describe("구성원", () => {
  it("보호자는 구성원을 추가하고 이름을 고친다. 같은 이름은 안 된다", async () => {
    const { db, guardian, kid } = await setup();
    const added = await call(db, "/api/members", { method: "POST", body: { name: " 둘째 ", role: "student" }, cookie: guardian });
    expect(added.body.members.map((m: { name: string }) => m.name)).toEqual(["엄마", "첫째", "둘째"]);
    expect((await call(db, "/api/members", { method: "POST", body: { name: "둘째", role: "student" }, cookie: guardian })).status).toBe(400);

    const renamed = await call(db, `/api/members/${kid.id}`, { method: "PATCH", body: { name: "큰애" }, cookie: guardian });
    expect(renamed.body.members.map((m: { name: string }) => m.name)).toEqual(["엄마", "큰애", "둘째"]);
    expect((await call(db, `/api/members/${kid.id}`, { method: "PATCH", body: { name: "둘째" }, cookie: guardian })).status).toBe(400);
    // 새 구성원도 "누가 쓰나요?" 목록에 바로 보인다
    expect((await call(db, "/api/session", { cookie: guardian })).body.members).toHaveLength(3);
  });

  it("학생은 혼자 관리여도 구성원을 바꿀 수 없다", async () => {
    const { db, guardian, student, kid } = await setup();
    await call(db, "/api/settings", { method: "PATCH", body: { manageMode: "self" }, cookie: guardian });
    expect((await call(db, "/api/members", { method: "POST", body: { name: "둘째", role: "student" }, cookie: student })).status).toBe(403);
    expect((await call(db, `/api/members/${kid.id}`, { method: "PATCH", body: { name: "나" }, cookie: student })).status).toBe(403);
  });

  it("기록이 없는 구성원만 지운다. 마지막 보호자와 지금 쓰는 구성원은 못 지운다", async () => {
    const { db, sqlite, guardian, mom, kid } = await setup();
    const second = (await call(db, "/api/members", { method: "POST", body: { name: "둘째", role: "student" }, cookie: guardian })).body
      .members[2].id as number;
    expect((await call(db, `/api/members/${mom.id}`, { method: "DELETE", cookie: guardian })).status).toBe(409);

    // 첫째에게 단어별 기록이 있으면 지우지 않는다
    const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: guardian })).body.book.id;
    const dayId = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: guardian })).body.day.id;
    const word = await call(db, `/api/days/${dayId}/words`, {
      method: "POST",
      body: { text: "apple", senses: [{ pos: "명사", meanings: ["사과"] }] },
      cookie: guardian,
    });
    sqlite.prepare("INSERT INTO word_stat (student_id, word_id, correct_count) VALUES (?, ?, 1)").run(kid.id, word.body.word.id);
    const blocked = await call(db, `/api/members/${kid.id}`, { method: "DELETE", cookie: guardian });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toBe("has_records");

    const removed = await call(db, `/api/members/${second}`, { method: "DELETE", cookie: guardian });
    expect(removed.body.members.map((m: { name: string }) => m.name)).toEqual(["엄마", "첫째"]);

    // 보호자가 둘이면 다른 보호자는 지울 수 있다
    const dad = (await call(db, "/api/members", { method: "POST", body: { name: "아빠", role: "guardian" }, cookie: guardian })).body
      .members[2].id as number;
    expect((await call(db, `/api/members/${dad}`, { method: "DELETE", cookie: guardian })).status).toBe(200);
  });
});

describe("가족 비밀번호 바꾸기", () => {
  it("지금 비밀번호가 맞으면 바꾸고, 이 기기만 남기고 다른 기기는 로그아웃한다", async () => {
    const { db, guardian, student } = await setup();
    const wrong = await call(db, "/api/family/password", {
      method: "PUT",
      body: { currentPassword: "nope-nope", newPassword: "new-family-pw" },
      cookie: guardian,
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("wrong_password");
    expect(
      (await call(db, "/api/family/password", { method: "PUT", body: { currentPassword: "family-pw", newPassword: "123" }, cookie: guardian }))
        .status,
    ).toBe(400);

    const ok = await call(db, "/api/family/password", {
      method: "PUT",
      body: { currentPassword: "family-pw", newPassword: "new-family-pw" },
      cookie: guardian,
    });
    expect(ok.status).toBe(200);
    expect((await call(db, "/api/session", { cookie: guardian })).body.state).toBe("ready");
    expect((await call(db, "/api/session", { cookie: student })).body.state).toBe("login");

    expect((await call(db, "/api/login", { method: "POST", body: { password: "family-pw" } })).status).toBe(401);
    expect((await call(db, "/api/login", { method: "POST", body: { password: "new-family-pw" } })).status).toBe(200);
  });

  it("학생은 바꿀 수 없다", async () => {
    const { db, student } = await setup();
    const res = await call(db, "/api/family/password", {
      method: "PUT",
      body: { currentPassword: "family-pw", newPassword: "new-family-pw" },
      cookie: student,
    });
    expect(res.status).toBe(403);
  });
});
