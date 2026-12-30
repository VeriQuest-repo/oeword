import { useRef, useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ErrorText, OutlineButton, Panel, PrimaryButton } from "../../components/ui";
import { useUnlockSpeech } from "../../components/useSpeech";
import type { MemberSummary } from "../../lib/session";
import { shuffle } from "../../lib/study";
import { isBlank, isoSeconds, type TestDetail, type TestQuestion } from "../../lib/test";
import { wordKey } from "../../lib/words";
import { clearDraft, loadDraft, saveDraft, type TestDraft, type TestPlan } from "./draft";
import AssignedTests from "./AssignedTests";
import ReviewPanels from "./ReviewPanel";
import TestHistory from "./TestHistory";
import TestPicker from "./TestPicker";
import TestResult from "./TestResult";
import TestSession from "./TestSession";

type Step =
  | { kind: "home" }
  | { kind: "test"; draft: TestDraft }
  | { kind: "result"; detail: TestDetail; fromHistory: boolean };

/** 결과에서 틀린 문제만 골라 다시 볼 시험을 만듭니다 (#11). 방향·힌트·범위는 그대로, 순서는 다시 섞습니다. */
export function retryPlan(detail: TestDetail): TestPlan {
  const questions: TestQuestion[] = detail.items
    .filter((it) => !it.correct)
    .map((it) => ({
      key: wordKey(it.text),
      wordId: it.wordId,
      text: it.text,
      language: detail.language,
      senses: it.senses,
      days: it.days,
      direction: it.direction,
    }));
  return {
    mode: "review",
    direction: detail.direction,
    firstLetterHint: detail.firstLetterHint,
    dayIds: detail.dayIds,
    questions: shuffle(questions),
  };
}

