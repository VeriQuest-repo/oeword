// 화면에서 /api/* 를 부르는 함수 (화면 전용, 서버에서는 쓰지 않음). 로그인·구성원 선택 (#3).
import { BUILD_HEADER, isNewerBuild } from "./lib/build";
import type { BookDetail, BookSummary, DaySummary } from "./lib/books";
import type { Language } from "./lib/language";
import type { MemberSummary, SessionResponse, SetupInput } from "./lib/session";
import type { StudyReport } from "./lib/records";
import type { ReviewWords } from "./lib/review";
import type { Schedule, ScheduleView } from "./lib/schedule";
import type { CompletionInput, StudyRecords } from "./lib/study";
import type { MadeTest, MakeTestInput, QuestionCount } from "./lib/smart";
import type { TestDetail, TestSheet, TestSubmitInput, TestSummary } from "./lib/test";
import type { DayWords, WordInput, WordView } from "./lib/words";

/** 서버가 돌려준 한국어 문구를 담은 오류. 화면에 그대로 보여 줍니다. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// 서버가 이 화면보다 새 버전이면 알려 줄 곳 (#82). 화면 맨 위 "새 버전이 있어요" 띠가 듣습니다.
const newVersionListeners = new Set<() => void>();
let newVersionSeen = false;

/** 새 버전이 배포된 걸 알게 되면 부릅니다. 이미 알았으면 바로 부릅니다. 돌려준 함수로 그만 듣습니다. */
export function onNewVersion(listener: () => void): () => void {
  newVersionListeners.add(listener);
  if (newVersionSeen) listener();
  return () => newVersionListeners.delete(listener);
}

function checkBuild(res: Response) {
  if (newVersionSeen || !isNewerBuild(res.headers.get(BUILD_HEADER))) return;
  newVersionSeen = true;
  for (const listener of newVersionListeners) listener();
}

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.", 0);
  }
  checkBuild(res);
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const message =
      typeof data === "object" && data !== null && typeof (data as { message?: unknown }).message === "string"
        ? (data as { message: string }).message
        : "잠시 문제가 생겼어요. 다시 해 주세요.";
    throw new ApiRequestError(message, res.status);
  }
  return data as T;
}

