// 화면 시험 API (#10, #11)
//   POST /api/tests              다 푼 시험을 보내 한꺼번에 채점합니다. 학생이면 시험·문항·단어별 기록을 저장합니다.
//                                보호자가 본 시험은 채점만 하고 저장하지 않습니다 (외우기와 같은 방식).
//   GET  /api/tests?studentId=   지난 시험 목록 (최근 것부터)
//   GET  /api/tests/:testId      시험 한 개의 결과 (내 답과 단어장 뜻)
//   GET  /api/review-words?studentId=&language=  다시 볼 단어 (#12): 틀린 단어 + 오래 안 본 단어. 언어마다 따로 (비우면 영어, #109)
//   시험 만들기 (#14)
//   POST   /api/students/:studentId/tests  범위·스마트 출제(30·40·50)/전체·형식·화면/종이로 시험을 만듭니다 (관리 권한)
//   GET    /api/tests?studentId=&pending=1  아직 안 본 시험 (pending=today: 오늘의 시험, pending=paper: 출력한 시험)
//   GET    /api/tests/:testId/sheet        시험지: 문제 번호 순서의 문항 (화면 시험 풀기, 시험지 출력)
//   DELETE /api/tests/:testId              아직 안 본 시험 지우기 (관리 권한)
//   POST   /api/tests 에 testId 를 넣으면 만들어 둔 화면 시험의 답으로 채점·저장합니다 (그 학생 본인만).
//   종이 시험 체크 (#16)
//   GET    /api/tests?studentId=&number=N      시험 번호로 찾기 (채점 전·후 모두)
//   PUT    /api/tests/:testId/paper-result     틀린 문제 번호만 보내 종이 시험 결과를 저장·고칩니다 (관리 권한)
//   시험 날짜·커트라인 (#68): 모든 시험은 화면으로 보내고, 출력해서 종이로 봤으면 위 paper-result 로 결과를 넣습니다.
//   POST   /api/tests/:testId/printed          시험지를 출력했다고 남깁니다 (체크할 종이 시험에 나옴, 관리 권한)
//   학생은 자기 시험만, 보호자(또는 관리 권한)는 가족의 아이 시험을 봅니다.
import { isLanguage, type Language, languageOfDays } from "../../src/lib/language";
import { buildDeck, type StudyCard } from "../../src/lib/study";
import {
  checkPaperResultInput,
  checkSubmitInput,
  dayLabels,
  decodeAnswer,
  encodeAnswer,
  finishAnswer,
  gradeItem,
  isoSeconds,
  type ItemAnswer,
  type ItemDirection,
  type TestDetail,
  type TestItemResult,
  type TestQuestion,
  type TestSheet,
  type TestSummary,
} from "../../src/lib/test";
import { type DayWords, wordKey } from "../../src/lib/words";
import { listWordsInDays } from "../db/book";
import { getMember, getSettings } from "../db/family";
import {
  createPendingTest,
  createTest,
  deletePendingTest,
  finishTest,
  getAttempt,
  getTest,
  getTestByNumber,
  listPendingTests,
  listTestDays,
  listTestItems,
  listTests,
  listWordStats,
  markPrinted,
  savePaperResult,
  type TestRow,
} from "../db/test";
import { checkMakeTestInput, type MadeTest, pickSmart, statsByKey } from "../../src/lib/smart";
import { assignDirections, shuffle } from "../../src/lib/study";
import { pickReviewWords, type ReviewCard, type ReviewWords } from "../../src/lib/review";
import { todayKst } from "../../src/lib/schedule";
import { passedOf, type RetakeInfo, type TestAssignment } from "../../src/lib/test";
import { dispatch, fail, json, readJson, requireActor, type Route } from "./http";
import { wordView } from "./words";

/** 시험 범위: Day 들의 단어를 합친 카드와, 단어 id → 카드 찾기 */
export interface TestScope {
  dayIds: number[];
  dayLabels: string[];
  /** 범위 단어장의 언어 (#109) */
  language: Language;
  /** 범위 카드 (같은 철자는 하나, Day 번호 → 단어 순서) */
  cards: StudyCard[];
  cardOf: (wordId: number) => StudyCard | undefined;
}