// 시험 메뉴 두 개 (#71)
// - 시험(assigned): 보던 시험 · 오늘의 시험(보호자가 낸 시험·재시험) · 이전 시험
// - 셀프 테스트(self): 보던 시험 · 다시 볼 단어 · 새 시험 고르기 · 지난 셀프 테스트
// → 시험 → 한꺼번에 채점 → 결과. 셀프 테스트 결과도 기록·다시 볼 단어·스마트 출제에 똑같이 반영됩니다.
export default function TestPage({
  section,
  member,
  members,
  onEditPaper,
}: {
  section: "assigned" | "self";
  member: MemberSummary;
  members: MemberSummary[];
  /** 종이 시험 결과 고치기 (#16, 관리 권한이 있을 때만) */
  onEditPaper?: (testId: number) => void;
}) {
  const students = members.filter((m) => m.role === "student");
  const [step, setStep] = useState<Step>({ kind: "home" });
  useUnlockSpeech();
  // 같은 기기에서 보던 시험 (앱을 닫았다 열어도 이어서 봄)
  const [saved, setSaved] = useState<TestDraft | null>(() => loadDraft(member.id));
  const [submitting, setSubmitting] = useState(false);
  // 채점하기·Enter 를 빠르게 여러 번 눌러도 한 번만 보냅니다 (#89). state 는 다시 그려진 뒤에야 바뀌어 ref 로 바로 막습니다.
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // 학생은 자기 기록, 보호자는 고른 아이의 기록을 봅니다.
  const [historyOf, setHistoryOf] = useState<number | null>(
    member.role === "student" ? member.id : (students[0]?.id ?? null),
  );
  const [refreshKey, setRefreshKey] = useState(0);

  function begin(plan: TestPlan) {
    const draft: TestDraft = { plan, answers: {}, index: 0, startedAt: isoSeconds(new Date()) };
    saveDraft(member.id, draft);
    setSaved(null);
    setError(null);
    setStep({ kind: "test", draft });
    window.scrollTo({ top: 0 });
  }

  function update(draft: TestDraft) {
    saveDraft(member.id, draft);
    setStep({ kind: "test", draft });
  }

  function quit() {
    clearDraft(member.id);
    setSaved(null);
    setStep({ kind: "home" });
  }

  async function submit(draft: TestDraft) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const detail = await api.submitTest({
        ...(draft.plan.testId === undefined ? {} : { testId: draft.plan.testId }),
        mode: draft.plan.mode,
        direction: draft.plan.direction,
        firstLetterHint: draft.plan.firstLetterHint,
        dayIds: draft.plan.dayIds,
        startedAt: draft.startedAt,
        items: draft.plan.questions.map((q) => ({
          wordId: q.wordId,
          direction: q.direction,
          answer: draft.answers[q.wordId] ?? (q.direction === "en_ko" ? {} : ""),
        })),
      });
      clearDraft(member.id);
      setRefreshKey((n) => n + 1);
      setStep({ kind: "result", detail, fromHistory: false });
      window.scrollTo({ top: 0 });
    } catch (e) {
      // 채점하지 못하면 답은 그대로 남아 있어 다시 누를 수 있습니다.
      setError(errorMessage(e));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  /** 만들어 보낸 시험(재시험 포함)을 열어 바로 시작합니다. */
  async function startAssigned(testId: number) {
    setError(null);
    try {
      const sheet = await api.testSheet(testId);
      begin({
        testId: sheet.id,
        testNumber: sheet.testNumber,
        mode: sheet.mode,
        direction: sheet.direction,
        firstLetterHint: sheet.firstLetterHint,
        dayIds: sheet.dayIds,
        questions: sheet.questions,
      });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function openTest(testId: number) {
    setError(null);
    try {
      const detail = await api.test(testId);
      setStep({ kind: "result", detail, fromHistory: true });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (step.kind === "test") {
    return (
      <TestSession
        draft={step.draft}
        submitting={submitting}
        error={error}
        onChange={update}
        onSubmit={() => submit(step.draft)}
        onQuit={quit}
      />
    );
  }
  if (step.kind === "result") {
    const { detail } = step;
    // 보호자가 아이 기록을 볼 때는 다시 시험 버튼을 두지 않습니다 (아이 기록에 섞이지 않게).
    const own = detail.studentId === null || detail.studentId === member.id;
    return (
      <TestResult
        detail={detail}
        onRetryWrong={own && !detail.retake?.pending ? () => begin(retryPlan(detail)) : undefined}
        onRetake={own && member.role === "student" && detail.retake ? () => startAssigned(detail.retake!.id) : undefined}
        onEditPaper={detail.medium === "paper" && detail.id !== null && onEditPaper ? () => onEditPaper(detail.id!) : undefined}
        onBack={() => setStep({ kind: "home" })}
        backLabel={section === "assigned" ? "시험" : "셀프 테스트"}
      />
    );
  }

  const kidName = students.find((st) => st.id === historyOf)?.name ?? "학생";
  // 보던 시험은 그 시험의 메뉴에서만 보여 줍니다 (보호자가 낸 시험은 testId 가 있음).
  const resumable = saved && (saved.plan.testId !== undefined) === (section === "assigned") ? saved : null;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{section === "assigned" ? "시험" : "셀프 테스트"}</h1>
        {section === "self" && (
          <p className="mt-2 text-base text-slate-600">
            혼자 범위를 골라 시험 보며 대비해요. 결과는 다시 볼 단어와 스마트 출제에 반영돼요.
          </p>
        )}
      </div>
      <ErrorText message={error} />
      {resumable && (
        <Panel className="ring-2 ring-indigo-200">
          <h2 className="text-lg font-semibold text-slate-800">보던 시험이 있어요</h2>
          <p className="mt-1 text-base text-slate-600">
            {resumable.plan.questions.length}문제 중{" "}
            {resumable.plan.questions.filter((q) => !isBlank(resumable.answers[q.wordId])).length}문제에 답했어요.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <PrimaryButton type="button" onClick={() => setStep({ kind: "test", draft: resumable })}>
              이어서 보기
            </PrimaryButton>
            <OutlineButton onClick={quit} className="min-h-14">
              버리기
            </OutlineButton>
          </div>
        </Panel>
      )}
      {section === "assigned" && member.role === "student" && (
        <AssignedTests studentId={member.id} refreshKey={refreshKey} onStart={begin} />
      )}
      {section === "assigned" && member.role === "student" && (
        <p className="text-base text-slate-500">혼자 연습하려면 "셀프 테스트" 메뉴에서 범위를 골라 시험을 봐요.</p>
      )}
      {section === "self" && member.role === "student" && (
        <ReviewPanels studentId={member.id} canTake title="다시 볼 단어" refreshKey={refreshKey} onStart={begin} />
      )}
      {section === "self" && <TestPicker member={member} onStart={begin} />}
      {member.role !== "student" && students.length > 1 && (
        <Panel>
          <h2 className="mb-3 text-lg font-semibold text-slate-800">누구의 시험을 볼까요?</h2>
          <div className="flex flex-wrap gap-2">
            {students.map((st) => (
              <ChoiceButton key={st.id} selected={st.id === historyOf} onClick={() => setHistoryOf(st.id)}>
                {st.name}
              </ChoiceButton>
            ))}
          </div>
        </Panel>
      )}
      {historyOf !== null && (
        <TestHistory
          studentId={historyOf}
          kind={section}
          title={
            (member.role === "student" ? "" : `${kidName}의 `) + (section === "assigned" ? "이전 시험" : "지난 셀프 테스트")
          }
          refreshKey={refreshKey}
          onOpen={openTest}
        />
      )}
      {section === "self" && member.role !== "student" && historyOf !== null && (
        <ReviewPanels
          studentId={historyOf}
          canTake={false}
          title={`${kidName}의 다시 볼 단어`}
          refreshKey={refreshKey}
          onStart={begin}
        />
      )}
    </div>
  );
}