export const api = {
  session: () => request<SessionResponse>("/api/session", "GET"),
  setup: (input: SetupInput) => request<SessionResponse>("/api/setup", "POST", input),
  login: (password: string) => request<SessionResponse>("/api/login", "POST", { password }),
  logout: () => request<SessionResponse>("/api/logout", "POST", {}),
  chooseMember: (memberId: number | null) =>
    request<SessionResponse>("/api/session/member", "PUT", { memberId }),

  // 단어장·Day (#4)
  books: (includeArchived = false) =>
    request<{ books: BookSummary[] }>(`/api/books${includeArchived ? "?archived=1" : ""}`, "GET"),
  createBook: (title: string, language: Language) =>
    request<BookDetail>("/api/books", "POST", { title, language }),
  book: (bookId: number) => request<BookDetail>(`/api/books/${bookId}`, "GET"),
  updateBook: (bookId: number, change: { title?: string; language?: Language; archived?: boolean }) =>
    request<BookDetail>(`/api/books/${bookId}`, "PATCH", change),
  createDay: (bookId: number, input: { dayNumber?: string; title?: string }) =>
    request<BookDetail & { day: DaySummary }>(`/api/books/${bookId}/days`, "POST", input),
  updateDay: (dayId: number, change: { dayNumber?: string; title?: string }) =>
    request<BookDetail>(`/api/days/${dayId}`, "PATCH", change),
  moveDay: (dayId: number, direction: "up" | "down") =>
    request<BookDetail>(`/api/days/${dayId}/move`, "POST", { direction }),
  deleteDay: (dayId: number) => request<BookDetail>(`/api/days/${dayId}`, "DELETE"),

  // 단어 (#5)
  dayWords: (dayId: number) => request<DayWords>(`/api/days/${dayId}/words`, "GET"),
  addWord: (dayId: number, input: WordInput) =>
    request<{ word: WordView; merged?: true }>(`/api/days/${dayId}/words`, "POST", input),
  updateWord: (wordId: number, input: WordInput) => request<{ word: WordView }>(`/api/words/${wordId}`, "PUT", input),
  addWords: (dayId: number, words: WordInput[]) =>
    request<DayWords>(`/api/days/${dayId}/words/bulk`, "POST", { words }),
  deleteWord: (wordId: number) => request<{ ok: true }>(`/api/words/${wordId}`, "DELETE"),

  // 외우기 완료 기록 (#44)
  saveCompletion: (input: CompletionInput) => request<{ id: number }>("/api/study/completions", "POST", input),
  studyRecords: (bookId: number, studentId: number) =>
    request<StudyRecords>(`/api/books/${bookId}/study-records?studentId=${studentId}`, "GET"),

  // 화면 시험 (#10), 시험 기록 (#11)
  submitTest: (input: TestSubmitInput) => request<TestDetail>("/api/tests", "POST", input),
  tests: (studentId: number) =>
    request<{ studentId: number; tests: TestSummary[] }>(`/api/tests?studentId=${studentId}`, "GET"),
  test: (testId: number) => request<TestDetail>(`/api/tests/${testId}`, "GET"),
  // 다시 볼 단어 (#12)
  reviewWords: (studentId: number, language: Language) =>
    request<ReviewWords>(`/api/review-words?studentId=${studentId}&language=${language}`, "GET"),

  // 학원 일정 (#13)
  schedules: () => request<{ schedules: ScheduleView[] }>("/api/schedules", "GET"),
  saveSchedule: (studentId: number, schedule: Schedule) =>
    request<{ schedule: ScheduleView }>(`/api/students/${studentId}/schedule`, "PUT", {
      bookId: schedule.bookId,
      weekdays: schedule.weekdays,
      startDate: schedule.startDate,
      startDayNumber: schedule.startDayNumber,
      daysPerTest: schedule.daysPerTest,
    }),
  /** 휴강 (#72): cancelled=true 면 그날 범위를 다음 수업으로 넘기고, false 면 휴강 취소 */
  skipLesson: (studentId: number, date: string, cancelled: boolean) =>
    request<{ schedule: ScheduleView }>(`/api/students/${studentId}/schedule/skip`, "PUT", { date, cancelled }),
  deleteSchedule: (studentId: number) => request<{ ok: true }>(`/api/students/${studentId}/schedule`, "DELETE"),

  // 시험 만들기 (#14)
  settings: () => request<{ questionCount: QuestionCount }>("/api/settings", "GET"),
  updateSettings: (change: { questionCount: QuestionCount }) =>
    request<{ questionCount: QuestionCount }>("/api/settings", "PATCH", change),
  makeTest: (studentId: number, input: MakeTestInput) =>
    request<MadeTest>(`/api/students/${studentId}/tests`, "POST", input),
  /** 아직 안 본 시험. today: 오늘의 시험(학생 화면), paper: 출력한 시험(체크할 종이 시험) */
  pendingTests: (studentId: number, kind?: "today" | "paper") =>
    request<{ studentId: number; tests: TestSummary[] }>(
      `/api/tests?studentId=${studentId}&pending=${kind ?? "1"}`,
      "GET",
    ),
  markPrinted: (testId: number) => request<{ ok: true }>(`/api/tests/${testId}/printed`, "POST"),
  testSheet: (testId: number) => request<TestSheet>(`/api/tests/${testId}/sheet`, "GET"),
  deleteTest: (testId: number) => request<{ ok: true }>(`/api/tests/${testId}`, "DELETE"),

  // 종이 시험 체크 (#16)
  testByNumber: (studentId: number, testNumber: number) =>
    request<{ studentId: number; tests: TestSummary[] }>(`/api/tests?studentId=${studentId}&number=${testNumber}`, "GET"),
  savePaperResult: (testId: number, wrongPositions: number[]) =>
    request<TestDetail>(`/api/tests/${testId}/paper-result`, "PUT", { wrongPositions }),

  // 구성원·가족 비밀번호 (#18, 관리 권한)
  addMember: (name: string, role: MemberSummary["role"]) =>
    request<{ members: MemberSummary[] }>("/api/members", "POST", { name, role }),
  renameMember: (memberId: number, name: string) =>
    request<{ members: MemberSummary[] }>(`/api/members/${memberId}`, "PATCH", { name }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: true }>("/api/family/password", "PUT", { currentPassword, newPassword }),

  // 공부 기록 (#17)
  studyReport: (studentId: number, end: string | null) =>
    request<StudyReport>(`/api/students/${studentId}/records${end ? `?end=${end}` : ""}`, "GET"),
};

/** 오류를 화면에 보여 줄 문구로 바꿉니다. */
export function errorMessage(e: unknown): string {
  return e instanceof ApiRequestError ? e.message : "잠시 문제가 생겼어요. 다시 해 주세요.";
}