/** 가족 안의 Day 들로 시험 범위를 만듭니다. 없는(다른 가족의) Day 가 있으면 null. */
export async function loadScope(db: D1Database, familyId: number, dayIds: number[]): Promise<TestScope | null> {
  const found = await listWordsInDays(db, familyId, dayIds);
  if (found.days.length !== new Set(dayIds).size) return null;
  const days: DayWords[] = found.days.map((d) => ({
    day: {
      id: d.id,
      bookId: d.book_id,
      bookTitle: d.book_title,
      language: d.book_language,
      dayNumber: d.day_number,
      title: d.title,
    },
    words: found.words.filter((w) => w.day_id === d.id).map(wordView),
  }));
  const deck = buildDeck(days);
  const byKey = new Map(deck.map((c) => [c.key, c]));
  const keyOf = new Map<number, string>();
  for (const d of days) for (const w of d.words) keyOf.set(w.id, wordKey(w.text));
  // oxlint-disable-next-line unicorn/no-array-sort
  const sorted = [...days].sort((a, b) => a.day.dayNumber - b.day.dayNumber);
  return {
    dayIds: sorted.map((d) => d.day.id),
    dayLabels: dayLabels(sorted.map((d) => d.day)),
    language: languageOfDays(sorted.map((d) => d.day)),
    cards: deck,
    cardOf: (wordId) => {
      const key = keyOf.get(wordId);
      return key === undefined ? undefined : byKey.get(key);
    },
  };
}

/** 문항 하나를 채점해 결과 모양으로 만듭니다. */
export function itemResult(
  card: StudyCard,
  item: { position: number; wordId: number; direction: ItemDirection; answer: ItemAnswer },
  storedCorrect?: boolean,
): TestItemResult {
  const graded = gradeItem(card, item.direction, item.answer);
  return {
    position: item.position,
    wordId: item.wordId,
    text: card.text,
    direction: item.direction,
    senses: card.senses,
    days: card.days,
    answer: finishAnswer(card, item.direction, item.answer),
    // 저장된 시험은 그때 채점한 결과를 그대로 씁니다 (나중에 단어장 뜻이 바뀌어도 점수는 그대로).
    correct: storedCorrect ?? graded.correct,
    senseGrades: graded.senseGrades,
  };
}

