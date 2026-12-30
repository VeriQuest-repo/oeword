import { useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ConfirmButton, ErrorText, Panel, PrimaryButton } from "../../components/ui";
import { type BookDetail, type BookSummary, dayLabel } from "../../lib/books";
import { useTodayKst } from "../../components/useTodayKst";
import { type LessonView, rangeLabel, relativeDateLabel, type ScheduleView } from "../../lib/schedule";
import type { MemberSummary } from "../../lib/session";
import { DEFAULT_PASS_SCORE, type MadeTest, QUESTION_COUNTS, type QuestionCount } from "../../lib/smart";
import { directionHint, directionLabel, hintLabel } from "../../lib/language";
import { type TestDirection, type TestSummary } from "../../lib/test";
import { testLine } from "../test/AssignedTests";

const directions: TestDirection[] = ["en_ko", "ko_en", "mixed"];

type Amount = { mode: "smart"; count: QuestionCount } | { mode: "full" };

/** 출제 구성 문구. 예: "틀린 단어 8 · 처음 보는 단어 16 · 오래 안 본 단어 6" */
export function countsLabel(counts: NonNullable<MadeTest["counts"]>): string {
  return [
    counts.wrong > 0 && `틀린 단어 ${counts.wrong}`,
    counts.new > 0 && `처음 보는 단어 ${counts.new}`,
    counts.old > 0 && `오래 안 본 단어 ${counts.old}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 수업 범위 중 단어장에 있는 Day 들 */
const dayIdsOf = (lesson: LessonView) => lesson.days.flatMap((d) => (d.dayId === null ? [] : [d.dayId]));

// 시험 만들기 (#14, #68): 학생 → 시험 날짜·커트라인 → 범위(학원 일정으로 자동 제안, Day 직접 선택) → 문제 수(전체 / 스마트 30·40·50)
// → 형식 → 학생 화면으로 보내기 (필요하면 시험지도 출력). 모든 시험은 학생 화면으로 갑니다 (12/2 대표 결정).
export default function MakeTestPage({
  members,
  onPrint,
  onCheckPaper,
}: {
  members: MemberSummary[];
  /** 시험지 출력 화면 열기 (#15) */
  onPrint?: (testId: number) => void;
  /** 종이 시험 결과 체크 열기 (#16) */
  onCheckPaper?: (testId: number) => void;
}) {
  const students = members.filter((m) => m.role === "student");
  const [studentId, setStudentId] = useState<number | null>(students[0]?.id ?? null);
  const [schedules, setSchedules] = useState<ScheduleView[] | null>(null);
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [defaultCount, setDefaultCount] = useState<QuestionCount>(30);
  const [error, setError] = useState<string | null>(null);
  // 화면을 켜 둔 채 날이 바뀌면 학원 일정(오늘·다음 수업)을 다시 불러옵니다 (#82).
  const [today, checkToday] = useTodayKst();

  useEffect(() => {
    let alive = true;
    Promise.all([api.schedules(), api.books(), api.settings()])
      .then(([s, b, settings]) => {
        if (!alive) return;
        setError(null);
        setSchedules(s.schedules);
        setBooks(b.books);
        setDefaultCount(settings.questionCount);
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
    // 날이 바뀌면(today) 학원 일정의 오늘·다음 수업이 달라지므로 다시 불러옵니다.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- today 는 다시 불러올 때를 정하는 값
  }, [today]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">시험 만들기</h1>
      <ErrorText message={error} />
      {students.length > 1 && (
        <Panel>
          <h2 className="mb-3 text-lg font-semibold text-slate-800">누구의 시험인가요?</h2>
          <div className="flex flex-wrap gap-2">
            {students.map((st) => (
              <ChoiceButton key={st.id} selected={st.id === studentId} onClick={() => setStudentId(st.id)}>
                {st.name}
              </ChoiceButton>
            ))}
          </div>
        </Panel>
      )}
      {students.length === 0 ? (
        <Panel>
          <p className="text-base text-slate-600">학생이 없어요.</p>
        </Panel>
      ) : schedules === null || books === null || studentId === null ? (
        !error && <p className="text-base text-slate-400">불러오는 중…</p>
      ) : (
        <MakeTestForm
          key={studentId}
          student={students.find((s) => s.id === studentId)!}
          schedule={schedules.find((s) => s.studentId === studentId) ?? null}
          books={books.filter((b) => !b.archived)}
          defaultCount={defaultCount}
          today={today}
          checkToday={checkToday}
          onPrint={onPrint}
          onCheckPaper={onCheckPaper}
        />
      )}
    </div>
  );
}

function MakeTestForm({
  student,
  schedule,
  books,
  defaultCount,
  today,
  checkToday,
  onPrint,
  onCheckPaper,
}: {
  student: MemberSummary;
  schedule: ScheduleView | null;
  books: BookSummary[];
  defaultCount: QuestionCount;
  /** 한국 날짜 오늘. 화면을 켜 둔 채 날이 바뀌면 바뀝니다 (#82). */
  today: string;
  /** 지금 날짜를 다시 확인해 돌려줍니다. */
  checkToday: () => string;
  onPrint?: (testId: number) => void;
  onCheckPaper?: (testId: number) => void;
}) {
  // 제안 범위: 오늘 수업, 다음 수업. 처음에는 다음 수업 범위를 골라 둡니다 (보통 다음 학원 날을 준비하는 시험).
  const suggestions: LessonView[] = schedule
    ? [...(schedule.todayLesson ? [schedule.todayLesson] : []), ...schedule.upcoming.slice(0, 1)]
    : [];
  const first = schedule?.upcoming[0] ?? schedule?.todayLesson ?? null;

  // 범위: 직접 고르기 전에는 학원 일정의 제안 범위를 따라갑니다. 그래서 화면을 켜 둔 채 날이 바뀌어
  // 일정을 다시 불러오면 새 제안 범위로 바뀝니다 (#82). 직접 고르면(null 이 아니면) 그대로 둡니다.
  const [chosenBookId, setChosenBookId] = useState<number | null>(null);
  const [chosenDays, setChosenDays] = useState<number[] | null>(null);
  const bookId = chosenBookId ?? schedule?.bookId ?? (books.length === 1 ? books[0]!.id : null);
  const picked = chosenDays ?? (first ? dayIdsOf(first) : []);
  const [loaded, setLoaded] = useState<BookDetail | null>(null);
  const detail = loaded?.book.id === bookId ? loaded : null;
  // 기본값 (12/2 대표 결정): 시험 날짜 오늘, 커트라인 80점, 문제 수 전체, 형식 한→영
  // 시험 날짜: 직접 고른 날이 지나면(화면을 켜 둔 채 날이 바뀌면) 오늘로 돌아갑니다 (#82).
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const testDate = chosenDate !== null && chosenDate >= today ? chosenDate : today;
  const [passScore, setPassScore] = useState(DEFAULT_PASS_SCORE);
  const [amount, setAmount] = useState<Amount>({ mode: "full" });
  const [direction, setDirection] = useState<TestDirection>("ko_en");
  const [hint, setHint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<(MadeTest & { testDate: string }) | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (bookId === null) return;
    let alive = true;
    api
      .book(bookId)
      .then((d) => {
        if (alive) setLoaded(d);
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [bookId]);

  const language = books.find((b) => b.id === bookId)?.language;
  const days = detail?.days ?? [];
  const pickedDays = days.filter((d) => picked.includes(d.id));
  const wordCount = pickedDays.reduce((sum, d) => sum + d.wordCount, 0);

  function chooseBook(id: number) {
    setChosenBookId(id);
    if (id !== bookId) setChosenDays([]);
    else setChosenDays(picked);
  }

  function chooseLesson(lesson: LessonView) {
    if (schedule) setChosenBookId(schedule.bookId);
    setChosenDays(dayIdsOf(lesson));
  }

  function toggle(dayId: number) {
    setChosenBookId(bookId);
    setChosenDays(picked.includes(dayId) ? picked.filter((id) => id !== dayId) : [...picked, dayId]);
  }

  async function make(print: boolean) {
    // 켜 둔 화면에서 날이 바뀌었으면 시험 날짜·범위를 오늘 기준으로 맞춘 뒤 다시 확인받습니다 (#82).
    if (checkToday() !== today) {
      setMade(null);
      setError("날짜가 바뀌어서 시험 날짜와 학원 범위를 오늘 기준으로 다시 맞췄어요. 확인하고 다시 눌러 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    setMade(null);
    try {
      const result = await api.makeTest(student.id, {
        mode: amount.mode,
        count: amount.mode === "smart" ? amount.count : defaultCount,
        direction,
        firstLetterHint: direction !== "en_ko" && hint,
        testDate,
        passScore,
        dayIds: picked,
      });
      setMade({ ...result, testDate });
      setRefreshKey((n) => n + 1);
      if (print) onPrint?.(result.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Panel>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="test-date" className="mb-3 block text-lg font-semibold text-slate-800">
              시험 날짜
            </label>
            <input
              id="test-date"
              type="date"
              value={testDate}
              min={today}
              // 지난 날짜는 학생 '오늘의 시험'에 뜨지 않아 고를 수 없게 합니다 (#82). 달력이 min 을 무시하는 기기도 있어 한 번 더 거릅니다.
              onChange={(e) => e.target.value && e.target.value >= today && setChosenDate(e.target.value)}
              className="min-h-14 w-full rounded-2xl border border-slate-300 bg-white px-4 text-lg text-slate-900 focus:border-indigo-500 focus:outline-none sm:max-w-xs"
            />
            <p className="mt-2 text-base text-slate-500">
              {testDate === today ? "오늘 바로" : `${relativeDateLabel(testDate, today)}에`} {student.name}의 오늘의 시험에 떠요
            </p>
          </div>
          <div>
            <label htmlFor="pass-score" className="mb-3 flex items-baseline justify-between text-lg font-semibold text-slate-800">
              커트라인
              <span className="text-2xl font-bold text-indigo-700">{passScore}점</span>
            </label>
            <input
              id="pass-score"
              type="range"
              min={0}
              max={100}
              step={5}
              value={passScore}
              onChange={(e) => setPassScore(Number(e.target.value))}
              className="h-12 w-full accent-indigo-600"
            />
            <p className="mt-1 text-base text-slate-500">넘지 못하면 같은 단어로 재시험을 봐요</p>
          </div>
        </div>
      </Panel>

      <Panel>
        <h2 className="mb-3 text-lg font-semibold text-slate-800">시험 범위</h2>
        {suggestions.length > 0 ? (
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {suggestions.map((lesson) => {
              const ids = dayIdsOf(lesson);
              const selected = ids.length > 0 && ids.length === picked.length && ids.every((id) => picked.includes(id));
              return (
                <ChoiceButton key={lesson.date} selected={selected} disabled={ids.length === 0} onClick={() => chooseLesson(lesson)}>
                  <span className="block text-sm font-normal opacity-80">{relativeDateLabel(lesson.date, schedule!.today)} 학원</span>
                  <span className="block">{rangeLabel(lesson.dayNumbers)}</span>
                  {ids.length < lesson.days.length && (
                    <span className="block text-sm font-normal opacity-80">
                      {rangeLabel(lesson.days.filter((d) => d.dayId === null).map((d) => d.dayNumber))}은(는) 아직 없어요
                    </span>
                  )}
                </ChoiceButton>
              );
            })}
          </div>
        ) : (
          <p className="mb-4 text-base text-slate-500">설정에서 학원 일정을 정하면 범위를 자동으로 골라 드려요.</p>
        )}

        {books.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {books.map((b) => (
              <ChoiceButton key={b.id} selected={b.id === bookId} onClick={() => chooseBook(b.id)}>
                {b.title}
              </ChoiceButton>
            ))}
          </div>
        )}
        {bookId === null ? (
          books.length === 0 && <p className="text-base text-slate-600">단어장을 먼저 만들어 주세요.</p>
        ) : !detail ? (
          <p className="text-base text-slate-400">불러오는 중…</p>
        ) : days.length === 0 ? (
          <p className="text-base text-slate-600">이 단어장에는 아직 Day가 없어요.</p>
        ) : (
          <>
            <p className="mb-2 text-base text-slate-500">Day를 직접 고를 수도 있어요</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {days.map((d) => (
                <ChoiceButton
                  key={d.id}
                  selected={picked.includes(d.id)}
                  disabled={d.wordCount === 0}
                  onClick={() => toggle(d.id)}
                  className="px-3"
                >
                  <span className="block break-words">{dayLabel(d)}</span>
                  <span className="block text-sm font-normal opacity-80">{d.wordCount}단어</span>
                </ChoiceButton>
              ))}
            </div>
          </>
        )}
      </Panel>

      <Panel>
        <h2 className="mb-1 text-lg font-semibold text-slate-800">문제 수</h2>
        <p className="mb-3 text-base text-slate-500">
          스마트 출제는 틀린 단어를 모두 넣고, 남은 자리를 처음 보는 단어와 오래 안 본 맞힌 단어로 채워요.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <ChoiceButton selected={amount.mode === "full"} onClick={() => setAmount({ mode: "full" })}>
            <span className="block">전체</span>
            <span className="block text-sm font-normal opacity-80">{picked.length > 0 ? `약 ${wordCount}문제` : "범위 전부"}</span>
          </ChoiceButton>
          {QUESTION_COUNTS.map((n) => (
            <ChoiceButton
              key={n}
              selected={amount.mode === "smart" && amount.count === n}
              onClick={() => setAmount({ mode: "smart", count: n })}
            >
              <span className="block">스마트 {n}문제</span>
            </ChoiceButton>
          ))}
        </div>
      </Panel>

      <Panel>
        <h2 className="mb-3 text-lg font-semibold text-slate-800">형식</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {directions.map((d) => (
            <ChoiceButton key={d} selected={direction === d} onClick={() => setDirection(d)}>
              <span className="block break-words">{directionLabel(d, language)}</span>
              <span className="block text-sm font-normal opacity-80">{directionHint(d, language)}</span>
            </ChoiceButton>
          ))}
        </div>
        {direction !== "en_ko" && (
          <label className="mt-4 flex min-h-12 items-center gap-3 text-base text-slate-700">
            <input
              type="checkbox"
              checked={hint}
              onChange={(e) => setHint(e.target.checked)}
              className="size-6 shrink-0 accent-indigo-600"
            />
            {hintLabel(language)}
          </label>
        )}
      </Panel>

      <ErrorText message={error} />
      {made && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-800">
          {made.testNumber}회 시험을 {student.name}에게 보냈어요 ({relativeDateLabel(made.testDate, today)}). {made.total}문제
          {made.counts && ` (${countsLabel(made.counts)})`}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        {onPrint && (
          // PrimaryButton 에 색을 덮어쓰면 글자색(text-white)이 이겨 글자가 안 보여서, 테두리 버튼을 따로 둡니다.
          <button
            type="button"
            disabled={picked.length === 0 || busy}
            onClick={() => make(true)}
            className="min-h-14 rounded-2xl border-2 border-indigo-600 bg-white px-6 text-lg font-semibold text-indigo-700 hover:bg-indigo-50 disabled:border-indigo-200 disabled:text-indigo-300"
          >
            보내고 시험지 출력
          </button>
        )}
        <PrimaryButton type="button" disabled={picked.length === 0 || busy} onClick={() => make(false)}>
          {busy ? "만드는 중…" : picked.length === 0 ? "Day를 골라 주세요" : "학생 화면으로 보내기"}
        </PrimaryButton>
      </div>

      <PendingTests studentId={student.id} studentName={student.name} refreshKey={refreshKey} today={today}
        onPrint={onPrint}
        onCheckPaper={onCheckPaper}
      />
    </div>
  );
}

/** 만들어 두고 아직 안 본 시험. 지우거나 (#15) 시험지를 다시 출력할 수 있습니다. */
function PendingTests({
  studentId,
  studentName,
  refreshKey,
  today,
  onPrint,
  onCheckPaper,
}: {
  studentId: number;
  studentName: string;
  refreshKey: number;
  today: string;
  onPrint?: (testId: number) => void;
  onCheckPaper?: (testId: number) => void;
}) {
  const [reload, setReload] = useState(0);
  const key = `${studentId}:${refreshKey}:${reload}`;
  const [loaded, setLoaded] = useState<{ key: string; tests: TestSummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tests = loaded?.key === key ? loaded.tests : (loaded?.tests ?? null);

  useEffect(() => {
    let alive = true;
    api
      .pendingTests(Number(key.split(":")[0]))
      .then(({ tests: list }) => {
        if (alive) setLoaded({ key, tests: list });
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [key]);

  async function remove(testId: number) {
    setError(null);
    try {
      await api.deleteTest(testId);
      setReload((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (!tests || tests.length === 0) return error ? <ErrorText message={error} /> : null;
  return (
    <Panel>
      <h2 className="text-lg font-semibold text-slate-800">{studentName}의 아직 안 본 시험</h2>
      <ErrorText message={error} />
      <ul className="mt-2 divide-y divide-slate-100">
        {tests.map((t) => (
          <li key={t.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0 text-base text-slate-800">
              {t.testDate && (
                <span className="mr-2 inline-block rounded-lg bg-slate-100 px-2 py-0.5 text-sm text-slate-600">
                  {relativeDateLabel(t.testDate, today)}
                </span>
              )}
              {testLine(t)}
            </span>
            <span className="flex shrink-0 gap-1">
              {onPrint && (
                <button
                  type="button"
                  onClick={() => onPrint(t.id)}
                  className="min-h-12 rounded-2xl px-4 text-base font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  시험지
                </button>
              )}
              {onCheckPaper && (
                <button
                  type="button"
                  onClick={() => onCheckPaper(t.id)}
                  className="min-h-12 rounded-2xl px-4 text-base font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  결과 입력
                </button>
              )}
              <ConfirmButton label="지우기" confirmLabel="정말 지우기" onConfirm={() => remove(t.id)} />
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
