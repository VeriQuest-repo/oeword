import { type ReactNode, useEffect, useState } from "react";
import { api, errorMessage } from "../../api";
import { BackButton, ChoiceButton, ErrorText, Panel, PrimaryButton } from "../../components/ui";
import { directionLabel } from "../../lib/language";
import { posShort, sensesLine, sheetDate, sheetDensity } from "../../lib/print";
import type { MemberSummary } from "../../lib/session";
import { dateLabel } from "../../lib/schedule";
import { firstLetter, type TestQuestion, type TestSheet } from "../../lib/test";

type Part = "sheet" | "answers" | "both";

const PARTS: { value: Part; label: string }[] = [
  { value: "sheet", label: "시험지" },
  { value: "answers", label: "정답지" },
  { value: "both", label: "시험지 + 정답지" },
];

// 시험지 출력 (#15): A4 한 장(2단)에 시험 번호·이름·날짜·범위·점수 칸과 문제를 넣고, 정답지는 다음 장에 둡니다.
// 브라우저 인쇄(아이패드는 AirPrint)를 씁니다. 화면에서는 종이 모양으로 미리 보여 줍니다.
export default function PrintSheet({
  testId,
  members,
  onBack,
}: {
  testId: number;
  members: MemberSummary[];
  onBack: () => void;
}) {
  const [sheet, setSheet] = useState<TestSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [part, setPart] = useState<Part>("sheet");

  useEffect(() => {
    api
      .testSheet(testId)
      .then(setSheet)
      .catch((e) => setError(errorMessage(e)));
  }, [testId]);

  const name = sheet ? (members.find((m) => m.id === sheet.studentId)?.name ?? "") : "";

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="space-y-4 print:hidden">
        <BackButton onClick={onBack}>시험 만들기</BackButton>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">시험지 출력</h1>
        <ErrorText message={error} />
        {sheet && (
          <Panel>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {PARTS.map((p) => (
                  <ChoiceButton key={p.value} selected={part === p.value} onClick={() => setPart(p.value)}>
                    {p.label}
                  </ChoiceButton>
                ))}
              </div>
              <PrimaryButton
                type="button"
                onClick={() => {
                  // 출력한 시험은 '종이 시험 체크'의 체크할 시험에 나옵니다 (#68). 남기지 못해도 인쇄는 그대로 합니다.
                  if (sheet.finishedAt === null) void api.markPrinted(testId).catch(() => {});
                  window.print();
                }}
                className="shrink-0"
              >
                인쇄하기
              </PrimaryButton>
            </div>
            <p className="mt-3 text-base text-slate-500">
              A4 세로로 인쇄돼요. 아이패드에서는 "인쇄하기"를 누르면 AirPrint 프린터를 고를 수 있어요.
            </p>
          </Panel>
        )}
      </div>

      {sheet && (
        <div className="space-y-6 print:space-y-0">
          {part !== "answers" && <QuestionPage sheet={sheet} name={name} />}
          {part !== "sheet" && <AnswerPage sheet={sheet} name={name} />}
        </div>
      )}
    </div>
  );
}

/** 종이 한 장. 화면에서는 A4 비율의 흰 종이, 인쇄할 때는 여백(@page) 안을 꽉 채웁니다. */
function Paper({ children }: { children: ReactNode }) {
  return (
    <section className="print-page mx-auto w-full max-w-[210mm] bg-white p-[8mm] text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-[12mm] print:max-w-none print:p-0 print:shadow-none print:ring-0">
      {children}
    </section>
  );
}

