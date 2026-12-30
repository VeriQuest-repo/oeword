// 시험·문항·단어별 기록 읽기·쓰기 (#10, #11). D1 쿼리는 worker/db/ 안에만 둡니다 (CLAUDE.md 4장).
import type { Language } from "../../src/lib/language";
import type { ItemDirection, TestDirection, TestMode } from "../../src/lib/test";

export interface NewTestItem {
  wordId: number;
  direction: ItemDirection;
  /** 저장용 답 (src/lib/test.ts encodeAnswer) */
  answer: string;
  isCorrect: boolean;
}

/**
 * 채점이 끝난 화면 시험을 저장하고 단어별 기록(word_stat)도 고칩니다. 시험 번호는 학생별로 1, 2, 3 … 이어 붙입니다.
 * dayIds·items 의 단어는 미리 가족 범위를 확인한 것이어야 합니다.
 */
export async function createTest(
  db: D1Database,
  input: {
    studentId: number;
    mode: TestMode;
    direction: TestDirection;
    firstLetterHint: boolean;
    createdBy: number;
    createdAt: string;
    finishedAt: string;
    dayIds: number[];
    items: NewTestItem[];
  },
): Promise<{ id: number; testNumber: number }> {
  const row = await db
    .prepare(
      `INSERT INTO test (student_id, test_number, mode, direction, medium, first_letter_hint, created_by, created_at, finished_at)
       SELECT ?, coalesce(max(test_number), 0) + 1, ?, ?, 'screen', ?, ?, ?, ?
       FROM test WHERE student_id = ?
       ON CONFLICT (retake_of, attempt) DO NOTHING
       RETURNING id, test_number`,
    )
    .bind(
      input.studentId,
      input.mode,
      input.direction,
      input.firstLetterHint ? 1 : 0,
      input.createdBy,
      input.createdAt,
      input.finishedAt,
      input.studentId,
    )
    .first<{ id: number; test_number: number }>();
  if (!row) throw new Error("시험을 저장하지 못했습니다.");
  // D1 은 한 번 부를 때 쿼리 수(무료 50개)와 한 쿼리의 값 개수(100개)에 한도가 있어,
  // 여러 줄을 한 INSERT 로 묶어 보냅니다 (90문제 시험도 쿼리 십여 개).
  await db.batch([
    ...rowsInsert(db, "INSERT OR IGNORE INTO test_day (test_id, day_id) VALUES", input.dayIds.map((dayId) => [row.id, dayId]), ""),
    ...rowsInsert(
      db,
      "INSERT INTO test_item (test_id, word_id, position, direction, answer, is_correct) VALUES",
      input.items.map((item, i) => [row.id, item.wordId, i + 1, item.direction, item.answer, item.isCorrect ? 1 : 0]),
      "",
    ),
    ...wordStatStatements(db, input.studentId, input.finishedAt, input.items),
  ]);
  return { id: row.id, testNumber: row.test_number };
}

/**
 * 보호자(관리 권한)가 만든 시험을 저장합니다 (#14). 아직 안 본 시험이라 문항의 답·채점은 비워 둡니다(NULL).
 * 화면 시험은 학생이 풀면 finishTest 로, 종이 시험은 종이 시험 체크(#16)로 채점 결과를 채웁니다.
 */
