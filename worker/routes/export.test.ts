import { describe, expect, it } from "vitest";
import { addMember, createFamily } from "../db/family";
import { createTestDb } from "../db/testing/sqlite-d1";
import { handleApi } from "../index";
import { call, familyWithCookies, NOW } from "./testing/api";

// 내 데이터 내려받기 (#86). 직접 만든 짧은 예시 단어만 씁니다 (CLAUDE.md 6장).
async function download(db: D1Database, cookie: string) {
  const res = await handleApi(new Request("https://oeword.test/api/export", { headers: { Cookie: cookie } }), { DB: db } as Env, NOW);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // 압축하지 않은 zip 이라 시트 XML 글자가 파일 안에 그대로 있습니다.
  return { res, bytes, text: new TextDecoder().decode(bytes) };
}

async function setup() {
  const { db } = createTestDb();
  const ctx = await familyWithCookies(db);
  const bookId = (await call(db, "/api/books", { method: "POST", body: { title: "예시 단어장" }, cookie: ctx.guardian })).body.book.id;
  const dayId = (await call(db, `/api/books/${bookId}/days`, { method: "POST", body: {}, cookie: ctx.guardian })).body.day.id;
  const add = async (text: string, senses: { pos: string; meanings: string[] }[]) =>
    (await call(db, `/api/days/${dayId}/words`, { method: "POST", body: { text, senses }, cookie: ctx.guardian })).body.word.id as number;
  const give = await add("give", [{ pos: "동사", meanings: ["(~을) 주다"] }]);
  const apple = await add("apple", [{ pos: "명사", meanings: ["사과"] }]);
  return { db, ...ctx, dayId, give, apple };
}

describe("내 데이터 내려받기 (#86)", () => {
  it("보호자는 가족 전체 단어장·시험 기록·공부 기록을 엑셀 파일 하나로 받는다", async () => {
    const { db, guardian, student, dayId, give, apple } = await setup();
    await call(db, "/api/tests", {
      method: "POST",
      cookie: student,
      body: {
        mode: "full",
        direction: "en_ko",
        firstLetterHint: false,
        dayIds: [dayId],
        startedAt: new Date(NOW.getTime() - 60_000).toISOString(),
        items: [
          { wordId: give, direction: "en_ko", answer: { 동사: "주다" } },
          { wordId: apple, direction: "en_ko", answer: { 명사: "배" } },
        ],
      },
    });
    await call(db, "/api/study/completions", {
      method: "POST",
      cookie: student,
      body: { stage: "write", direction: "ko_en", dayIds: [dayId], wordCount: 2 },
    });

    const { res, bytes, text } = await download(db, guardian);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.headers.get("Content-Disposition")).toBe(
      `attachment; filename="oeword-records-2026-11-24.xlsx"; filename*=UTF-8''${encodeURIComponent("외워드-기록-2026-11-24.xlsx")}`,
    );
    expect([...bytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]); // zip
    for (const sheet of ["단어장", "시험 기록", "공부 기록"]) expect(text).toContain(`<sheet name="${sheet}"`);
    // 단어장
    expect(text).toContain("<t>give</t>");
    expect(text).toContain("<t>(~을) 주다</t>");
    // 시험 기록: 학생 이름, 1회, 50점, 틀린 단어
    expect(text).toContain("<t>첫째</t>");
    expect(text).toContain("<t>1회</t>");
    expect(text).toMatch(/<c r="J2"><v>50<\/v><\/c>/);
    expect(text).toMatch(/<c r="M2" t="inlineStr"><is><t>apple<\/t>/);
    // 공부 기록
    expect(text).toContain("<t>주관식</t>");
  });

  it("관리 권한이 없으면 받을 수 없고, 로그인하지 않으면 401", async () => {
    const { db, student } = await setup();
    expect((await download(db, student)).res.status).toBe(403);
    expect((await download(db, "")).res.status).toBe(401);
  });

  it("다른 가족의 단어장·기록은 들어가지 않는다", async () => {
    const { db, guardian } = await setup();
    const other = await createFamily(db, "다른 가족");
    const otherKid = await addMember(db, { familyId: other.id, name: "옆집아이", role: "student", sortOrder: 0 });
    await db.prepare("INSERT INTO book (family_id, title) VALUES (?, '남의 단어장')").bind(other.id).run();
    await db
      .prepare("INSERT INTO study_completion (student_id, stage, direction, word_count) VALUES (?, 'blind', 'en_ko', 3)")
      .bind(otherKid.id)
      .run();
    const { text } = await download(db, guardian);
    expect(text).not.toContain("남의 단어장");
    expect(text).not.toContain("옆집아이");
  });

  it("아직 보지 않은 시험만 있으면 시험 기록 시트는 제목 줄만 있다", async () => {
    const { db, guardian, kid, dayId } = await setup();
    const made = await call(db, `/api/students/${kid.id}/tests`, {
      method: "POST",
      cookie: guardian,
      body: { mode: "full", count: 30, direction: "en_ko", firstLetterHint: false, testDate: "2026-11-24", passScore: 80, dayIds: [dayId] },
    });
    expect(made.status).toBe(201);
    const { text } = await download(db, guardian);
    expect(text).toContain("<t>틀린 단어</t>");
    expect(text).not.toContain("<t>1회</t>");
  });
});
