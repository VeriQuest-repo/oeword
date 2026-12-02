// 학원 일정 API (#13)
//   GET    /api/schedules                       가족 학생들의 학원 일정과 다음 수업 범위 (학생은 자기 것만)
//   PUT    /api/students/:studentId/schedule    일정 저장 { bookId, weekdays, startDate, startDayNumber, daysPerTest? }
//                                               범위를 직접 고칠 때도 이 요청으로 그 수업 날을 새 시작으로 저장합니다.
//   DELETE /api/students/:studentId/schedule    일정 지우기
//   PUT    /api/students/:studentId/schedule/skip  { date, cancelled } 휴강 (#72): cancelled=true 면 그날을 수업에서 빼고
//                                               범위를 다음 수업으로 넘김, false 면 휴강 취소
//   저장·지우기는 관리 권한이 있어야 합니다 (CLAUDE.md 4장).
import { isoSeconds } from "../../src/lib/test";
import {
  checkScheduleInput,
  type Lesson,
  type LessonView,
  cancelledBetween,
  isLessonDay,
  isValidDate,
  lessonOn,
  lessonsBetween,
  UPCOMING_DAYS,
  type Schedule,
  type ScheduleView,
  todayKst,
  addDays,
} from "../../src/lib/schedule";
import { getBookRow, listDayRows } from "../db/book";
import { getMember } from "../db/family";
import { deleteSchedule, getSchedule, listSchedules, listSkips, saveSchedule, type ScheduleRow, setSkip } from "../db/schedule";
import { dispatch, fail, json, readJson, requireActor, type Route } from "./http";

export function scheduleOf(row: ScheduleRow, skips: string[] = []): Schedule {
  return {
    bookId: row.book_id,
    weekdays: row.weekdays,
    startDate: row.start_date,
    startDayNumber: row.start_day_number,
    daysPerTest: row.days_per_test,
    skips,
  };
}

/** 일정과 오늘을 화면 모양으로 바꿉니다. Day 번호는 단어장의 실제 Day 로 잇습니다. */
export async function scheduleView(db: D1Database, familyId: number, row: ScheduleRow, now: Date): Promise<ScheduleView> {
  const schedule = scheduleOf(row, await listSkips(db, row.student_id));
  const today = todayKst(now);
  const until = addDays(today, UPCOMING_DAYS);
  const dayIdOf = new Map((await listDayRows(db, familyId, row.book_id)).map((d) => [d.day_number, d.id]));
  const view = (lesson: Lesson): LessonView => ({
    ...lesson,
    days: lesson.dayNumbers.map((n) => ({ dayNumber: n, dayId: dayIdOf.get(n) ?? null })),
  });
  const todayLesson = lessonOn(schedule, today);
  return {
    studentId: row.student_id,
    bookTitle: row.book_title,
    ...schedule,
    today,
    todayLesson: todayLesson ? view(todayLesson) : null,
    upcoming: lessonsBetween(schedule, addDays(today, 1), until).map(view),
    cancelled: cancelledBetween(schedule, today, until),
  };
}

export const SCHEDULE_ROUTES: Route[] = [
  {
    pattern: "/api/schedules",
    methods: {
      async GET(request, db, now) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const all = await listSchedules(db, actor.familyId);
        // 학생은 자기 일정만 봅니다. 보호자(또는 관리 권한)는 가족 학생 모두.
        const rows =
          actor.member.role === "guardian" || actor.canManage ? all : all.filter((r) => r.student_id === actor.member.id);
        const schedules: ScheduleView[] = [];
        for (const row of rows) schedules.push(await scheduleView(db, actor.familyId, row, now));
        return json({ schedules });
      },
    },
  },
  {
    pattern: "/api/students/:studentId/schedule",
    methods: {
      async PUT(request, db, now, { studentId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const student = await getMember(db, actor.familyId, studentId!);
        if (!student || student.role !== "student") return fail(404, "student_not_found", "학생을 찾지 못했어요.");
        const input = checkScheduleInput(await readJson(request));
        if (!input.ok) return fail(400, "invalid_input", input.message);
        const book = await getBookRow(db, actor.familyId, input.value.bookId);
        if (!book) return fail(404, "book_not_found", "단어장을 찾지 못했어요.");
        await saveSchedule(db, { studentId: student.id, ...input.value, updatedAt: isoSeconds(now) });
        const row = await getSchedule(db, actor.familyId, student.id);
        return json({ schedule: await scheduleView(db, actor.familyId, row!, now) });
      },
      async DELETE(request, db, now, { studentId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const student = await getMember(db, actor.familyId, studentId!);
        if (!student || student.role !== "student") return fail(404, "student_not_found", "학생을 찾지 못했어요.");
        await deleteSchedule(db, student.id);
        return json({ ok: true });
      },
    },
  },
  {
    pattern: "/api/students/:studentId/schedule/skip",
    methods: {
      // 휴강 남기기·취소 (#72). 수업 요일의 날만 휴강할 수 있습니다.
      async PUT(request, db, now, { studentId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const row = await getSchedule(db, actor.familyId, studentId!);
        if (!row) return fail(404, "schedule_not_found", "학원 일정을 찾지 못했어요.");
        const body = (await readJson(request)) as { date?: unknown; cancelled?: unknown } | null;
        const date = body?.date;
        if (!isValidDate(date) || !isLessonDay(scheduleOf(row), date) || typeof body?.cancelled !== "boolean") {
          return fail(400, "invalid_input", "학원 가는 날만 휴강할 수 있어요.");
        }
        await setSkip(db, row.student_id, date, body.cancelled);
        return json({ schedule: await scheduleView(db, actor.familyId, row, now) });
      },
    },
  },
];

export function handleScheduleApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(SCHEDULE_ROUTES, request, db, now);
}
