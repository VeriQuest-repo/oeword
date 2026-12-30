// 공부 기록 API (#17)
//   GET /api/students/:studentId/records?end=YYYY-MM-DD
//     end(없으면 오늘, KST)까지 7일의 공부한 날·시험 기록(틀린 단어)·정답률과 바로 앞 7일 정답률,
//     자주 틀리는 단어를 한 번에 돌려줍니다. 화면 시험과 종이 시험(#16)을 함께 셉니다.
//     커트라인 시험(#70)은 시험 날짜가 그 주인 것을 처음 시험 + 재시험 회차별 점수로 묶어 줍니다.
//   학생은 자기 기록만, 보호자(또는 관리 권한)는 가족의 아이 기록을 봅니다.
import {
  averageOf,
  buildDays,
  cutoffRecord,
  frequentWrong,
  kstStartIso,
  meaningsLine,
  recordRange,
  type RecordTest,
  type StudyReport,
} from "../../src/lib/records";
import { languageOfDays } from "../../src/lib/language";
import { addDays } from "../../src/lib/schedule";
import { dayLabels } from "../../src/lib/test";
import { listCompletionTimes } from "../db/study";
import {
  listCutoffRoots,
  listRetakes,
  listTestDays,
  listTestsBetween,
  listWrongWords,
  listWrongWordStats,
} from "../db/test";
import { dispatch, json, requireActor, type Route } from "./http";
import { checkStudent } from "./tests";

export const RECORD_ROUTES: Route[] = [
  {
    pattern: "/api/students/:studentId/records",
    methods: {
      async GET(request, db, now, { studentId }) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const denied = await checkStudent(db, actor, studentId!);
        if (denied) return denied;

        const { start, end, today } = recordRange(new URL(request.url).searchParams.get("end"), now);
        const from = kstStartIso(start);
        const to = kstStartIso(addDays(end, 1));
        const previousFrom = kstStartIso(addDays(start, -7));

        const [rows, previous, studyTimes, statRows, roots] = await Promise.all([
          listTestsBetween(db, actor.familyId, studentId!, from, to),
          listTestsBetween(db, actor.familyId, studentId!, previousFrom, from),
          listCompletionTimes(db, studentId!, from, to),
          listWrongWordStats(db, actor.familyId, studentId!),
          listCutoffRoots(db, actor.familyId, studentId!, start, end),
        ]);
        const ids = rows.slice(0, 99).map((r) => r.id);
        const rootIds = roots.map((r) => r.id);
        const [days, wrong, retakes, rootDays] = await Promise.all([
          listTestDays(db, ids),
          listWrongWords(db, ids),
          listRetakes(db, rootIds),
          listTestDays(db, rootIds),
        ]);
        const labelsOf = (list: typeof days, testId: number) =>
          dayLabels(
            list
              .filter((d) => d.test_id === testId)
              .map((d) => ({ dayNumber: d.day_number, bookId: d.book_id, bookTitle: d.book_title })),
          );
        const cutoffTests = roots.map((root) =>
          cutoffRecord(
            {
              id: root.id,
              testNumber: root.test_number,
              testDate: root.test_date!,
              dayLabels: labelsOf(rootDays, root.id),
              passScore: root.pass_score!,
            },
            [root, ...retakes.filter((r) => r.retake_of === root.id)].map((t) => ({
              id: t.id,
              testNumber: t.test_number,
              attempt: t.attempt,
              finished: t.finished_at !== null,
              correctCount: t.correct_count,
              total: t.total,
            })),
            today,
          ),
        );

        const tests: RecordTest[] = rows.slice(0, 99).map((r) => ({
          id: r.id,
          testNumber: r.test_number,
          mode: r.mode,
          direction: r.direction,
          medium: r.medium,
          createdAt: r.created_at,
          dayLabels: dayLabels(
            days
              .filter((d) => d.test_id === r.id)
              .map((d) => ({ dayNumber: d.day_number, bookId: d.book_id, bookTitle: d.book_title })),
          ),
          language: languageOfDays(days.filter((d) => d.test_id === r.id)),
          correctCount: r.correct_count,
          total: r.total,
          wrongWords: wrong.filter((w) => w.test_id === r.id).map((w) => w.text),
          attempt: r.attempt,
          passScore: r.pass_score,
        }));
        const dayRows = buildDays(
          start,
          end,
          rows.map((r) => r.created_at),
          studyTimes,
        );
        const counts = (list: typeof rows) => list.map((r) => ({ correctCount: r.correct_count, total: r.total }));
        const body: StudyReport = {
          studentId: studentId!,
          start,
          end,
          today,
          days: dayRows,
          studiedDays: dayRows.filter((d) => d.tests + d.studies > 0).length,
          tests,
          cutoffTests,
          average: averageOf(counts(rows)),
          previousAverage: averageOf(counts(previous)),
          frequentWrong: frequentWrong(
            statRows.map((r) => ({
              text: r.text,
              language: r.language,
              meanings: meaningsLine(
                (r.meanings ?? "")
                  .split("\x1e")
                  .filter(Boolean)
                  .map((m) => {
                    const [pos = "", text = ""] = m.split("\x1f");
                    return [pos, text] as const;
                  }),
              ),
              wrongCount: r.wrong_count,
              correctCount: r.correct_count,
              lastCorrect: r.last_correct === 1,
              lastSeenAt: r.last_seen_at,
            })),
          ),
        };
        return json(body);
      },
    },
  },
];

export function handleRecordApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(RECORD_ROUTES, request, db, now);
}