export async function createPendingTest(
  db: D1Database,
  input: {
    studentId: number;
    mode: TestMode;
    direction: TestDirection;
    firstLetterHint: boolean;
    createdBy: number | null;
    createdAt: string;
    /** 학생 화면에 뜨는 날 (한국 시간 YYYY-MM-DD) */
    testDate: string;
    passScore: number | null;
    /** 재시험이면 처음 시험 id 와 몇 차인지 (#69) */
    retakeOf?: number;
    attempt?: number;
    dayIds: number[];
    items: { wordId: number; direction: ItemDirection }[];
  },
): Promise<{ id: number; testNumber: number } | null> {
  // 모든 시험은 학생 화면으로 보냅니다 (12/2 대표 결정). 출력해서 종이로 보면 결과 입력 때 medium 을 paper 로 바꿉니다.
  const row = await db
    .prepare(
      `INSERT INTO test (student_id, test_number, mode, direction, medium, first_letter_hint, created_by, created_at,
         test_date, pass_score, retake_of, attempt)
       SELECT ?, coalesce(max(test_number), 0) + 1, ?, ?, 'screen', ?, ?, ?, ?, ?, ?, ?
       FROM test WHERE student_id = ?
       ON CONFLICT (retake_of, attempt) DO NOTHING
       RETURNING id, test_number`,
    )
    .bind(
      input.studentId,
      input.mode,
      input.direction,
      input.firstLetterHint ? 1 : 0,
      input.createdBy,
      input.createdAt,
      input.testDate,
      input.passScore,
      input.retakeOf ?? null,
      input.attempt ?? 1,
      input.studentId,
    )
    .first<{ id: number; test_number: number }>();
  if (!row) {
    // 같은 시험의 같은 차 재시험이 이미 있으면 만들지 않습니다 (#89, 0006 의 UNIQUE(retake_of, attempt)).
    if (input.retakeOf !== undefined) return null;
    throw new Error("시험을 저장하지 못했습니다.");
  }
  await db.batch([
    ...rowsInsert(db, "INSERT OR IGNORE INTO test_day (test_id, day_id) VALUES", input.dayIds.map((dayId) => [row.id, dayId]), ""),
    ...rowsInsert(
      db,
      "INSERT INTO test_item (test_id, word_id, position, direction) VALUES",
      input.items.map((item, i) => [row.id, item.wordId, i + 1, item.direction]),
      "",
    ),
  ]);
  return { id: row.id, testNumber: row.test_number };
}

/**
 * 만들어 둔 화면 시험을 학생이 다 풀면 채점 결과를 채우고 단어별 기록도 고칩니다 (#14).
 * 문항은 지우고 같은 번호로 다시 넣습니다 (문항마다 UPDATE 하면 D1 한 요청 쿼리 수 한도를 넘음).
 * created_at 은 시험을 시작한 시각으로 바꿉니다 (지난 시험 목록·걸린 시간이 실제로 본 날 기준이 되게).
 */
export async function finishTest(
  db: D1Database,
  input: { testId: number; studentId: number; startedAt: string; finishedAt: string; items: NewTestItem[] },
): Promise<boolean> {
  // 채점을 여러 번 눌러 요청이 동시에 와도 한 번만 저장합니다 (#89).
  // 먼저 '끝남'으로 표시해 이 요청이 맡고, 이미 다른 요청이 맡았으면 아무것도 저장하지 않습니다.
  const claimed = await db
    .prepare("UPDATE test SET created_at = ?, finished_at = ? WHERE id = ? AND finished_at IS NULL")
    .bind(input.startedAt, input.finishedAt, input.testId)
    .run();
  if (claimed.meta.changes === 0) return false;
  try {
    await db.batch([
    db.prepare("DELETE FROM test_item WHERE test_id = ?").bind(input.testId),
    ...rowsInsert(
      db,
      "INSERT INTO test_item (test_id, word_id, position, direction, answer, is_correct) VALUES",
      input.items.map((item, i) => [input.testId, item.wordId, i + 1, item.direction, item.answer, item.isCorrect ? 1 : 0]),
      "",
    ),
    ...wordStatStatements(db, input.studentId, input.finishedAt, input.items),
    ]);
  } catch (error) {
    // 문항을 저장하지 못했으면 다시 풀 수 있게 '안 본 시험'으로 되돌립니다.
    await db.prepare("UPDATE test SET finished_at = NULL WHERE id = ? AND finished_at = ?").bind(input.testId, input.finishedAt).run();
    throw error;
  }
  return true;
}

/**
 * 종이 시험 결과를 저장합니다 (#16). 틀린 문제 번호만 받아 나머지는 맞음으로 채웁니다.
 * - 처음 체크: 채점 시각(finished_at)을 남기고 단어별 기록(word_stat)을 화면 시험과 똑같이 고칩니다.
 * - 고치기(이미 체크한 시험): 바뀐 문항만 맞음↔틀림을 바꾸고, 단어별 기록의 횟수도 그만큼 옮깁니다.
 *   마지막 결과(last_correct)는 이 시험이 그 단어의 마지막 시험일 때만 바꿉니다 (그 뒤 시험이 있으면 그 결과가 마지막).
 * 답(answer)은 종이에 적었으므로 비워 둡니다(NULL).
 */
