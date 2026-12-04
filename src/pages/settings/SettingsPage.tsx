import { useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ConfirmButton, ErrorText, inputClass, OutlineButton, Panel, PrimaryButton } from "../../components/ui";
import type { BookSummary } from "../../lib/books";
import {
  type LessonView,
  rangeLabel,
  reanchor,
  relativeDateLabel,
  type ScheduleView,
  todayKst,
  weekdaysLabel,
} from "../../lib/schedule";
import type { MemberSummary, SessionResponse } from "../../lib/session";
import { QUESTION_COUNTS, type QuestionCount } from "../../lib/smart";
import { ManageModeSetting, MembersSetting, PasswordSetting } from "./FamilySettings";
import ScheduleEditor from "./ScheduleEditor";

type Ready = Extract<SessionResponse, { state: "ready" }>;

// 설정 메뉴.
// - 보호자(관리 방식과 상관없이): 관리 방식·구성원·가족 비밀번호 (#18)
// - 관리 권한: 학생별 학원 일정 (#13), 스마트 출제 기본 문제 수 (#14)
export default function SettingsPage({
  session,
  onSessionChange,
}: {
  session: Ready;
  onSessionChange: (session: SessionResponse) => void;
}) {
  const guardian = session.member.role === "guardian";

  // 관리 방식·구성원이 바뀌면 메뉴·구성원 목록이 함께 바뀌므로 세션을 다시 받습니다.
  async function refresh() {
    onSessionChange(await api.session());
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">설정</h1>
      {guardian && (
        <ManageModeSetting
          mode={session.manageMode}
          onChange={async (manageMode) => {
            await api.updateSettings({ manageMode });
            await refresh();
          }}
        />
      )}
      {session.canManage && <ScheduleSettings members={session.members} />}
      {session.canManage && <QuestionCountSetting />}
      {guardian && <MembersSetting members={session.members} me={session.member} onChange={refresh} />}
      {guardian && <PasswordSetting />}
    </div>
  );
}