export const TEST_ROUTES: Route[] = [
  {
    pattern: "/api/tests",
    methods: {
      async GET(request, db, now) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const raw = new URL(request.url).searchParams.get("studentId");
        const studentId = raw === null ? actor.member.id : Number(raw);
        const denied = await checkStudent(db, actor, studentId);
        if (denied) return denied;
        const pending = new URL(request.url).searchParams.get("pending");
        const number = new URL(request.url).searchParams.get("number");
        const byNumber = number === null ? null : Number(number);
        if (byNumber !== null && (!Number.isSafeInteger(byNumber) || byNumber < 1)) {
          return fail(400, "invalid_input", "시험 번호를 숫자로 적어 주세요.");
        }
        const found = byNumber === null ? null : await getTestByNumber(db, actor.familyId, studentId, byNumber);
        const rows =
          byNumber !== null
            ? found
              ? [found]
              : []
            : pending === null
            ? await listTests(db, actor.familyId, studentId)
            : await listPendingTests(
                db,
                actor.familyId,
                studentId,
                // "screen" 은 예전 화면(PWA 캐시)이 보내는 값이라 오늘의 시험으로 봅니다.
                pending === "today" || pending === "screen"
                  ? { kind: "today", today: todayKst(now) }
                  : pending === "paper"
                    ? { kind: "paper" }
                    : { kind: "all" },
              );
        const days = await listTestDays(
          db,
          rows.map((r) => r.id),
        );
        const tests: TestSummary[] = rows.map((r) => ({
          ...summaryOf(r),
          language: languageOfDays(days.filter((d) => d.test_id === r.id)),
          dayLabels: dayLabels(
            days
              .filter((d) => d.test_id === r.id)
              .map((d) => ({ dayNumber: d.day_number, bookId: d.book_id, bookTitle: d.book_title })),
          ),
        }));
        return json({ studentId, tests });
      },
      async POST(request, db, now) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const input = checkSubmitInput(await readJson(request), now);
        if (!input.ok) return fail(400, "invalid_input", input.message);
        const { value } = input;

        // 보호자가 만들어 보낸 시험이면: 그 학생 본인이 아직 안 본 화면 시험이어야 하고, 범위·문항은 저장된 것을 따릅니다.
        const assigned = value.testId === undefined ? null : await getTest(db, actor.familyId, value.testId);
        if (value.testId !== undefined) {
          if (!assigned) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
          if (assigned.student_id !== actor.member.id) return fail(403, "no_permission", "다른 사람의 시험이에요.");
          if (assigned.finished_at !== null) return fail(409, "test_finished", "이미 채점한 시험이에요.");
          if (assigned.medium !== "screen") return fail(409, "paper_test", "종이 시험은 화면에서 풀 수 없어요.");
          const stored = new Set((await listTestItems(db, assigned.id)).map((it) => it.word_id));
          if (stored.size !== value.items.length || !value.items.every((it) => stored.has(it.wordId))) {
            return fail(409, "word_changed", "시험 문제가 바뀌었어요. 시험을 다시 열어 주세요.");
          }
        }
        const dayIds = assigned ? (await listTestDays(db, [assigned.id])).map((d) => d.day_id) : value.dayIds;
        const scope = await loadScope(db, actor.familyId, dayIds);
        if (!scope) return fail(404, "day_not_found", "Day를 찾지 못했어요.");
        const items: TestItemResult[] = [];
        for (const [i, item] of value.items.entries()) {
          const card = scope.cardOf(item.wordId);
          if (!card) {
            return fail(409, "word_changed", "시험 보는 동안 단어장이 바뀌었어요. 시험을 다시 시작해 주세요.");
          }
          items.push(itemResult(card, { position: i + 1, ...item }));
        }

        const finishedAt = isoSeconds(now);
        const student = actor.member.role === "student";
        const newItems = items.map((it) => ({
          wordId: it.wordId,
          direction: it.direction,
          answer: encodeAnswer(it.direction, it.answer),
          isCorrect: it.correct,
        }));
        let saved: { id: number; testNumber: number } | null = null;
        if (assigned) {
          const first = await finishTest(db, {
            testId: assigned.id,
            studentId: actor.member.id,
            startedAt: value.startedAt,
            finishedAt,
            items: newItems,
          });
          if (!first) {
            // 채점을 여러 번 눌러 다른 요청이 먼저 저장했으면 그 결과를 그대로 돌려줍니다 (#89).
            const done = await getTest(db, actor.familyId, assigned.id);
            if (done) await settleCutoff(db, done, now);
            const body = done && (await testDetail(db, actor.familyId, done));
            if (!body) return fail(409, "test_finished", "이미 채점한 시험이에요.");
            return json(body);
          }
          saved = { id: assigned.id, testNumber: assigned.test_number };
        } else if (student) {
          saved = await createTest(db, {
            studentId: actor.member.id,
            mode: value.mode,
            direction: value.direction,
            firstLetterHint: value.firstLetterHint,
            createdBy: actor.member.id,
            createdAt: value.startedAt,
            finishedAt,
            dayIds: scope.dayIds,
            items: newItems,
          });
        }

        // 커트라인을 넘지 못하면 같은 단어로 재시험을 만듭니다 (#69).
        const finished = assigned ? await getTest(db, actor.familyId, assigned.id) : null;
        const cutoff = finished ? await settleCutoff(db, finished, now) : { passed: null, retake: null };
        const body: TestDetail = {
          ...cutoff,
          id: saved?.id ?? null,
          testNumber: saved?.testNumber ?? null,
          studentId: saved ? actor.member.id : null,
          mode: assigned?.mode ?? value.mode,
          medium: "screen",
          ...(assigned ? assignmentOf(assigned) : SELF_TEST),
          direction: assigned?.direction ?? value.direction,
          firstLetterHint: assigned ? assigned.first_letter_hint === 1 : value.firstLetterHint,
          createdAt: value.startedAt,
          finishedAt,
          dayIds: scope.dayIds,
          dayLabels: scope.dayLabels,
          language: scope.language,
          correctCount: items.filter((it) => it.correct).length,
          total: items.length,
          items,
        };
        return json(body, { status: saved ? 201 : 200 });
      },
    },
  },
  {
    pattern: "/api/tests/:testId",
    methods: {
      async GET(request, db, now, { testId }) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const test = await getTest(db, actor.familyId, testId!);
        if (!test) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
        const denied = await checkStudent(db, actor, test.student_id);
        if (denied) return denied;
        const body = await testDetail(db, actor.familyId, test);
        if (!body) return fail(404, "day_not_found", "Day를 찾지 못했어요.");
        return json(body);
      },
      async DELETE(request, db, now, { testId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const test = await getTest(db, actor.familyId, testId!);
        if (!test) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
        if (test.finished_at !== null || (await deletePendingTest(db, test.id)) === 0) {
          return fail(409, "test_finished", "이미 채점한 시험은 지울 수 없어요.");
        }
        return json({ ok: true });
      },
    },
  },
  {
    pattern: "/api/tests/:testId/sheet",
    methods: {
      async GET(request, db, now, { testId }) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const test = await getTest(db, actor.familyId, testId!);
        if (!test) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
        const denied = await checkStudent(db, actor, test.student_id);
        if (denied) return denied;
        const scope = await loadScope(
          db,
          actor.familyId,
          (await listTestDays(db, [test.id])).map((d) => d.day_id),
        );
        if (!scope) return fail(404, "day_not_found", "Day를 찾지 못했어요.");
        const questions: TestQuestion[] = [];
        for (const row of await listTestItems(db, test.id)) {
          const card = scope.cardOf(row.word_id);
          if (card) questions.push({ ...card, wordId: row.word_id, direction: row.direction });
        }
        if (questions.length === 0) return fail(409, "word_changed", "시험 범위의 단어가 바뀌어 문제가 없어요.");
        const body: TestSheet = {
          id: test.id,
          testNumber: test.test_number,
          studentId: test.student_id,
          mode: test.mode,
          direction: test.direction,
          medium: test.medium,
          ...assignmentOf(test),
          firstLetterHint: test.first_letter_hint === 1,
          createdAt: test.created_at,
          finishedAt: test.finished_at,
          dayIds: scope.dayIds,
          dayLabels: scope.dayLabels,
          language: scope.language,
          questions,
        };
        return json(body);
      },
    },
  },
  {
    pattern: "/api/tests/:testId/paper-result",
    methods: {
      async PUT(request, db, now, { testId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const test = await getTest(db, actor.familyId, testId!);
        if (!test) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
        // 아직 안 본 시험은 화면으로 보낸 것도 종이로 봤으면 결과를 넣을 수 있습니다 (#68). 화면에서 푼 시험은 고칠 수 없습니다.
        if (test.finished_at !== null && test.medium !== "paper") {
          return fail(409, "screen_test", "학생이 화면에서 푼 시험은 결과를 고칠 수 없어요.");
        }
        const input = checkPaperResultInput(await readJson(request));
        if (!input.ok) return fail(400, "invalid_input", input.message);
        const rows = await listTestItems(db, test.id);
        const positions = new Set(rows.map((r) => r.position));
        if (!input.value.wrongPositions.every((p) => positions.has(p))) {
          return fail(400, "invalid_input", "시험에 없는 문제 번호가 있어요.");
        }
        const wrong = new Set(input.value.wrongPositions);
        await savePaperResult(db, {
          testId: test.id,
          studentId: test.student_id,
          finishedAt: test.finished_at,
          checkedAt: isoSeconds(now),
          items: rows.map((r) => ({
            position: r.position,
            wordId: r.word_id,
            isCorrect: !wrong.has(r.position),
            wasCorrect: test.finished_at === null || r.is_correct === null ? null : r.is_correct === 1,
          })),
        });
        const saved = await getTest(db, actor.familyId, test.id);
        // 종이로 본 시험도 결과를 넣으면 커트라인을 보고 재시험을 만들거나, 고쳐서 통과하면 안 본 재시험을 지웁니다 (#69).
        if (saved) await settleCutoff(db, saved, now);
        const body = saved && (await testDetail(db, actor.familyId, saved));
        if (!body) return fail(404, "day_not_found", "Day를 찾지 못했어요.");
        return json(body);
      },
    },
  },
  {
    pattern: "/api/tests/:testId/printed",
    methods: {
      async POST(request, db, now, { testId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const test = await getTest(db, actor.familyId, testId!);
        if (!test) return fail(404, "test_not_found", "시험을 찾지 못했어요.");
        if (test.finished_at === null) await markPrinted(db, test.id, isoSeconds(now));
        return json({ ok: true });
      },
    },
  },
  {
    pattern: "/api/students/:studentId/tests",
    methods: {
      async POST(request, db, now, { studentId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const student = await getMember(db, actor.familyId, studentId!);
        if (!student || student.role !== "student") return fail(404, "student_not_found", "학생을 찾지 못했어요.");
        const input = checkMakeTestInput(await readJson(request));
        if (!input.ok) return fail(400, "invalid_input", input.message);
        const { value } = input;
        // 지난 날짜 시험은 학생 '오늘의 시험'에 뜨지 않아 만들어도 소용이 없습니다 (#82).
        // 화면을 켜 둔 채 날이 바뀌면 어제 날짜가 남아 있을 수 있어서 서버에서도 막습니다.
        if (value.testDate < todayKst(now)) {
          return fail(400, "past_test_date", "지난 날짜로는 시험을 만들 수 없어요. 시험 날짜를 다시 골라 주세요.");
        }
        const scope = await loadScope(db, actor.familyId, value.dayIds);
        if (!scope) return fail(404, "day_not_found", "Day를 찾지 못했어요.");
        if (scope.cards.length === 0) return fail(400, "no_words", "고른 Day에 단어가 없어요.");

        let cards = scope.cards;
        let counts: MadeTest["counts"] = null;
        if (value.mode === "smart") {
          const rows = await listWordStats(db, actor.familyId, student.id);
          const stats = statsByKey(
            rows.map((r) => ({
              key: wordKey(r.text),
              lastCorrect: r.last_correct === 1,
              lastSeenAt: r.last_seen_at!,
              wrongCount: r.wrong_count,
            })),
          );
          const picked = pickSmart(scope.cards, stats, value.count);
          cards = picked.cards;
          counts = picked.counts;
        } else {
          cards = shuffle(cards);
        }
        const items = assignDirections(cards, value.direction).map((c) => ({ wordId: c.wordId, direction: c.direction }));
        const made = await createPendingTest(db, {
          studentId: student.id,
          mode: value.mode,
          direction: value.direction,
          firstLetterHint: value.firstLetterHint,
          createdBy: actor.member.id,
          createdAt: isoSeconds(now),
          testDate: value.testDate,
          passScore: value.passScore,
          dayIds: scope.dayIds,
          items,
        });
        if (!made) throw new Error("시험을 저장하지 못했습니다.");
        const body: MadeTest = { id: made.id, testNumber: made.testNumber, total: items.length, counts };
        return json(body, { status: 201 });
      },
    },
  },
  {
    pattern: "/api/review-words",
    methods: {
      async GET(request, db, now) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const raw = new URL(request.url).searchParams.get("studentId");
        const studentId = raw === null ? actor.member.id : Number(raw);
        const denied = await checkStudent(db, actor, studentId);
        if (denied) return denied;
        const language = new URL(request.url).searchParams.get("language") ?? "en";
        if (!isLanguage(language)) return fail(400, "invalid_input", "언어를 알 수 없어요.");
        const limit = (await getSettings(db, actor.familyId))?.question_count ?? 30;
        const rows = (await listWordStats(db, actor.familyId, studentId)).filter((r) => r.language === language);
        let picks = pickReviewWords(
          rows.map((r) => ({
            wordId: r.word_id,
            key: wordKey(r.text),
            dayId: r.day_id,
            wrongCount: r.wrong_count,
            lastCorrect: r.last_correct === 1,
            lastSeenAt: r.last_seen_at!,
          })),
          now,
          limit,
        );
        // 시험 범위(Day)는 100개까지 보낼 수 있어, 그 안에 드는 단어만 냅니다.
        const dayIds: number[] = [];
        picks = picks.filter((p) => {
          const extra = p.dayIds.filter((id) => !dayIds.includes(id));
          if (dayIds.length + extra.length > 100) return false;
          dayIds.push(...extra);
          return true;
        });
        const scope = await loadScope(db, actor.familyId, dayIds);
        const words: ReviewCard[] = [];
        for (const pick of picks) {
          const card = scope?.cardOf(pick.wordIds[0]!);
          if (card) words.push({ ...card, reason: pick.reason, lastSeenAt: pick.lastSeenAt });
        }
        const body: ReviewWords = {
          studentId,
          language,
          wrongCount: words.filter((w) => w.reason === "wrong").length,
          oldCount: words.filter((w) => w.reason === "old").length,
          dayIds: scope?.dayIds ?? [],
          words,
        };
        return json(body);
      },
    },
  },
];

/** 저장된 시험 한 개의 결과 (GET /api/tests/:id). 범위 Day 를 찾지 못하면 null. */
async function testDetail(db: D1Database, familyId: number, test: TestRow): Promise<TestDetail | null> {
  const dayRows = await listTestDays(db, [test.id]);
  const scope = await loadScope(
    db,
    familyId,
    dayRows.map((d) => d.day_id),
  );
  if (!scope) return null;
  const items: TestItemResult[] = [];
  for (const row of await listTestItems(db, test.id)) {
    const card = scope.cardOf(row.word_id);
    if (!card) continue; // 그 뒤 단어를 다른 Day 로 옮긴 경우 등
    const answer = decodeAnswer(row.direction, row.answer);
    items.push(
      itemResult(
        card,
        { position: row.position, wordId: row.word_id, direction: row.direction, answer },
        row.is_correct === null ? undefined : row.is_correct === 1,
      ),
    );
  }
  const next = test.finished_at === null ? null : await getAttempt(db, test.retake_of ?? test.id, test.attempt + 1);
  return {
    passed: test.finished_at === null ? null : passedOf(cutoffOf(test)),
    retake: next && retakeInfo(next),
    id: test.id,
    testNumber: test.test_number,
    studentId: test.student_id,
    mode: test.mode,
    medium: test.medium,
    ...assignmentOf(test),
    direction: test.direction,
    firstLetterHint: test.first_letter_hint === 1,
    createdAt: test.created_at,
    finishedAt: test.finished_at,
    dayIds: scope.dayIds,
    dayLabels: scope.dayLabels,
    language: scope.language,
    correctCount: test.correct_count,
    total: test.total,
    items,
  };
}

const cutoffOf = (t: TestRow) => ({ passScore: t.pass_score, correctCount: t.correct_count, total: t.total });

function retakeInfo(row: TestRow): RetakeInfo {
  return { id: row.id, testNumber: row.test_number, attempt: row.attempt, pending: row.finished_at === null };
}

/**
 * 채점이 끝난 시험의 커트라인을 봅니다 (#69, 12/2 대표 결정).
 * - 커트라인 미만이고 다음 차 시험이 없으면: 같은 단어를 순서만 섞어 재시험(N+1차)을 만듭니다. 시험 날짜는 오늘이라
 *   학생 '오늘의 시험'에 바로 뜨고, 그날 안 보면 다음 날 목록에서 빠집니다.
 * - 통과했는데 아직 안 본 다음 차 시험이 있으면(종이 시험 결과를 고친 경우): 그 재시험을 지웁니다.
 * 여러 번 불려도 같은 차 재시험은 하나만 생깁니다 (#89, 0006 의 UNIQUE(retake_of, attempt)).
 */
async function settleCutoff(
  db: D1Database,
  test: TestRow,
  now: Date,
): Promise<{ passed: boolean | null; retake: RetakeInfo | null }> {
  const passed = passedOf(cutoffOf(test));
  if (passed === null || test.finished_at === null) return { passed, retake: null };
  const rootId = test.retake_of ?? test.id;
  const next = await getAttempt(db, rootId, test.attempt + 1);
  if (passed) {
    if (next && next.finished_at === null) {
      await deletePendingTest(db, next.id);
      return { passed, retake: null };
    }
    return { passed, retake: next && retakeInfo(next) };
  }
  if (next) return { passed, retake: retakeInfo(next) };
  const items = shuffle(await listTestItems(db, test.id)).map((it) => ({ wordId: it.word_id, direction: it.direction }));
  const made = await createPendingTest(db, {
    studentId: test.student_id,
    mode: test.mode,
    direction: test.direction,
    firstLetterHint: test.first_letter_hint === 1,
    createdBy: null,
    createdAt: isoSeconds(now),
    testDate: todayKst(now),
    passScore: test.pass_score,
    retakeOf: rootId,
    attempt: test.attempt + 1,
    dayIds: (await listTestDays(db, [test.id])).map((d) => d.day_id),
    items,
  });
  if (!made) {
    // 동시에 들어온 다른 요청이 방금 같은 재시험을 만들었으면 그것을 씁니다 (#89).
    const existing = await getAttempt(db, rootId, test.attempt + 1);
    return { passed, retake: existing && retakeInfo(existing) };
  }
  return { passed, retake: { id: made.id, testNumber: made.testNumber, attempt: test.attempt + 1, pending: true } };
}

/** 학생이 직접 본 시험(셀프 테스트)의 날짜·커트라인: 없음 */
const SELF_TEST: TestAssignment = { testDate: null, passScore: null, attempt: 1, retakeOf: null };

export function assignmentOf(row: TestRow): TestAssignment {
  return { testDate: row.test_date, passScore: row.pass_score, attempt: row.attempt, retakeOf: row.retake_of };
}

function summaryOf(row: TestRow): Omit<TestSummary, "dayLabels" | "language"> {
  return {
    id: row.id,
    testNumber: row.test_number,
    mode: row.mode,
    direction: row.direction,
    medium: row.medium,
    ...assignmentOf(row),
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    correctCount: row.correct_count,
    total: row.total,
  };
}

/** 이 학생의 시험을 볼 수 있는지. 학생은 자기 것만, 보호자(또는 관리 권한)는 가족의 아이 것을 봅니다. */
export async function checkStudent(
  db: D1Database,
  actor: { familyId: number; member: { id: number; role: string }; canManage: boolean },
  studentId: number,
): Promise<Response | null> {
  if (!Number.isSafeInteger(studentId) || studentId < 1) return fail(400, "invalid_input", "학생을 알 수 없어요.");
  if (studentId !== actor.member.id && actor.member.role !== "guardian" && !actor.canManage) {
    return fail(403, "no_permission", "다른 사람의 시험은 볼 수 없어요.");
  }
  const student = await getMember(db, actor.familyId, studentId);
  if (!student || student.role !== "student") return fail(404, "student_not_found", "학생을 찾지 못했어요.");
  return null;
}

export function handleTestApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(TEST_ROUTES, request, db, now);
}
