// 내 데이터 내려받기 (#86): 가족 전체 기록 읽기. D1 쿼리는 worker/db/ 안에만 둡니다 (CLAUDE.md 4장).
// 다른 가족의 기록이 섞이지 않게 모든 쿼리를 family_id 로 묶습니다.
import type { ExportData, ExportDay } from "../../src/lib/export";
import type { Language } from "../../src/lib/language";
import type { StudyDirection, StudyStage } from "../../src/lib/study";
import type { TestDirection, TestMode } from "../../src/lib/test";

interface MeaningDbRow {
  book_title: string;
  language: Language;
  archived_at: string | null;
  day_number: number;
  word_id: number;
  word: string;
  pos: string | null;
  meaning: string | null;
}

interface TestDbRow {
  id: number;
  student_name: string;
  test_number: number;
  attempt: number;
  test_date: string | null;
  finished_at: string;
  medium: "screen" | "paper";
  mode: TestMode;
  direction: TestDirection;
  pass_score: number | null;
  total: number;
  correct: number;
}

interface StudyDbRow {
  id: number;
  student_name: string;
  completed_at: string;
  stage: StudyStage;
  direction: StudyDirection;
  word_count: number;
}

interface DayDbRow {
  owner_id: number;
  book_id: number;
  book_title: string;
  language: Language;
  day_number: number;
}

function groupDays(rows: DayDbRow[]): Map<number, ExportDay[]> {
  const map = new Map<number, ExportDay[]>();
  for (const r of rows) {
    const list = map.get(r.owner_id) ?? [];
    list.push({ bookId: r.book_id, bookTitle: r.book_title, language: r.language, dayNumber: r.day_number });
    map.set(r.owner_id, list);
  }
  return map;
}

export async function readExportData(db: D1Database, familyId: number): Promise<ExportData> {
  const [meanings, tests, testDays, wrong, study, studyDays] = await db.batch<unknown>([
    db
      .prepare(
        `SELECT b.title AS book_title, b.language, b.archived_at, d.day_number, w.id AS word_id, w.text AS word, m.pos, m.text AS meaning
         FROM book b
         JOIN day d ON d.book_id = b.id
         JOIN word w ON w.day_id = d.id
         LEFT JOIN meaning m ON m.word_id = w.id
         WHERE b.family_id = ?
         ORDER BY b.archived_at IS NOT NULL, b.sort_order, b.id, d.day_number, w.sort_order, w.id, m.sort_order, m.id`,
      )
      .bind(familyId),
    // 채점이 끝난 시험만 (만들어 두고 아직 안 본 시험은 빠짐)
    db
      .prepare(
        `SELECT t.id, s.name AS student_name, t.test_number, t.attempt, t.test_date, t.finished_at, t.medium, t.mode,
                t.direction, t.pass_score,
                (SELECT count(*) FROM test_item i WHERE i.test_id = t.id) AS total,
                (SELECT count(*) FROM test_item i WHERE i.test_id = t.id AND i.is_correct = 1) AS correct
         FROM test t JOIN member s ON s.id = t.student_id
         WHERE s.family_id = ? AND t.finished_at IS NOT NULL
         ORDER BY s.sort_order, s.id, t.test_number, t.attempt`,
      )
      .bind(familyId),
    db
      .prepare(
        `SELECT td.test_id AS owner_id, b.id AS book_id, b.title AS book_title, b.language, d.day_number
         FROM test_day td
         JOIN test t ON t.id = td.test_id
         JOIN member s ON s.id = t.student_id
         JOIN day d ON d.id = td.day_id
         JOIN book b ON b.id = d.book_id
         WHERE s.family_id = ? AND t.finished_at IS NOT NULL
         ORDER BY td.test_id, b.sort_order, b.id, d.day_number`,
      )
      .bind(familyId),
    db
      .prepare(
        `SELECT i.test_id, w.text
         FROM test_item i
         JOIN test t ON t.id = i.test_id
         JOIN member s ON s.id = t.student_id
         JOIN word w ON w.id = i.word_id
         WHERE s.family_id = ? AND t.finished_at IS NOT NULL AND i.is_correct = 0
         ORDER BY i.test_id, i.position`,
      )
      .bind(familyId),
    db
      .prepare(
        `SELECT c.id, s.name AS student_name, c.completed_at, c.stage, c.direction, c.word_count
         FROM study_completion c JOIN member s ON s.id = c.student_id
         WHERE s.family_id = ?
         ORDER BY s.sort_order, s.id, c.completed_at, c.id`,
      )
      .bind(familyId),
    db
      .prepare(
        `SELECT cd.completion_id AS owner_id, b.id AS book_id, b.title AS book_title, b.language, d.day_number
         FROM study_completion_day cd
         JOIN study_completion c ON c.id = cd.completion_id
         JOIN member s ON s.id = c.student_id
         JOIN day d ON d.id = cd.day_id
         JOIN book b ON b.id = d.book_id
         WHERE s.family_id = ?
         ORDER BY cd.completion_id, b.sort_order, b.id, d.day_number`,
      )
      .bind(familyId),
  ]);

  const testDayMap = groupDays(testDays!.results as DayDbRow[]);
  const studyDayMap = groupDays(studyDays!.results as DayDbRow[]);
  const wrongMap = new Map<number, string[]>();
  for (const r of wrong!.results as { test_id: number; text: string }[]) {
    const list = wrongMap.get(r.test_id) ?? [];
    list.push(r.text);
    wrongMap.set(r.test_id, list);
  }

  return {
    meanings: (meanings!.results as MeaningDbRow[]).map((r) => ({
      bookTitle: r.book_title, language: r.language,
      archived: r.archived_at !== null,
      dayNumber: r.day_number,
      wordId: r.word_id,
      word: r.word,
      pos: r.pos,
      meaning: r.meaning,
    })),
    tests: (tests!.results as TestDbRow[]).map((r) => ({
      studentName: r.student_name,
      testNumber: r.test_number,
      attempt: r.attempt,
      testDate: r.test_date,
      finishedAt: r.finished_at,
      medium: r.medium,
      mode: r.mode,
      direction: r.direction,
      passScore: r.pass_score,
      total: r.total,
      correct: r.correct,
      days: testDayMap.get(r.id) ?? [],
      wrongWords: wrongMap.get(r.id) ?? [],
    })),
    study: (study!.results as StudyDbRow[]).map((r) => ({
      studentName: r.student_name,
      completedAt: r.completed_at,
      stage: r.stage,
      direction: r.direction,
      wordCount: r.word_count,
      days: studyDayMap.get(r.id) ?? [],
    })),
  };
}
