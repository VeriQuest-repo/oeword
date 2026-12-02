// 학원 일정과 3일치 자동 밀기 (#13). 화면과 서버가 함께 쓰는 순수 로직입니다.
//
// 학원은 정한 요일마다 Day 를 days_per_test(기본 3)개씩 시험 보고, 수업마다 하루씩 밀립니다.
//   예: 화·목 수업, 시작 화요일 Day 4·5·6 → 목 Day 5·6·7 → 다음 화 Day 6·7·8 …
// 시작 날짜(start_date)는 시작 범위로 시험 보는 수업 날이고, 그 뒤 수업마다 시작 Day 가 1씩 늘어납니다.
// 범위를 직접 고치면 그 수업 날을 새 시작으로 삼습니다 (이후 수업도 고친 범위에서 이어서 밀림).
// 휴강한 날(skips, #72)은 수업으로 세지 않아, 그날 범위가 다음 수업으로 그대로 넘어갑니다.
// 날짜는 모두 한국 시간 기준 YYYY-MM-DD 입니다.
import { DAY_NUMBER_MAX } from "./books";

export const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;
export const DAYS_PER_TEST_MAX = 10;
const DAY_MS = 24 * 3600 * 1000;
/** 이보다 멀리는 세지 않습니다 (잘못된 입력으로 끝없이 돌지 않게). */
const SEARCH_LIMIT_DAYS = 366 * 5;

/** 저장된 학원 일정 (학생마다 하나) */
export interface Schedule {
  bookId: number;
  /** 수업 요일 비트: 일=1, 월=2, 화=4, 수=8, 목=16, 금=32, 토=64 (화·목 = 20) */
  weekdays: number;
  /** 시작 범위로 시험 보는 수업 날 (YYYY-MM-DD) */
  startDate: string;
  startDayNumber: number;
  daysPerTest: number;
  /** 휴강한 날 (YYYY-MM-DD, #72). 없으면 휴강 없음 */
  skips?: readonly string[];
}

/** 미리 보여 주는 기간 (#72: 한 달) */
export const UPCOMING_DAYS = 31;

/** 수업 한 번과 그날 시험 범위 */
export interface Lesson {
  date: string;
  weekday: number;
  dayNumbers: number[];
}

/** 화면에 보여 줄 일정 (GET /api/schedules 응답의 한 학생) */
export interface ScheduleView extends Schedule {
  studentId: number;
  bookTitle: string;
  /** 오늘 (한국 시간) */
  today: string;
  /** 오늘 수업이 있으면 오늘 수업 */
  todayLesson: LessonView | null;
  /** 오늘 다음의 수업들 (가까운 것부터, 한 달치). 휴강한 날은 빠집니다 */
  upcoming: LessonView[];
  /** 오늘부터 한 달 안에 휴강한 날 (#72) */
  cancelled: string[];
}

/** 범위 Day 번호를 실제 Day 로 이은 수업. 단어장에 아직 없는 Day 는 dayId 가 null 입니다. */
export interface LessonView extends Lesson {
  days: { dayNumber: number; dayId: number | null }[];
}

export function weekdayBit(weekday: number): number {
  return 1 << weekday;
}

/** 요일 비트를 요일 번호 목록으로. 예: 20 → [2, 4] (화, 목) */
export function weekdaysOf(mask: number): number[] {
  return WEEKDAY_LABELS.map((_, i) => i).filter((i) => (mask & weekdayBit(i)) !== 0);
}

/** 예: 20 → "화·목" */
export function weekdaysLabel(mask: number): string {
  return weekdaysOf(mask)
    .map((i) => WEEKDAY_LABELS[i])
    .join("·");
}

