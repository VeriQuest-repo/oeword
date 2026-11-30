import { useEffect, useState } from "react";
import { api } from "../../api";
import { OutlineButton } from "../../components/ui";
import { type LessonView, rangeLabel, relativeDateLabel, type ScheduleView } from "../../lib/schedule";
import type { MemberSummary } from "../../lib/session";

// 홈의 "다음 학원" (#13): 오늘 수업이 있으면 오늘 범위, 그리고 다음 수업 날과 범위.
// 학생은 자기 일정, 보호자는 학생마다 한 줄씩 봅니다.
export default function LessonCard({
  member,
  students,
  canManage,
  onOpenSettings,
}: {
  member: MemberSummary;
  students: MemberSummary[];
  canManage: boolean;
  onOpenSettings: () => void;
}) {
  const [schedules, setSchedules] = useState<ScheduleView[] | null>(null);

  useEffect(() => {
    api
      .schedules()
      .then(({ schedules: list }) => setSchedules(list))
      .catch(() => setSchedules([]));
  }, []);

  if (schedules === null) return null;
  const shown = member.role === "student" ? students.filter((s) => s.id === member.id) : students;
  if (shown.length === 0) return null;

  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
      <h2 className="text-lg font-semibold text-slate-800">다음 학원</h2>
      <ul className="mt-2 space-y-3">
        {shown.map((st) => {
          const view = schedules.find((s) => s.studentId === st.id);
          return (
            <li key={st.id}>
              {member.role !== "student" && <p className="text-sm font-medium text-slate-500">{st.name}</p>}
              {view ? (
                <div className="space-y-1">
                  {view.todayLesson && <LessonLine lesson={view.todayLesson} today={view.today} />}
                  {view.upcoming[0] && <LessonLine lesson={view.upcoming[0]} today={view.today} />}
                </div>
              ) : (
                <p className="text-base text-slate-600">아직 학원 일정이 없어요.</p>
              )}
            </li>
          );
        })}
      </ul>
      {canManage && schedules.length < shown.length && (
        <OutlineButton onClick={onOpenSettings} className="mt-4">
          설정에서 학원 일정 정하기
        </OutlineButton>
      )}
    </section>
  );
}

function LessonLine({ lesson, today }: { lesson: LessonView; today: string }) {
  return (
    <p className="flex flex-wrap justify-between gap-x-4 text-base">
      <span className="text-slate-600">{relativeDateLabel(lesson.date, today)}</span>
      <span className="font-semibold text-slate-900">{rangeLabel(lesson.dayNumbers)}</span>
    </p>
  );
}
