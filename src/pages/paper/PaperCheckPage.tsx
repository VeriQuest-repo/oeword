import { type FormEvent, useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { BackButton, ChoiceButton, ErrorText, inputClass, Panel, PrimaryButton } from "../../components/ui";
import { directionLabel } from "../../lib/language";
import type { MemberSummary } from "../../lib/session";
import { type TestDetail, type TestSummary } from "../../lib/test";
import { PosTag } from "../study/StageCards";
import { testLine } from "../test/AssignedTests";
import { testDateLabel } from "../test/TestResult";

// 종이 시험 체크 (#16): 채점한 종이 시험지의 시험 번호로 시험을 열고, 틀린 문제만 눌러 저장합니다.
// 폰 화면 기준. 저장하면 화면 시험과 같은 기록(지난 시험·다시 볼 단어·스마트 출제)에 남습니다.
export default function PaperCheckPage({
  member,
  members,
  openTestId,
  onOpened,
}: {
  member: MemberSummary;
  members: MemberSummary[];
  /** 다른 화면(지난 시험 결과의 "결과 고치기" 등)에서 바로 열 시험 */
  openTestId: number | null;
  onOpened: () => void;
}) {
  // 혼자 관리하는 학생은 자기 시험만, 보호자는 고른 아이의 시험을 체크합니다.
  const students = member.role === "student" ? [member] : members.filter((m) => m.role === "student");
  const [studentId, setStudentId] = useState<number | null>(students[0]?.id ?? null);
  const [checking, setChecking] = useState<TestDetail | null>(null);
  const [saved, setSaved] = useState<TestDetail | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function open(testId: number) {
    setError(null);
    try {
      const detail = await api.test(testId);
      // 아직 안 본 시험은 화면으로 보낸 것도 종이로 봤으면 결과를 넣을 수 있어요 (#68).
      if (detail.medium !== "paper" && detail.finishedAt !== null) {
        setError(`${detail.testNumber}회는 학생이 화면에서 푼 시험이라 결과를 고칠 수 없어요.`);
        return;
      }
      if (detail.studentId !== null) setStudentId(detail.studentId);
      setSaved(null);
      setChecking(detail);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    if (openTestId === null) return;
    onOpened();
    // 다른 화면에서 넘어온 시험을 엽니다 (한 번만).
    void open(openTestId);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [openTestId]);

  if (checking) {
    return (
      <PaperCheck
        detail={checking}
        studentName={students.find((s) => s.id === checking.studentId)?.name ?? "학생"}
        onBack={() => setChecking(null)}
        onSaved={(detail) => {
          setChecking(null);
          setSaved(detail);
          setRefreshKey((n) => n + 1);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const student = students.find((s) => s.id === studentId) ?? null;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">종이 시험 체크</h1>
        <p className="mt-2 text-base text-slate-600">
          채점한 시험지 위쪽의 시험 번호(제 N회)로 시험을 열고, 틀린 문제만 눌러 저장해요.
        </p>
      </div>
      {saved && (
        <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-base text-emerald-800">
          {saved.testNumber}회를 저장했어요. {saved.total}문제 중 {saved.correctCount}개 맞음
          {saved.total - saved.correctCount > 0 && ` · 틀린 단어 ${saved.total - saved.correctCount}개는 다시 볼 단어에 들어가요.`}
          {saved.passed === true && ` · 커트라인 ${saved.passScore}점 통과!`}
          {saved.passed === false &&
            saved.retake?.pending &&
            ` · 커트라인 ${saved.passScore}점에 못 미쳐 재시험(${saved.retake.attempt}차)을 학생 화면으로 보냈어요.`}
        </p>
      )}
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
      {student === null ? (
        <Panel>
          <p className="text-base text-slate-600">학생이 없어요.</p>
        </Panel>
      ) : (
        <>
          <FindByNumber key={student.id} studentId={student.id} onFound={open} />
          <PaperTests key={`${student.id}:${refreshKey}`} student={student} onOpen={open} />
        </>
      )}
    </div>
  );
}

/** 시험 번호로 찾기 */
function FindByNumber({ studentId, onFound }: { studentId: number; onFound: (testId: number) => void }) {
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(number.trim());
    if (!Number.isSafeInteger(n) || n < 1) {
      setError("시험 번호를 숫자로 적어 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { tests } = await api.testByNumber(studentId, n);
      if (tests.length === 0) setError(`${n}회 시험을 찾지 못했어요.`);
      else onFound(tests[0]!.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <form onSubmit={submit}>
        <label htmlFor="paper-test-number" className="mb-2 block text-lg font-semibold text-slate-800">
          시험 번호로 찾기
        </label>
        <div className="flex gap-2">
          <input
            id="paper-test-number"
            inputMode="numeric"
            autoComplete="off"
            placeholder="예: 12"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            className={`${inputClass} flex-1`}
          />
          <PrimaryButton type="submit" disabled={busy} className="shrink-0">
            열기
          </PrimaryButton>
        </div>
        <div className="mt-3">
          <ErrorText message={error} />
        </div>
      </form>
    </Panel>
  );
}

/** 체크할 종이 시험(채점 전)과 최근 체크한 종이 시험 */
function PaperTests({ student, onOpen }: { student: MemberSummary; onOpen: (testId: number) => void }) {
  const [pending, setPending] = useState<TestSummary[] | null>(null);
  const [checked, setChecked] = useState<TestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.pendingTests(student.id, "paper"), api.tests(student.id)])
      .then(([p, done]) => {
        if (!alive) return;
        setPending(p.tests);
        setChecked(done.tests.filter((t) => t.medium === "paper").slice(0, 5));
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [student.id]);

  if (error) return <ErrorText message={error} />;
  if (pending === null || checked === null) return <p className="text-base text-slate-400">불러오는 중…</p>;
  return (
    <>
      <Panel>
        <h2 className="text-lg font-semibold text-slate-800">{student.name}의 체크할 종이 시험</h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-base text-slate-600">체크할 종이 시험이 없어요. 시험지는 "시험 만들기"에서 출력해요.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {pending.map((t) => (
              <TestRow key={t.id} test={t} action="체크하기" onOpen={() => onOpen(t.id)} />
            ))}
          </ul>
        )}
      </Panel>
      {checked.length > 0 && (
        <Panel>
          <h2 className="text-lg font-semibold text-slate-800">최근 체크한 종이 시험</h2>
          <p className="mt-1 text-sm text-slate-500">잘못 눌렀으면 "고치기"로 다시 저장해요.</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {checked.map((t) => (
              <TestRow key={t.id} test={t} action="고치기" score onOpen={() => onOpen(t.id)} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function TestRow({
  test,
  action,
  score,
  onOpen,
}: {
  test: TestSummary;
  action: string;
  score?: boolean;
  onOpen: () => void;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base text-slate-800">{testLine(test)}</span>
        <span className="block text-sm text-slate-500">
          {testDateLabel(test.createdAt)}
          {score && ` · ${test.correctCount} / ${test.total}`}
        </span>
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="min-h-12 shrink-0 rounded-2xl px-4 text-base font-semibold text-indigo-700 hover:bg-indigo-50"
      >
        {action}
      </button>
    </li>
  );
}

/** 체크 화면: 문제를 누르면 틀림 ↔ 맞음. 아래 막대에 점수와 저장 버튼이 늘 보입니다. */
function PaperCheck({
  detail,
  studentName,
  onBack,
  onSaved,
}: {
  detail: TestDetail;
  studentName: string;
  onBack: () => void;
  onSaved: (detail: TestDetail) => void;
}) {
  const already = detail.finishedAt !== null;
  // 이미 체크한 시험은 저장된 틀린 문제를 미리 눌러 둡니다.
  const [wrong, setWrong] = useState<Set<number>>(
    () => new Set(already ? detail.items.filter((it) => !it.correct).map((it) => it.position) : []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = detail.items.length;

  function toggle(position: number) {
    setWrong((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.savePaperResult(detail.id!, [...wrong]));
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 pb-36">
      <div>
        <BackButton onClick={onBack}>종이 시험 목록</BackButton>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          {detail.testNumber}회 종이 시험 <span className="text-slate-500">· {studentName}</span>
        </h1>
        <p className="mt-1 text-base text-slate-500">
          {testDateLabel(detail.createdAt)} · {detail.dayLabels.join(" · ")} · {directionLabel(detail.direction, detail.language)}
        </p>
        <p className="mt-3 rounded-2xl bg-indigo-50 px-4 py-3 text-base text-indigo-900">
          {already
            ? "이미 체크한 시험이에요. 고친 뒤 저장하면 기록도 함께 고쳐져요."
            : "틀린 문제만 눌러 주세요. 누르지 않은 문제는 맞음으로 저장돼요."}
        </p>
      </div>

      <ol className="space-y-2">
        {detail.items.map((item, i) => {
          const isWrong = wrong.has(item.position);
          const meanings = item.senses.map((s) => (
            <span key={s.pos} className="mr-3 inline-flex items-baseline gap-1.5">
              <PosTag pos={s.pos} className="text-sm" />
              <span>{s.meanings.join(", ")}</span>
            </span>
          ));
          return (
            <li key={item.position}>
              <button
                type="button"
                aria-pressed={isWrong}
                onClick={() => toggle(item.position)}
                className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 ${
                  isWrong ? "bg-rose-50 ring-2 ring-rose-400" : "bg-white ring-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="w-8 shrink-0 text-right text-base font-semibold tabular-nums text-slate-400">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  {item.direction === "en_ko" ? (
                    <>
                      <span lang={detail.language} className="block break-words text-xl font-bold text-slate-900">
                        {item.text}
                      </span>
                      <span className="block break-words text-base text-slate-600">{meanings}</span>
                    </>
                  ) : (
                    <>
                      <span className="block break-words text-lg font-semibold text-slate-900">{meanings}</span>
                      <span lang={detail.language} className="block break-words text-base text-slate-600">
                        <span className="mr-1.5 text-sm text-slate-500">정답</span>
                        {item.text}
                      </span>
                    </>
                  )}
                </span>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-base font-bold ${
                    isWrong ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {isWrong ? "틀림" : "맞음"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-lg text-slate-800" aria-live="polite">
            틀림 <span className="font-bold text-rose-700">{wrong.size}개</span>
            <span className="text-slate-400"> · </span>
            <span className="font-bold text-emerald-700">
              {total - wrong.size} / {total}
            </span>
          </p>
          <ErrorText message={error} />
          <PrimaryButton type="button" onClick={save} disabled={saving} className="w-full sm:w-auto">
            {saving ? "저장하는 중…" : already ? "고친 결과 저장하기" : "결과 저장하기"}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