/** 학생별 학원 일정 (#13) */
function ScheduleSettings({ members }: { members: MemberSummary[] }) {
  const students = members.filter((m) => m.role === "student");
  const [schedules, setSchedules] = useState<ScheduleView[] | null>(null);
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.schedules(), api.books()])
      .then(([s, b]) => {
        setSchedules(s.schedules);
        setBooks(b.books);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  function replace(studentId: number, view: ScheduleView | null) {
    setSchedules((list) => [...(list ?? []).filter((s) => s.studentId !== studentId), ...(view ? [view] : [])]);
  }

  return (
    <section className="space-y-4">
      <ErrorText message={error} />
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">학원 일정</h2>
          <p className="mt-1 text-base text-slate-500">
            요일과 시작 범위만 정하면 수업마다 하루씩 밀린 범위가 자동으로 나와요. 학원 범위와 다르면 그 수업의 범위를 고쳐
            주세요.
          </p>
        </div>
        {schedules === null || books === null ? (
          !error && <p className="text-base text-slate-400">불러오는 중…</p>
        ) : students.length === 0 ? (
          <Panel>
            <p className="text-base text-slate-600">학생이 없어요.</p>
          </Panel>
        ) : (
          students.map((st) => (
            <StudentSchedule
              key={st.id}
              student={st}
              books={books}
              view={schedules.find((s) => s.studentId === st.id) ?? null}
              onChange={(view) => replace(st.id, view)}
            />
          ))
        )}
      </div>
    </section>
  );
}

/** 스마트 출제 기본 문제 수 (30·40·50). 시험 만들기에서 처음 골라 두는 값이고, 다시 볼 단어 수에도 씁니다. */
function QuestionCountSetting() {
  const [count, setCount] = useState<QuestionCount | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .settings()
      .then((s) => setCount(s.questionCount))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  async function choose(n: QuestionCount) {
    const before = count;
    setCount(n);
    setError(null);
    try {
      setCount((await api.updateSettings({ questionCount: n })).questionCount);
    } catch (e) {
      setCount(before);
      setError(errorMessage(e));
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">기본 문제 수</h2>
        <p className="mt-1 text-base text-slate-500">
          시험 만들기의 스마트 출제에서 처음 골라 두는 문제 수예요. 다시 볼 단어도 이만큼 모아요.
        </p>
      </div>
      <Panel>
        <ErrorText message={error} />
        <div className="flex flex-wrap gap-2">
          {QUESTION_COUNTS.map((n) => (
            <ChoiceButton key={n} selected={count === n} disabled={count === null} onClick={() => choose(n)}>
              {n}문제
            </ChoiceButton>
          ))}
        </div>
      </Panel>
    </section>
  );
}

function StudentSchedule({
  student,
  books,
  view,
  onChange,
}: {
  student: MemberSummary;
  books: BookSummary[];
  view: ScheduleView | null;
  onChange: (view: ScheduleView | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackToday] = useState(() => todayKst(new Date()));
  const today = view?.today ?? fallbackToday;
  const activeBooks = books.filter((b) => !b.archived);

  async function remove() {
    setError(null);
    try {
      await api.deleteSchedule(student.id);
      onChange(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Panel>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold text-slate-800">{student.name}</h3>
        {view && !editing && (
          <p className="text-base text-slate-500">
            {weekdaysLabel(view.weekdays)} · {view.bookTitle} · 한 번에 Day {view.daysPerTest}개
          </p>
        )}
      </div>
      <ErrorText message={error} />
      {editing ? (
        activeBooks.length === 0 ? (
          <p className="text-base text-slate-600">단어장을 먼저 만들어 주세요.</p>
        ) : (
          <ScheduleEditor
            studentId={student.id}
            today={today}
            books={activeBooks}
            current={view}
            onSaved={(next) => {
              onChange(next);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        )
      ) : view ? (
        <>
          <p className="text-sm text-slate-500">오늘부터 한 달 일정이에요. 학원이 쉬면 "휴강"을 눌러요. 그날 범위가 다음 수업으로 넘어가요.</p>
          <ul className="divide-y divide-slate-100">
            {[
              ...(view.todayLesson ? [view.todayLesson] : []),
              ...view.upcoming,
              ...view.cancelled.map((date) => ({ date, cancelled: true as const })),
            ]
              // oxlint-disable-next-line unicorn/no-array-sort
              .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
              .map((lesson) =>
                "cancelled" in lesson ? (
                  <CancelledRow
                    key={lesson.date}
                    date={lesson.date}
                    today={today}
                    onRestore={async () => onChange((await api.skipLesson(student.id, lesson.date, false)).schedule)}
                  />
                ) : (
                  <LessonRow
                    key={lesson.date}
                    lesson={lesson}
                    today={today}
                    onFix={async (firstDay) => {
                      const { schedule } = await api.saveSchedule(student.id, reanchor(view, lesson.date, firstDay));
                      onChange(schedule);
                    }}
                    onCancel={async () => onChange((await api.skipLesson(student.id, lesson.date, true)).schedule)}
                  />
                ),
              )}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <OutlineButton onClick={() => setEditing(true)}>일정 바꾸기</OutlineButton>
            <ConfirmButton label="일정 지우기" confirmLabel="정말 지우기" onConfirm={remove} />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-base text-slate-600">아직 학원 일정이 없어요.</p>
          <PrimaryButton type="button" onClick={() => setEditing(true)}>
            학원 일정 정하기
          </PrimaryButton>
        </div>
      )}
    </Panel>
  );
}

/** 휴강한 수업 날 (#72). "휴강 취소"로 되돌립니다. */
function CancelledRow({ date, today, onRestore }: { date: string; today: string; onRestore: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-base text-slate-400 line-through">{relativeDateLabel(date, today)}</p>
          <p className="text-lg font-semibold text-slate-500">
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-base">휴강</span>
          </p>
        </div>
        <OutlineButton
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onRestore();
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          }}
          className="shrink-0"
        >
          휴강 취소
        </OutlineButton>
      </div>
      <ErrorText message={error} />
    </li>
  );
}

/**
 * 수업 한 번. "범위 고치기"로 그 수업의 첫 Day 를 바꾸면 이후 수업도 거기서부터 밀립니다.
 * "휴강"(#72)을 누르면 그날을 수업에서 빼고, 그날 범위가 다음 수업으로 넘어갑니다.
 */
function LessonRow({
  lesson,
  today,
  onFix,
  onCancel,
}: {
  lesson: LessonView;
  today: string;
  onFix: (firstDay: number) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [value, setValue] = useState(String(lesson.dayNumbers[0] ?? 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = lesson.days.filter((d) => d.dayId === null).map((d) => d.dayNumber);

  async function save() {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) {
      setError("첫 Day 번호를 숫자로 적어 주세요.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onFix(n);
      setFixing(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-base text-slate-600">{relativeDateLabel(lesson.date, today)}</p>
          <p className="text-lg font-semibold text-slate-900">{rangeLabel(lesson.dayNumbers)}</p>
          {missing.length > 0 && (
            <p className="text-sm text-amber-700">{rangeLabel(missing)}은(는) 아직 단어장에 없어요.</p>
          )}
        </div>
        {!fixing && (
          <div className="flex shrink-0 gap-2">
            <OutlineButton
              disabled={cancelling}
              onClick={async () => {
                setCancelling(true);
                setError(null);
                try {
                  await onCancel();
                } catch (e) {
                  setError(errorMessage(e));
                  setCancelling(false);
                }
              }}
            >
              휴강
            </OutlineButton>
            <OutlineButton onClick={() => setFixing(true)}>범위 고치기</OutlineButton>
          </div>
        )}
      </div>
      {!fixing && <ErrorText message={error} />}
      {fixing && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base text-slate-700">이날 첫 Day</span>
            <input
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
              aria-label="이날 범위의 첫 Day 번호"
              className={`${inputClass} w-24`}
            />
            <PrimaryButton type="button" onClick={save} disabled={saving}>
              {saving ? "저장하는 중…" : "저장"}
            </PrimaryButton>
            <OutlineButton onClick={() => setFixing(false)} className="min-h-14">
              취소
            </OutlineButton>
          </div>
          <p className="text-sm text-slate-500">이 수업부터 고친 범위에서 다시 하루씩 밀려요.</p>
          <ErrorText message={error} />
        </div>
      )}
    </li>
  );
}