export async function savePaperResult(
  db: D1Database,
  input: {
    testId: number;
    studentId: number;
    /** 이미 체크한 시험이면 그때의 채점 시각, 처음이면 null */
    finishedAt: string | null;
    checkedAt: string;
    /** 문항별 이번 결과와 (고치기면) 전의 결과 */
    items: { position: number; wordId: number; isCorrect: boolean; wasCorrect: boolean | null }[];
  },
): Promise<string> {
  const statements: D1PreparedStatement[] = [];
  const wrong = input.items.filter((it) => !it.isCorrect).map((it) => it.position);
  if (input.finishedAt === null) {
    statements.push(
      // 화면으로 보낸 시험을 종이로 봤으면 여기서 종이 시험이 됩니다 (#68).
      db
        .prepare("UPDATE test SET finished_at = ?, medium = 'paper' WHERE id = ? AND finished_at IS NULL")
        .bind(input.checkedAt, input.testId),
      db.prepare("UPDATE test_item SET is_correct = 1 WHERE test_id = ?").bind(input.testId),
      ...inUpdates(db, "UPDATE test_item SET is_correct = 0 WHERE test_id = ? AND position IN", [input.testId], wrong),
      ...wordStatStatements(db, input.studentId, input.checkedAt, input.items),
    );
    await db.batch(statements);
    return input.checkedAt;
  }
  const toCorrect = input.items.filter((it) => it.isCorrect && it.wasCorrect === false);
  const toWrong = input.items.filter((it) => !it.isCorrect && it.wasCorrect === true);
  statements.push(
    ...inUpdates(db, "UPDATE test_item SET is_correct = 1 WHERE test_id = ? AND position IN", [input.testId], toCorrect.map((it) => it.position)),
    ...inUpdates(db, "UPDATE test_item SET is_correct = 0 WHERE test_id = ? AND position IN", [input.testId], toWrong.map((it) => it.position)),
    ...inUpdates(
      db,
      `UPDATE word_stat SET correct_count = correct_count + 1, wrong_count = max(wrong_count - 1, 0),
         last_correct = CASE WHEN last_seen_at = ? THEN 1 ELSE last_correct END
       WHERE student_id = ? AND word_id IN`,
      [input.finishedAt, input.studentId],
      toCorrect.map((it) => it.wordId),
    ),
    ...inUpdates(
      db,
      `UPDATE word_stat SET wrong_count = wrong_count + 1, correct_count = max(correct_count - 1, 0),
         last_correct = CASE WHEN last_seen_at = ? THEN 0 ELSE last_correct END
       WHERE student_id = ? AND word_id IN`,
      [input.finishedAt, input.studentId],
      toWrong.map((it) => it.wordId),
    ),
  );
  if (statements.length > 0) await db.batch(statements);
  return input.finishedAt;
}

/** `... IN (?, ?, …)` UPDATE 를 값 100개 한도에 맞춰 나눕니다. */
function inUpdates(db: D1Database, head: string, fixed: (string | number)[], values: number[]): D1PreparedStatement[] {
  const perQuery = 100 - fixed.length;
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < values.length; i += perQuery) {
    const chunk = values.slice(i, i + perQuery);
    statements.push(db.prepare(`${head} (${chunk.map(() => "?").join(", ")})`).bind(...fixed, ...chunk));
  }
  return statements;
}

/** 학생의 시험 번호로 시험 찾기 (#16 종이 시험 체크). */
export async function getTestByNumber(
  db: D1Database,
  familyId: number,
  studentId: number,
  testNumber: number,
): Promise<TestRow | null> {
  return db
    .prepare(`${TEST_WITH_COUNTS} WHERE m.family_id = ? AND t.student_id = ? AND t.test_number = ?`)
    .bind(familyId, studentId, testNumber)
    .first<TestRow>();
}

/** 아직 채점하지 않은 시험 지우기 (#14). 문항·범위도 함께 지워집니다 (ON DELETE CASCADE). */
export async function deletePendingTest(db: D1Database, testId: number): Promise<number> {
  const result = await db.prepare("DELETE FROM test WHERE id = ? AND finished_at IS NULL").bind(testId).run();
  return result.meta.changes;
}

