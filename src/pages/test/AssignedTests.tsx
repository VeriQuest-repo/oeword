import { useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { ErrorText, Panel, PrimaryButton } from "../../components/ui";
import { directionLabel } from "../../lib/language";
import { attemptLabel, MODE_LABELS, type TestSummary } from "../../lib/test";
import type { TestPlan } from "./draft";

/** 오늘의 시험: 학생에게 만들어 보낸 시험 중 시험 날짜가 오늘이고 아직 안 본 것 (#14, #68) */
export function usePendingScreenTests(studentId: number, refreshKey = 0) {
  // 학생이나 새로고침 번호가 바뀌면 다시 불러옵니다 (ReviewPanel 의 useReviewWords 와 같은 방식).
  const key = `${studentId}:${refreshKey}`;
  const [loaded, setLoaded] = useState<{ key: string; tests: TestSummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const [id] = key.split(":");
    api
      .pendingTests(Number(id), "today")
      .then(({ tests }) => {
        if (alive) setLoaded({ key, tests });
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [key]);
  return { tests: loaded?.key === key ? loaded.tests : null, error };
}

/** 예: "3회 · Day 4·5·6 · 30문제 · 영→한 · 스마트 · 커트라인 80점", 재시험이면 "5회 재시험(2차) · …" */
export function testLine(
  t: Pick<TestSummary, "testNumber" | "dayLabels" | "language" | "total" | "direction" | "mode"> &
    Partial<Pick<TestSummary, "attempt" | "passScore">>,
): string {
  return [
    attemptLabel({ testNumber: t.testNumber, attempt: t.attempt ?? 1 }),
    t.dayLabels.join(" · "),
    `${t.total}문제`,
    directionLabel(t.direction, t.language),
    MODE_LABELS[t.mode],
    t.passScore !== null && t.passScore !== undefined && `커트라인 ${t.passScore}점`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// 시험 메뉴 맨 위의 "오늘의 시험" (#14, #68): 보호자가 만들어 보낸 화면 시험. 누르면 시험지를 받아 바로 시작합니다.
export default function AssignedTests({
  studentId,
  refreshKey,
  onStart,
}: {
  studentId: number;
  refreshKey: number;
  onStart: (plan: TestPlan) => void;
}) {
  const { tests, error } = usePendingScreenTests(studentId, refreshKey);
  const [opening, setOpening] = useState<number | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  async function open(testId: number) {
    setOpening(testId);
    setOpenError(null);
    try {
      const sheet = await api.testSheet(testId);
      onStart({
        testId: sheet.id,
        testNumber: sheet.testNumber,
        mode: sheet.mode,
        direction: sheet.direction,
        firstLetterHint: sheet.firstLetterHint,
        dayIds: sheet.dayIds,
        questions: sheet.questions,
      });
    } catch (e) {
      setOpenError(errorMessage(e));
    } finally {
      setOpening(null);
    }
  }

  if (!tests) return error ? <ErrorText message={error} /> : null;
  if (tests.length === 0) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold text-slate-800">오늘의 시험</h2>
        <p className="mt-1 text-base text-slate-600">오늘 볼 시험이 없어요.</p>
      </Panel>
    );
  }
  return (
    <Panel className="ring-2 ring-indigo-200">
      <h2 className="text-lg font-semibold text-slate-800">오늘의 시험</h2>
      <p className="mt-1 text-base text-slate-600">보호자가 만들어 보낸 시험이에요.</p>
      <ErrorText message={openError} />
      <ul className="mt-3 divide-y divide-slate-100">
        {tests.map((t) => (
          <li key={t.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-base text-slate-800">{testLine(t)}</span>
            <PrimaryButton type="button" disabled={opening !== null} onClick={() => open(t.id)} className="shrink-0">
              {opening === t.id ? "여는 중…" : "시험 시작"}
            </PrimaryButton>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
