import { useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ErrorText, Panel } from "../../components/ui";
import { directionLabel } from "../../lib/language";
import { type CutoffRecord, kstDateOf, type FrequentWrongWord, type RecordTest, type StudyReport } from "../../lib/records";
import { addDays, dateLabel, WEEKDAY_LABELS, weekdayOf } from "../../lib/schedule";
import type { MemberSummary } from "../../lib/session";
import { attemptLabel, MODE_LABELS, type TestDetail } from "../../lib/test";
import TestResult from "../test/TestResult";

// 공부 기록 (#17): 한 주(7일)의 공부한 날·정답률 변화·시험 기록(틀린 단어)과 자주 틀리는 단어.
// 화면 시험과 종이 시험(#16)이 한곳에 모입니다. 보호자는 학생을 바꿔 가며 봅니다.
export default function RecordsPage({
  member,
  members,
  onEditPaper,
}: {
  member: MemberSummary;
  members: MemberSummary[];
  /** 종이 시험 결과 고치기 (관리 권한이 있을 때만) */
  onEditPaper?: (testId: number) => void;
}) {
  const students = member.role === "student" ? [member] : members.filter((m) => m.role === "student");
  const [studentId, setStudentId] = useState<number | null>(students[0]?.id ?? null);
  // 보는 주의 마지막 날. null 이면 오늘까지
  const [end, setEnd] = useState<string | null>(null);
  const [opened, setOpened] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const key = `${studentId}:${end ?? ""}`;
  const [loaded, setLoaded] = useState<{ key: string; report: StudyReport } | null>(null);
  const report = loaded?.key === key ? loaded.report : null;

  useEffect(() => {
    if (studentId === null) return;
    let alive = true;
    api
      .studyReport(studentId, end)
      .then((r) => {
        if (!alive) return;
        setError(null);
        setLoaded({ key: `${studentId}:${end ?? ""}`, report: r });
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [studentId, end]);

  async function openTest(testId: number) {
    setError(null);
    try {
      setOpened(await api.test(testId));
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (opened) {
    return (
      <TestResult
        detail={opened}
        onEditPaper={opened.medium === "paper" && onEditPaper ? () => onEditPaper(opened.id!) : undefined}
        onBack={() => setOpened(null)}
        backLabel="공부 기록"
      />
    );
  }

  const name = students.find((s) => s.id === studentId)?.name ?? "학생";
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
        공부 기록{member.role !== "student" && <span className="text-slate-500"> · {name}</span>}
      </h1>
      {students.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="학생 고르기">
          {students.map((st) => (
            <ChoiceButton key={st.id} selected={st.id === studentId} onClick={() => setStudentId(st.id)}>
              {st.name}
            </ChoiceButton>
          ))}
        </div>
      )}
      <ErrorText message={error} />
      {students.length === 0 ? (
        <Panel>
          <p className="text-base text-slate-600">학생이 없어요.</p>
        </Panel>
      ) : report === null ? (
        !error && <p className="text-base text-slate-400">불러오는 중…</p>
      ) : (
        <>
          <WeekNav report={report} onMove={setEnd} />
          <Summary report={report} />
          <CutoffList records={report.cutoffTests} onOpen={openTest} />
          <div className="grid gap-6 lg:grid-cols-2">
            <DayList report={report} />
            <ScoreChart tests={report.tests} />
          </div>
          <TestList tests={report.tests} onOpen={openTest} />
          <FrequentWrong words={report.frequentWrong} />
        </>
      )}
    </div>
  );
}

/** 예: "11월 24일 (화)" → 짧게 "11/24 (화)" */
function shortDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}/${d} (${WEEKDAY_LABELS[weekdayOf(date)]})`;
}

function WeekNav({ report, onMove }: { report: StudyReport; onMove: (end: string | null) => void }) {
  const atToday = report.end >= report.today;
  const navClass =
    "min-h-12 shrink-0 rounded-2xl px-3 text-base font-medium text-indigo-700 hover:bg-indigo-50 disabled:text-slate-300 disabled:hover:bg-transparent";
  return (
    <div className="flex items-center justify-between gap-2 rounded-3xl bg-white px-2 py-1 ring-1 ring-slate-200">
      <button type="button" className={navClass} onClick={() => onMove(addDays(report.end, -7))}>
        ← 이전 7일
      </button>
      <p className="min-w-0 text-center text-base font-semibold text-slate-800">
        {shortDate(report.start)} ~ {atToday ? "오늘" : shortDate(report.end)}
      </p>
      <button
        type="button"
        className={navClass}
        disabled={atToday}
        onClick={() => {
          const next = addDays(report.end, 7);
          onMove(next >= report.today ? null : next);
        }}
      >
        다음 7일 →
      </button>
    </div>
  );
}

function Summary({ report }: { report: StudyReport }) {
  const diff =
    report.average !== null && report.previousAverage !== null ? report.average - report.previousAverage : null;
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-4">
      <Tile label="공부한 날">
        {report.studiedDays}
        <span className="text-base font-medium text-slate-500">/{report.days.length}일</span>
      </Tile>
      <Tile label="본 시험">
        {report.tests.length}
        <span className="text-base font-medium text-slate-500">번</span>
      </Tile>
      <Tile
        label="정답률"
        note={
          diff === null
            ? report.average === null
              ? undefined
              : "앞 7일 시험 없음"
            : diff === 0
              ? "앞 7일과 같아요"
              : `앞 7일보다 ${diff > 0 ? "▲" : "▼"}${Math.abs(diff)}점`
        }
      >
        {report.average === null ? "–" : report.average}
        {report.average !== null && <span className="text-base font-medium text-slate-500">점</span>}
      </Tile>
    </div>
  );
}

function Tile({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl bg-white p-3 ring-1 ring-slate-200 sm:p-5">
      <h2 className="text-sm font-medium text-slate-500 sm:text-base">{label}</h2>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">{children}</p>
      {note && <p className="mt-1 text-xs text-slate-600 sm:text-sm">{note}</p>}
    </section>
  );
}

/** 날마다 한 줄: 시험·외우기 횟수 */
function DayList({ report }: { report: StudyReport }) {
  return (
    <Panel>
      <h2 className="mb-2 text-lg font-semibold text-slate-800">공부한 날</h2>
      <ul className="divide-y divide-slate-100">
        {/* 최근 날부터. 복사본을 뒤집습니다 (toReversed 는 tsconfig lib ES2022 에 없음) */}
        {/* oxlint-disable-next-line unicorn/no-array-reverse */}
        {[...report.days].reverse().map((d) => {
          const studied = d.tests + d.studies > 0;
          return (
            <li key={d.date} className="flex min-h-12 items-center gap-3 py-2">
              <span
                aria-hidden="true"
                className={`size-3 shrink-0 rounded-full ${studied ? "bg-indigo-600" : "bg-slate-200"}`}
              />
              <span className={`w-28 shrink-0 text-base ${d.date === report.today ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                {d.date === report.today ? "오늘" : dateLabel(d.date)}
              </span>
              <span className="min-w-0 flex-1 text-base text-slate-600">
                {studied
                  ? [d.tests > 0 && `시험 ${d.tests}번`, d.studies > 0 && `외우기 ${d.studies}번`].filter(Boolean).join(" · ")
                  : <span className="text-slate-400">쉬었어요</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** 정답률 변화: 시험마다 막대 하나 (오래된 것 → 최근). 막대 위에 점수, 아래에 회차. */
function ScoreChart({ tests }: { tests: RecordTest[] }) {
  // 오래된 것부터. 복사본을 뒤집습니다 (toReversed 는 tsconfig lib ES2022 에 없음).
  // oxlint-disable-next-line unicorn/no-array-reverse
  const ordered = [...tests].reverse();
  return (
    <Panel>
      <h2 className="text-lg font-semibold text-slate-800">점수 변화</h2>
      <p className="mb-3 text-sm text-slate-500">시험마다 맞힌 비율 (100점 만점)</p>
      {ordered.length === 0 ? (
        <p className="text-base text-slate-600">이 기간에 본 시험이 없어요.</p>
      ) : (
        <div className="overflow-x-auto">
          <ol
            className="relative flex h-48 min-w-full items-end gap-2 border-b border-slate-300 bg-[linear-gradient(to_top,theme(colors.slate.100)_1px,transparent_1px)] bg-[length:100%_25%] pt-6"
            aria-label="시험별 점수"
          >
            {ordered.map((t) => {
              const score = t.total > 0 ? Math.round((t.correctCount / t.total) * 100) : 0;
              return (
                <li
                  key={t.id}
                  className="group relative flex h-full min-w-9 flex-1 flex-col justify-end"
                  title={`${t.testNumber}회 · ${dateLabel(kstDateOf(t.createdAt))} · ${t.correctCount}/${t.total} (${score}점)`}
                >
                  <span className="mb-1 text-center text-sm font-semibold tabular-nums text-slate-700">{score}</span>
                  <span
                    className="mx-auto w-full max-w-10 rounded-t-[4px] bg-indigo-500 group-hover:bg-indigo-700"
                    style={{ height: `${Math.max(score, 1)}%` }}
                  />
                  <span className="sr-only">
                    {t.testNumber}회 {score}점
                  </span>
                </li>
              );
            })}
          </ol>
          <ol className="mt-1 flex min-w-full gap-2" aria-hidden="true">
            {ordered.map((t) => (
              <li key={t.id} className="min-w-9 flex-1 text-center text-xs text-slate-500">
                {t.testNumber}회
                {t.medium === "paper" && <span className="block">종이</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Panel>
  );
}

const STATUS: Record<CutoffRecord["status"], { label: (r: CutoffRecord) => string; className: string }> = {
  passed: { label: (r) => (r.passedAt === 1 ? "한 번에 통과" : `${r.passedAt}번째에 통과`), className: "bg-emerald-100 text-emerald-800" },
  failed: { label: () => "통과 못 함", className: "bg-rose-100 text-rose-800" },
  open: { label: () => "진행 중", className: "bg-amber-100 text-amber-800" },
  waiting: { label: () => "아직 안 봄", className: "bg-slate-100 text-slate-600" },
};

/** 커트라인 시험 (#70): 시험마다 몇 번째에 통과했는지와 회차별 점수 */
function CutoffList({ records, onOpen }: { records: CutoffRecord[]; onOpen: (testId: number) => void }) {
  if (records.length === 0) return null;
  return (
    <Panel>
      <h2 className="text-lg font-semibold text-slate-800">커트라인 시험</h2>
      <p className="mb-2 text-sm text-slate-500">보호자가 낸 시험마다 몇 번째에 커트라인을 넘었는지 보여 줘요. 점수를 누르면 결과가 열려요.</p>
      <ul className="divide-y divide-slate-100">
        {records.map((r) => (
          <li key={r.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 text-base font-semibold text-slate-800">
                {dateLabel(r.testDate)} · {r.testNumber}회
              </span>
              <span className={`shrink-0 rounded-lg px-2 py-0.5 text-sm font-semibold ${STATUS[r.status].className}`}>
                {STATUS[r.status].label(r)}
              </span>
            </div>
            <p className="break-words text-sm text-slate-500">
              {r.dayLabels.join(" · ") || "범위 없음"} · 커트라인 {r.passScore}점
            </p>
            <ol className="mt-2 flex flex-wrap items-center gap-1">
              {r.attempts.map((a, i) => (
                <li key={a.id} className="flex items-center gap-1">
                  {i > 0 && <span aria-hidden="true" className="text-slate-400">→</span>}
                  <button
                    type="button"
                    disabled={a.score === null}
                    onClick={() => onOpen(a.id)}
                    className={`min-h-11 rounded-xl px-3 text-base font-semibold tabular-nums ${
                      a.passed === true
                        ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300"
                        : a.passed === false
                          ? "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
                          : "bg-slate-50 text-slate-500 ring-1 ring-slate-200"
                    }`}
                  >
                    {a.attempt}차 {a.score === null ? "안 봄" : `${a.score}점`}
                  </button>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function TestList({ tests, onOpen }: { tests: RecordTest[]; onOpen: (testId: number) => void }) {
  return (
    <Panel>
      <h2 className="mb-2 text-lg font-semibold text-slate-800">시험 기록</h2>
      {tests.length === 0 ? (
        <p className="text-base text-slate-600">이 기간에 본 시험이 없어요.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {tests.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onOpen(t.id)}
                className="flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left hover:bg-slate-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-slate-800">
                    {attemptLabel(t)} · {dateLabel(kstDateOf(t.createdAt))}
                    {t.medium === "paper" && (
                      <span className="ml-2 inline-block rounded-lg bg-slate-100 px-2 py-0.5 text-sm font-medium text-slate-600">
                        종이
                      </span>
                    )}
                  </span>
                  <span className="block break-words text-sm text-slate-500">
                    {t.dayLabels.join(" · ") || "범위 없음"} · {directionLabel(t.direction, t.language)}
                    {t.mode !== "full" && ` · ${MODE_LABELS[t.mode]}`}
                  </span>
                  <span className="mt-1 block break-words text-base text-slate-700">
                    {t.wrongWords.length === 0 ? (
                      <span className="text-emerald-700">모두 맞혔어요</span>
                    ) : (
                      <>
                        <span className="mr-1 text-sm font-medium text-rose-700">틀린 단어</span>
                        <span lang={t.language}>{t.wrongWords.join(", ")}</span>
                      </>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-xl font-bold tabular-nums text-slate-900">
                  {t.correctCount}
                  <span className="text-base font-medium text-slate-400"> / {t.total}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function FrequentWrong({ words }: { words: FrequentWrongWord[] }) {
  return (
    <Panel>
      <h2 className="text-lg font-semibold text-slate-800">자주 틀리는 단어</h2>
      <p className="mb-2 text-sm text-slate-500">지금까지 틀린 횟수가 많은 순서 (보관한 단어장 제외)</p>
      {words.length === 0 ? (
        <p className="text-base text-slate-600">아직 틀린 단어가 없어요.</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {words.map((w) => (
            <li key={w.text} className="flex items-start gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span lang={w.language} className="block break-words text-lg font-bold text-slate-900">
                  {w.text}
                </span>
                <span className="block break-words text-base text-slate-600">{w.meanings}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-base font-semibold text-rose-700">{w.wrongCount}번 틀림</span>
                <span className="block text-sm text-slate-500">
                  {w.lastCorrect ? "최근엔 맞혔어요" : "최근에도 틀림"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
