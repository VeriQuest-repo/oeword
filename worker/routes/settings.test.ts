import { describe, expect, it } from "vitest";
import { createTestDb } from "../db/testing/sqlite-d1";
import { call, familyWithCookies } from "./testing/api";

// 구성원·가족 비밀번호 설정 (#18). 관리 방식 전환과 구성원 지우기는 만들지 않습니다 (2026-12-04 결정).
async function setup() {
  const { db } = createTestDb();
  const ctx = await familyWithCookies(db);
  return { db, ...ctx };
}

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

  it("학생은 구성원을 바꿀 수 없고, 지우기 API 는 없다", async () => {
    const { db, guardian, student, kid } = await setup();
    expect((await call(db, "/api/members", { method: "POST", body: { name: "둘째", role: "student" }, cookie: student })).status).toBe(403);
    expect((await call(db, `/api/members/${kid.id}`, { method: "PATCH", body: { name: "나" }, cookie: student })).status).toBe(403);
    expect((await call(db, `/api/members/${kid.id}`, { method: "DELETE", cookie: guardian })).status).toBe(405);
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
