import { useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ErrorText, inputClass, OutlineButton, PrimaryButton } from "../../components/ui";
import type { BookSummary } from "../../lib/books";
import {
  addDays,
  checkScheduleInput,
  isLessonDay,
  lessonsBetween,
  rangeLabel,
  relativeDateLabel,
  type Schedule,
  type ScheduleView,
  UPCOMING_DAYS,
  WEEKDAY_LABELS,
  weekdayBit,
} from "../../lib/schedule";

const PER_TEST_CHOICES = [1, 2, 3, 4, 5];

/** 요일을 바꾼 뒤 시작 날짜가 수업 요일이 아니면, 오늘부터 가장 가까운 수업 날로 맞춥니다. */
function nearestLessonDate(weekdays: number, from: string): string {
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    if (isLessonDay({ weekdays }, date)) return date;
  }
  return from;
}

// 학원 일정 정하기 (#13): 단어장 · 요일 · 한 번에 보는 Day 수 · 시작 날짜와 시작 Day. 아래에 미리 보기.
export default function ScheduleEditor({
  studentId,
  today,
  books,
  current,
  onSaved,
  onCancel,
}: {
  studentId: number;
  today: string;
  books: BookSummary[];
  current: ScheduleView | null;
  onSaved: (view: ScheduleView) => void;
  onCancel: () => void;
}) {
  const [bookId, setBookId] = useState<number | null>(current?.bookId ?? (books.length === 1 ? books[0]!.id : null));
  const [weekdays, setWeekdays] = useState(current?.weekdays ?? 0);
  const [perTest, setPerTest] = useState(current?.daysPerTest ?? 3);
  const [startDate, setStartDate] = useState(current?.startDate ?? today);
  const [startDay, setStartDay] = useState(String(current?.startDayNumber ?? 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleWeekday(i: number) {
    const next = weekdays ^ weekdayBit(i);
    setWeekdays(next);
    if (next !== 0 && !isLessonDay({ weekdays: next }, startDate)) setStartDate(nearestLessonDate(next, today));
  }

  const draft = {
    bookId: bookId ?? 0,
    weekdays,
    startDate,
    startDayNumber: Number(startDay),
    daysPerTest: perTest,
  };
  const checked = checkScheduleInput(draft);
  // 한 달치 미리 보기 (#72). 이미 휴강한 날이 있으면 그대로 빼고 보여 줍니다.
  const preview = checked.ok
    ? lessonsBetween(
        { ...checked.value, skips: current?.skips ?? [] },
        checked.value.startDate,
        addDays(checked.value.startDate, UPCOMING_DAYS - 1),
      )
    : [];

  async function save() {
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { schedule } = await api.saveSchedule(studentId, checked.value satisfies Schedule);
      onSaved(schedule);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {books.length > 1 && (
        <div>
          <h4 className="mb-2 text-base font-semibold text-slate-700">단어장</h4>
          <div className="flex flex-wrap gap-2">
            {books.map((b) => (
              <ChoiceButton key={b.id} selected={b.id === bookId} onClick={() => setBookId(b.id)}>
                {b.title}
              </ChoiceButton>
            ))}
          </div>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-base font-semibold text-slate-700">학원 가는 요일</h4>
        <div className="grid grid-cols-7 gap-1.5 sm:max-w-xl">
          {WEEKDAY_LABELS.map((label, i) => (
            <ChoiceButton
              key={label}
              selected={(weekdays & weekdayBit(i)) !== 0}
              onClick={() => toggleWeekday(i)}
              className="px-0"
            >
              <span className="block text-center">{label}</span>
            </ChoiceButton>
          ))}
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-base font-semibold text-slate-700">한 번에 보는 Day 수</h4>
        <div className="flex flex-wrap gap-2">
          {PER_TEST_CHOICES.map((n) => (
            <ChoiceButton key={n} selected={perTest === n} onClick={() => setPerTest(n)} className="min-w-16">
              <span className="block text-center">{n}개</span>
            </ChoiceButton>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 sm:max-w-xl">
        <label className="block">
          <span className="mb-2 block text-base font-semibold text-slate-700">시작 날짜 (수업 날)</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-2 block text-base font-semibold text-slate-700">그날 범위의 첫 Day</span>
          <input
            inputMode="numeric"
            value={startDay}
            onChange={(e) => setStartDay(e.target.value.replace(/\D/g, ""))}
            className={inputClass}
            aria-label="그날 범위의 첫 Day 번호"
          />
        </label>
      </div>

      <div className="rounded-2xl bg-slate-50 p-4">
        <h4 className="text-base font-semibold text-slate-700">미리 보기 (한 달)</h4>
        {preview.length === 0 ? (
          <p className="mt-1 text-base text-slate-500">{checked.ok ? "" : checked.message}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-base text-slate-700">
            {preview.map((l) => (
              <li key={l.date} className="flex flex-wrap justify-between gap-x-4">
                <span>{relativeDateLabel(l.date, today)}</span>
                <span className="font-semibold">{rangeLabel(l.dayNumbers)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ErrorText message={error} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <PrimaryButton type="button" onClick={save} disabled={saving}>
          {saving ? "저장하는 중…" : "저장"}
        </PrimaryButton>
        <OutlineButton onClick={onCancel} className="min-h-14">
          취소
        </OutlineButton>
      </div>
    </div>
  );
}