/**
 * 단어별 기록(word_stat)을 시험 결과로 고칩니다 (#11). 스마트 출제·다시 볼 단어(#12)가 씁니다.
 * 마지막 결과(last_correct)와 마지막으로 본 시각(last_seen_at)은 이번 시험으로 바꿉니다.
 */
export function wordStatStatements(
  db: D1Database,
  studentId: number,
  seenAt: string,
  items: { wordId: number; isCorrect: boolean }[],
): D1PreparedStatement[] {
  return rowsInsert(
    db,
    "INSERT INTO word_stat (student_id, word_id, correct_count, wrong_count, last_correct, last_seen_at) VALUES",
    items.map((item) => [studentId, item.wordId, item.isCorrect ? 1 : 0, item.isCorrect ? 0 : 1, item.isCorrect ? 1 : 0, seenAt]),
    `ON CONFLICT (student_id, word_id) DO UPDATE SET
       correct_count = correct_count + excluded.correct_count,
       wrong_count = wrong_count + excluded.wrong_count,
       last_correct = excluded.last_correct,
       last_seen_at = excluded.last_seen_at`,
  );
}

/** 여러 줄을 몇 개의 INSERT 로 묶습니다. 한 쿼리의 값은 100개를 넘지 않게 나눕니다. */
function rowsInsert(db: D1Database, head: string, rows: (string | number)[][], tail: string): D1PreparedStatement[] {
  if (rows.length === 0) return [];
  const width = rows[0]!.length;
  const perQuery = Math.max(1, Math.floor(100 / width));
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += perQuery) {
    const chunk = rows.slice(i, i + perQuery);
    const values = chunk.map(() => `(${Array.from({ length: width }, () => "?").join(", ")})`).join(", ");
    statements.push(db.prepare(`${head} ${values} ${tail}`).bind(...chunk.flat()));
  }
  return statements;
}

export interface TestRow {
  id: number;
  student_id: number;
  test_number: number;
  mode: TestMode;
  direction: TestDirection;
  medium: "screen" | "paper";
  first_letter_hint: number;
  created_at: string;
  finished_at: string | null;
  test_date: string | null;
  pass_score: number | null;
  retake_of: number | null;
  attempt: number;
  printed_at: string | null;
  total: number;
  correct_count: number;
}

const TEST_WITH_COUNTS = `
  SELECT t.id, t.student_id, t.test_number, t.mode, t.direction, t.medium, t.first_letter_hint,
    t.created_at, t.finished_at, t.test_date, t.pass_score, t.retake_of, t.attempt, t.printed_at,
    (SELECT count(*) FROM test_item i WHERE i.test_id = t.id) AS total,
    (SELECT count(*) FROM test_item i WHERE i.test_id = t.id AND i.is_correct = 1) AS correct_count
  FROM test t JOIN member m ON m.id = t.student_id`;

/** 한 학생의 채점이 끝난 시험 목록 (최근 것부터). 다른 가족의 학생이면 빈 목록. */
export async function listTests(db: D1Database, familyId: number, studentId: number, limit = 30): Promise<TestRow[]> {
  const { results } = await db
    .prepare(
      `${TEST_WITH_COUNTS}
       WHERE m.family_id = ? AND t.student_id = ? AND t.finished_at IS NOT NULL
       ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
    )
    .bind(familyId, studentId, limit)
    .all<TestRow>();
  return results;
}

/** 한 학생의 채점이 끝난 시험 중 created_at 이 [from, to) 인 것 (공부 기록 #17, 최근 것부터) */
export async function listTestsBetween(
  db: D1Database,
  familyId: number,
  studentId: number,
  from: string,
  to: string,
): Promise<TestRow[]> {
  const { results } = await db
    .prepare(
      `${TEST_WITH_COUNTS}
       WHERE m.family_id = ? AND t.student_id = ? AND t.finished_at IS NOT NULL AND t.created_at >= ? AND t.created_at < ?
       ORDER BY t.created_at DESC, t.id DESC LIMIT 100`,
    )
    .bind(familyId, studentId, from, to)
    .all<TestRow>();
  return results;
}

/** 시험들의 틀린 문항 단어 (공부 기록 #17). 시험 id 는 99개까지 */
export async function listWrongWords(
  db: D1Database,
  testIds: number[],
): Promise<{ test_id: number; position: number; text: string }[]> {
  if (testIds.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT i.test_id, i.position, w.text FROM test_item i JOIN word w ON w.id = i.word_id
       WHERE i.is_correct = 0 AND i.test_id IN (${testIds.map(() => "?").join(", ")})
       ORDER BY i.test_id, i.position`,
    )
    .bind(...testIds)
    .all<{ test_id: number; position: number; text: string }>();
  return results;
}

