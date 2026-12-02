import { PrimaryButton } from "../../components/ui";
import { testLine, usePendingScreenTests } from "../test/AssignedTests";

// 학생 홈의 "오늘 시험" (#14): 보호자가 화면 시험으로 보낸 시험. 누르면 시험 메뉴로 갑니다.
export default function TodayTestCard({ studentId, onOpen }: { studentId: number; onOpen: () => void }) {
  const { tests } = usePendingScreenTests(studentId);
  if (!tests || tests.length === 0) return null;
  return (
    <section className="rounded-2xl bg-white p-5 ring-2 ring-indigo-200">
      <h2 className="text-lg font-semibold text-slate-800">
        오늘의 시험 <span className="text-indigo-700">{tests.length}개</span>
      </h2>
      <ul className="mt-1 space-y-1 text-base text-slate-600">
        {tests.map((t) => (
          <li key={t.id}>{testLine(t)}</li>
        ))}
      </ul>
      <PrimaryButton type="button" onClick={onOpen} className="mt-4 w-full sm:w-auto">
        시험 보러 가기
      </PrimaryButton>
    </section>
  );
}
