// 학원 일정 읽기·쓰기 (#13). D1 쿼리는 worker/db/ 안에만 둡니다 (CLAUDE.md 4장).
// 학생마다 일정 하나 (schedule.student_id UNIQUE).

export interface ScheduleRow {
  student_id: number;
  book_id: number;
  book_title: string;
  weekdays: number;
  start_date: string;
  start_day_number: number;
  days_per_test: number;
  updated_at: string;
}

const SCHEDULE_SELECT = `
  SELECT s.student_id, s.book_id, b.title AS book_title, s.weekdays, s.start_date, s.start_day_number,
    s.days_per_test, s.updated_at
  FROM schedule s JOIN member m ON m.id = s.student_id JOIN book b ON b.id = s.book_id`;

/** 가족 학생들의 일정 (구성원 순서) */
export async function listSchedules(db: D1Database, familyId: number): Promise<ScheduleRow[]> {
  const { results } = await db
    .prepare(`${SCHEDULE_SELECT} WHERE m.family_id = ? ORDER BY m.sort_order, m.id`)
    .bind(familyId)
    .all<ScheduleRow>();
  return results;
}

export async function getSchedule(db: D1Database, familyId: number, studentId: number): Promise<ScheduleRow | null> {
  return db
    .prepare(`${SCHEDULE_SELECT} WHERE m.family_id = ? AND s.student_id = ?`)
    .bind(familyId, studentId)
    .first<ScheduleRow>();
}

/** 일정을 저장합니다 (없으면 만들고, 있으면 바꿈). 학생·단어장이 같은 가족인지는 미리 확인합니다. */
export async function saveSchedule(
  db: D1Database,
  input: {
    studentId: number;
    bookId: number;
    weekdays: number;
    startDate: string;
    startDayNumber: number;
    daysPerTest: number;
    updatedAt: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO schedule (student_id, book_id, weekdays, start_date, start_day_number, days_per_test, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (student_id) DO UPDATE SET
         book_id = excluded.book_id,
         weekdays = excluded.weekdays,
         start_date = excluded.start_date,
         start_day_number = excluded.start_day_number,
         days_per_test = excluded.days_per_test,
         updated_at = excluded.updated_at`,
    )
    .bind(
      input.studentId,
      input.bookId,
      input.weekdays,
      input.startDate,
      input.startDayNumber,
      input.daysPerTest,
      input.updatedAt,
    )
    .run();
}

export async function deleteSchedule(db: D1Database, studentId: number): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM schedule WHERE student_id = ?").bind(studentId),
    db.prepare("DELETE FROM schedule_skip WHERE student_id = ?").bind(studentId),
  ]);
}

/** 학생의 휴강한 날 (#72) */
export async function listSkips(db: D1Database, studentId: number): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT date FROM schedule_skip WHERE student_id = ? ORDER BY date")
    .bind(studentId)
    .all<{ date: string }>();
  return results.map((r) => r.date);
}

/** 휴강 남기기·취소 (#72) */
export async function setSkip(db: D1Database, studentId: number, date: string, skipped: boolean): Promise<void> {
  await db
    .prepare(
      skipped
        ? "INSERT OR IGNORE INTO schedule_skip (student_id, date) VALUES (?, ?)"
        : "DELETE FROM schedule_skip WHERE student_id = ? AND date = ?",
    )
    .bind(studentId, date)
    .run();
}