/** 한 학생의 틀린 적 있는 단어와 품사별 뜻 (보관하지 않은 단어장만, 공부 기록 #17). 뜻은 "품사\x1f뜻" 을 \x1e 로 이은 글자 */
export async function listWrongWordStats(
  db: D1Database,
  familyId: number,
  studentId: number,
): Promise<
  { text: string; language: Language; meanings: string | null; wrong_count: number; correct_count: number; last_correct: number | null; last_seen_at: string }[]
> {
  const { results } = await db
    .prepare(
      `SELECT w.text, b.language, ws.wrong_count, ws.correct_count, ws.last_correct, ws.last_seen_at,
         (SELECT group_concat(pos || char(31) || text, char(30)) FROM (SELECT pos, text FROM meaning WHERE word_id = w.id ORDER BY sort_order)) AS meanings
       FROM word_stat ws
       JOIN word w ON w.id = ws.word_id JOIN day d ON d.id = w.day_id JOIN book b ON b.id = d.book_id
       WHERE ws.student_id = ? AND b.family_id = ? AND b.archived_at IS NULL AND ws.wrong_count > 0 AND ws.last_seen_at IS NOT NULL
       ORDER BY ws.wrong_count DESC, ws.last_seen_at DESC LIMIT 100`,
    )
    .bind(studentId, familyId)
    .all<{
      text: string;
      language: Language;
      meanings: string | null;
      wrong_count: number;
      correct_count: number;
      last_correct: number | null;
      last_seen_at: string;
    }>();
  return results;
}

/**
 * 한 학생의 아직 안 본(채점 전) 시험 목록.
 * - all: 전부 (시험 날짜 최근 것부터)
 * - today: 학생 화면 '오늘의 시험' — 시험 날짜가 오늘인 화면 시험 (처음 시험 → 재시험 순)
 * - paper: '종이 시험 체크'의 체크할 시험 — 출력한 시험 (#68)
 */
export async function listPendingTests(
  db: D1Database,
  familyId: number,
  studentId: number,
  filter: { kind: "all" } | { kind: "today"; today: string } | { kind: "paper" } = { kind: "all" },
): Promise<TestRow[]> {
  const where =
    filter.kind === "today"
      ? "AND t.medium = 'screen' AND t.test_date = ?"
      : filter.kind === "paper"
        ? "AND (t.medium = 'paper' OR t.printed_at IS NOT NULL)"
        : "";
  const order = filter.kind === "today" ? "t.id" : "coalesce(t.test_date, '') DESC, t.id DESC";
  const { results } = await db
    .prepare(
      `${TEST_WITH_COUNTS}
       WHERE m.family_id = ? AND t.student_id = ? AND t.finished_at IS NULL ${where}
       ORDER BY ${order} LIMIT 30`,
    )
    .bind(familyId, studentId, ...(filter.kind === "today" ? [filter.today] : []))
    .all<TestRow>();
  return results;
}

/** 시험지를 출력했다고 남깁니다 (#68). 처음 출력한 시각만 남깁니다. */
export async function markPrinted(db: D1Database, testId: number, printedAt: string): Promise<void> {
  await db.prepare("UPDATE test SET printed_at = ? WHERE id = ? AND printed_at IS NULL").bind(printedAt, testId).run();
}

/** 시험 한 개 (가족 범위 확인) */
export async function getTest(db: D1Database, familyId: number, testId: number): Promise<TestRow | null> {
  return db.prepare(`${TEST_WITH_COUNTS} WHERE m.family_id = ? AND t.id = ?`).bind(familyId, testId).first<TestRow>();
}