/** 한국 시간 오늘 날짜 */
export function todayKst(now: Date): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function toTime(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  return new Date(toTime(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0=일 … 6=토 */
export function weekdayOf(date: string): number {
  return new Date(toTime(date)).getUTCDay();
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = toTime(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function isLessonDay(schedule: Pick<Schedule, "weekdays">, date: string): boolean {
  return (schedule.weekdays & weekdayBit(weekdayOf(date))) !== 0;
}

/** 수업 요일이고 휴강하지 않은 날 */
function isLesson(schedule: Pick<Schedule, "weekdays" | "skips">, date: string): boolean {
  return isLessonDay(schedule, date) && !(schedule.skips ?? []).includes(date);
}

/** 범위 Day 번호들. 예: 시작 4, 3개 → [4, 5, 6] */
export function rangeFrom(startDayNumber: number, daysPerTest: number): number[] {
  return Array.from({ length: daysPerTest }, (_, i) => startDayNumber + i);
}

/**
 * 그날 수업과 범위. 수업 요일이 아니거나, 휴강했거나, 시작 날짜보다 앞이면 null.
 * 범위의 첫 Day = 시작 Day + (시작 날짜부터 그날 앞까지의 수업 수, 휴강 뺌).
 */
export function lessonOn(schedule: Schedule, date: string): Lesson | null {
  if (!isLesson(schedule, date) || date < schedule.startDate) return null;
  let passed = 0;
  for (let d = schedule.startDate; d < date; d = addDays(d, 1)) {
    if (isLesson(schedule, d)) passed++;
  }
  return {
    date,
    weekday: weekdayOf(date),
    dayNumbers: rangeFrom(schedule.startDayNumber + passed, schedule.daysPerTest),
  };
}

/**
 * from 날짜부터(포함) 가까운 수업 count 개. 시작 날짜 앞의 수업 요일은 건너뜁니다.
 * 예: 화·목, 시작 화 Day 4 → 화 [4,5,6], 목 [5,6,7], 화 [6,7,8] …
 */
export function lessonsFrom(schedule: Schedule, from: string, count: number): Lesson[] {
  const lessons: Lesson[] = [];
  if (schedule.weekdays < 1 || count < 1) return lessons;
  let date = from < schedule.startDate ? schedule.startDate : from;
  // 첫 수업만 시작 날짜부터 세고, 그 뒤로는 수업마다 1씩 늘립니다.
  let start: number | null = null;
  for (let i = 0; i < SEARCH_LIMIT_DAYS && lessons.length < count; i++) {
    if (isLesson(schedule, date)) {
      start ??= lessonOn(schedule, date)!.dayNumbers[0]!;
      lessons.push({ date, weekday: weekdayOf(date), dayNumbers: rangeFrom(start, schedule.daysPerTest) });
      start++;
    }
    date = addDays(date, 1);
  }
  return lessons;
}

/** from 부터 to 까지(양 끝 포함)의 수업. 휴강한 날은 빠집니다. */
export function lessonsBetween(schedule: Schedule, from: string, to: string): Lesson[] {
  const lessons: Lesson[] = [];
  for (const lesson of lessonsFrom(schedule, from, 400)) {
    if (lesson.date > to) break;
    lessons.push(lesson);
  }
  return lessons;
}

/** from 부터 to 까지(양 끝 포함) 휴강한 수업 날 (시작 날짜 앞은 빼고) */
export function cancelledBetween(schedule: Schedule, from: string, to: string): string[] {
  // filter 가 만든 복사본을 정렬합니다 (toSorted 는 tsconfig lib ES2022 에 없음).
  return (
    (schedule.skips ?? [])
      .filter((d) => d >= from && d <= to && d >= schedule.startDate && isLessonDay(schedule, d))
      // oxlint-disable-next-line unicorn/no-array-sort
      .sort()
  );
}

/**
 * 범위를 직접 고칠 때: 그 수업 날을 새 시작으로 바꾼 일정을 돌려줍니다.
 * 이후 수업은 고친 범위에서 다시 하루씩 밀립니다. (학원 쉬는 날, 진도가 달라진 날에 씀)
 */
export function reanchor(schedule: Schedule, date: string, startDayNumber: number): Schedule {
  return { ...schedule, startDate: date, startDayNumber };
}

/** 범위 이름. 예: [4, 5, 6] → "Day 4·5·6" */
export function rangeLabel(dayNumbers: readonly number[]): string {
  return dayNumbers.length === 0 ? "" : `Day ${dayNumbers.join("·")}`;
}

/** 날짜 이름. 예: "12월 2일 (화)" */
export function dateLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일 (${WEEKDAY_LABELS[weekdayOf(date)]})`;
}

/** 오늘·내일이면 앞에 붙여 줍니다. 예: "내일 · 12월 2일 (화)" */
export function relativeDateLabel(date: string, today: string): string {
  if (date === today) return `오늘 · ${dateLabel(date)}`;
  if (date === addDays(today, 1)) return `내일 · ${dateLabel(date)}`;
  return dateLabel(date);
}

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

/** PUT /api/students/:id/schedule 요청 검사 */
export function checkScheduleInput(body: unknown): Checked<Schedule> {
  if (typeof body !== "object" || body === null) return { ok: false, message: "학원 일정을 읽지 못했어요." };
  const { bookId, weekdays, startDate, startDayNumber, daysPerTest } = body as Record<string, unknown>;
  if (!Number.isSafeInteger(bookId) || (bookId as number) < 1) return { ok: false, message: "단어장을 골라 주세요." };
  if (!Number.isInteger(weekdays) || (weekdays as number) < 1 || (weekdays as number) > 127) {
    return { ok: false, message: "학원 가는 요일을 하나 이상 골라 주세요." };
  }
  if (!isValidDate(startDate)) return { ok: false, message: "시작 날짜를 골라 주세요." };
  if (!isLessonDay({ weekdays: weekdays as number }, startDate)) {
    return { ok: false, message: `시작 날짜는 학원 가는 요일(${weekdaysLabel(weekdays as number)}) 중 하루로 골라 주세요.` };
  }
  if (!Number.isInteger(startDayNumber) || (startDayNumber as number) < 1 || (startDayNumber as number) > DAY_NUMBER_MAX) {
    return { ok: false, message: `시작 Day는 1부터 ${DAY_NUMBER_MAX} 사이로 적어 주세요.` };
  }
  const per = daysPerTest === undefined ? 3 : daysPerTest;
  if (!Number.isInteger(per) || (per as number) < 1 || (per as number) > DAYS_PER_TEST_MAX) {
    return { ok: false, message: `한 번에 보는 Day 수는 1부터 ${DAYS_PER_TEST_MAX} 사이로 골라 주세요.` };
  }
  return {
    ok: true,
    value: {
      bookId: bookId as number,
      weekdays: weekdays as number,
      startDate,
      startDayNumber: startDayNumber as number,
      daysPerTest: per as number,
    },
  };
}
