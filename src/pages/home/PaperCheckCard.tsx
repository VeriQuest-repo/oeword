import { useEffect, useState } from "react";
import { api } from "../../api";
import { PrimaryButton } from "../../components/ui";
import type { MemberSummary } from "../../lib/session";
import type { TestSummary } from "../../lib/test";
import { testLine } from "../test/AssignedTests";

// 관리하는 사람 홈의 "체크할 종이 시험" (#16): 출력했지만 아직 결과를 넣지 않은 종이 시험. 누르면 종이 시험 체크로 갑니다.
export default function PaperCheckCard({ students, onOpen }: { students: MemberSummary[]; onOpen: () => void }) {
  const [tests, setTests] = useState<{ student: MemberSummary; test: TestSummary }[] | null>(null);
  const ids = students.map((s) => s.id).join(",");

  useEffect(() => {
    let alive = true;
    Promise.all(students.map((s) => api.pendingTests(s.id, "paper").then((r) => r.tests.map((test) => ({ student: s, test })))))
      .then((lists) => {
        if (alive) setTests(lists.flat());
      })
      .catch(() => {
        // 홈 카드는 못 불러오면 보이지 않게 둡니다 (종이 시험 체크 메뉴에서 다시 볼 수 있음).
      });
    return () => {
      alive = false;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  if (!tests || tests.length === 0) return null;
  const many = students.length > 1;
  return (
    <section className="rounded-2xl bg-white p-5 ring-2 ring-amber-200">
      <h2 className="text-lg font-semibold text-slate-800">
        체크할 종이 시험 <span className="text-amber-700">{tests.length}개</span>
      </h2>
      <ul className="mt-1 space-y-1 text-base text-slate-600">
        {tests.slice(0, 5).map(({ student, test }) => (
          <li key={test.id} className="break-words">
            {many && `${student.name} · `}
            {testLine(test)}
          </li>
        ))}
      </ul>
      <PrimaryButton type="button" onClick={onOpen} className="mt-4 w-full sm:w-auto">
        종이 시험 체크하기
      </PrimaryButton>
    </section>
  );
}