export interface TestItemRow {
  word_id: number;
  position: number;
  direction: ItemDirection;
  answer: string | null;
  is_correct: number | null;
}

export async function listTestItems(db: D1Database, testId: number): Promise<TestItemRow[]> {
  const { results } = await db
    .prepare(
      `SELECT word_id, position, direction, answer, is_correct FROM test_item
       WHERE test_id = ? ORDER BY position`,
    )
    .bind(testId)
    .all<TestItemRow>();
  return results;
}

export interface TestDayRow {
  test_id: number;
  day_id: number;
  day_number: number;
  book_id: number;
  book_title: string;
  /** 단어장 언어 (#109) */
  language: Language;
}

/** 시험들의 범위 Day (시험 id → Day 목록). 목록 화면의 "Day 1 · Day 2" 표시에 씁니다. */
export async function listTestDays(
  db: D1Database,
  testIds: number[],
): Promise<TestDayRow[]> {
  if (testIds.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT td.test_id, d.id AS day_id, d.day_number, d.book_id, b.title AS book_title, b.language
       FROM test_day td JOIN day d ON d.id = td.day_id JOIN book b ON b.id = d.book_id
       WHERE td.test_id IN (${testIds.map(() => "?").join(", ")})
       ORDER BY td.test_id, b.sort_order, d.day_number`,
    )
    .bind(...testIds)
    .all<TestDayRow>();
  return results;
}

/** 한 학생의 단어별 기록 (보관하지 않은 단어장의 단어만). 다시 볼 단어(#12)에 씁니다. */
export async function listWordStats(
  db: D1Database,
  familyId: number,
  studentId: number,
): Promise<
  { word_id: number; text: string; language: Language; day_id: number; wrong_count: number; last_correct: number | null; last_seen_at: string | null }[]
> {
  const { results } = await db
    .prepare(
      `SELECT ws.word_id, w.text, b.language, w.day_id, ws.wrong_count, ws.last_correct, ws.last_seen_at
       FROM word_stat ws
       JOIN word w ON w.id = ws.word_id JOIN day d ON d.id = w.day_id JOIN book b ON b.id = d.book_id
       WHERE ws.student_id = ? AND b.family_id = ? AND b.archived_at IS NULL AND ws.last_seen_at IS NOT NULL`,
    )
    .bind(studentId, familyId)
    .all<{
      word_id: number;
      text: string;
      language: Language;
      day_id: number;
      wrong_count: number;
      last_correct: number | null;
      last_seen_at: string | null;
    }>();
  return results;
}

/** 처음 시험(root)의 N차 시험 (#69). 없으면 null */
export async function getAttempt(db: D1Database, rootId: number, attempt: number): Promise<TestRow | null> {
  return db
    .prepare(`${TEST_WITH_COUNTS} WHERE t.retake_of = ? AND t.attempt = ?`)
    .bind(rootId, attempt)
    .first<TestRow>();
}

/** 처음 시험들의 재시험 전부 (#70 기록). 처음 시험 id 는 99개까지 */
export async function listRetakes(db: D1Database, rootIds: number[]): Promise<TestRow[]> {
  if (rootIds.length === 0) return [];
  const { results } = await db
    .prepare(`${TEST_WITH_COUNTS} WHERE t.retake_of IN (${rootIds.map(() => "?").join(", ")}) ORDER BY t.retake_of, t.attempt`)
    .bind(...rootIds)
    .all<TestRow>();
  return results;
}

/** 시험 날짜가 [from, to] (KST, 양 끝 포함)인 커트라인 있는 처음 시험 (#70, 최근 것부터) */
export async function listCutoffRoots(
  db: D1Database,
  familyId: number,
  studentId: number,
  from: string,
  to: string,
): Promise<TestRow[]> {
  const { results } = await db
    .prepare(
      `${TEST_WITH_COUNTS}
       WHERE m.family_id = ? AND t.student_id = ? AND t.retake_of IS NULL AND t.pass_score IS NOT NULL
         AND t.test_date >= ? AND t.test_date <= ?
       ORDER BY t.test_date DESC, t.id DESC LIMIT 50`,
    )
    .bind(familyId, studentId, from, to)
    .all<TestRow>();
  return results;
}