function SheetHeader({ sheet, name, answers }: { sheet: TestSheet; name: string; answers?: boolean }) {
  return (
    <header className="mb-[3mm] border-b-2 border-slate-900 pb-[3mm]">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h2 className="text-[16pt] font-bold">
          외워드 단어 시험{answers && <span className="ml-2 text-[12pt] font-semibold">정답지</span>}
        </h2>
        <p className="text-[14pt] font-bold">
          제 {sheet.testNumber}회{sheet.attempt > 1 && ` (재시험 ${sheet.attempt}차)`}
        </p>
      </div>
      <div className="mt-[2mm] flex flex-wrap items-end justify-between gap-x-6 gap-y-1 text-[10.5pt]">
        <p>
          {sheet.testDate ? dateLabel(sheet.testDate) : sheetDate(sheet.createdAt)} · {sheet.dayLabels.join(" · ")} · {directionLabel(sheet.direction, sheet.language)} ·{" "}
          {sheet.questions.length}문제
        </p>
        {!answers && (
          <p className="flex items-end gap-6">
            <span>
              이름 <span className="inline-block min-w-[22mm] border-b border-slate-900 text-center">{name}</span>
            </span>
            <span>
              점수 <span className="inline-block w-[14mm] border-b border-slate-900" /> / {sheet.questions.length}
            </span>
          </p>
        )}
      </div>
    </header>
  );
}

const ROW: Record<ReturnType<typeof sheetDensity>, string> = {
  roomy: "py-[1.7mm] text-[11pt]",
  normal: "py-[1mm] text-[10pt]",
  dense: "py-[0.8mm] text-[9.5pt]",
};

function QuestionPage({ sheet, name }: { sheet: TestSheet; name: string }) {
  const row = ROW[sheetDensity(sheet.questions.length)];
  return (
    <Paper>
      <SheetHeader sheet={sheet} name={name} />
      <ol className="gap-x-[8mm] sm:columns-2 print:columns-2">
        {sheet.questions.map((q, i) => (
          <li key={q.wordId} className={`flex break-inside-avoid gap-[2mm] border-b border-slate-300 ${row}`}>
            <span className="w-[7mm] shrink-0 text-right tabular-nums">{i + 1}.</span>
            <div className="min-w-0 flex-1">
              <QuestionBody q={q} hint={sheet.firstLetterHint} />
            </div>
          </li>
        ))}
      </ol>
    </Paper>
  );
}

/** 단어→뜻: 단어 + 품사마다 빈칸. 뜻→단어: 뜻 + 빈칸 (첫 글자 힌트를 켰으면 빈칸 앞에). */
function QuestionBody({ q, hint }: { q: TestQuestion; hint: boolean }) {
  if (q.direction === "en_ko") {
    return (
      <div className="flex gap-[3mm]">
        <span lang={q.language} className="min-w-0 flex-1 break-words font-semibold">{q.text}</span>
        <span className="flex w-[42%] shrink-0 flex-col gap-[1.5mm]">
          {q.senses.map((s) => (
            <span key={s.pos} className="flex items-end gap-[1.5mm]">
              <span className="shrink-0 text-[9pt] text-slate-600">{posShort(s.pos)}</span>
              <span className="h-[4.5mm] flex-1 border-b border-dotted border-slate-500" />
            </span>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-end gap-[3mm]">
      <span className="min-w-0 flex-1 break-words">{sensesLine(q.senses)}</span>
      <span className="flex w-[42%] shrink-0 items-end gap-[1.5mm]">
        {hint && <span lang={q.language} className="shrink-0 font-semibold">{firstLetter(q.text)}</span>}
        <span className="h-[4.5mm] flex-1 border-b border-dotted border-slate-500" />
      </span>
    </div>
  );
}

function AnswerPage({ sheet, name }: { sheet: TestSheet; name: string }) {
  return (
    <Paper>
      <SheetHeader sheet={sheet} name={name} answers />
      <ol className="gap-x-[8mm] text-[10pt] sm:columns-2 print:columns-2">
        {sheet.questions.map((q, i) => (
          <li key={q.wordId} className="flex break-inside-avoid gap-[2mm] border-b border-slate-200 py-[1.2mm]">
            <span className="w-[7mm] shrink-0 text-right tabular-nums">{i + 1}.</span>
            <span className="min-w-0 flex-1 break-words">
              <span lang={q.language} className="font-semibold">{q.text}</span>
              <span className="ml-[2mm] text-slate-700">{sensesLine(q.senses)}</span>
            </span>
          </li>
        ))}
      </ol>
    </Paper>
  );
}
