import { describe, expect, it } from "vitest";
import { checkMakeTestInput, type KeyStat, pickSmart, statsByKey } from "./smart";
import type { StudyCard } from "./study";

// oxlint-disable-next-line unicorn/no-array-sort -- 비교용 복사본 정렬
const sorted = (list: string[]) => [...list].sort();
const card = (key: string): StudyCard => ({ key, wordId: key.length, text: key, language: "en", senses: [], days: ["Day 1"] });
const cards = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => card(`${prefix}${i}`));
const stat = (lastCorrect: boolean, lastSeenAt: string, wrongCount = lastCorrect ? 0 : 1): KeyStat => ({
  lastCorrect,
  lastSeenAt,
  wrongCount,
});

describe("스마트 출제", () => {
  it("틀린 단어는 모두, 남은 자리는 처음 보는 단어와 오래 안 본 맞힌 단어(1/5)로 채운다", () => {
    const wrong = cards("w", 8);
    const fresh = cards("n", 30);
    const seen = cards("o", 50);
    const stats = new Map<string, KeyStat>([
      ...wrong.map((c) => [c.key, stat(false, "2026-11-29T00:00:00Z")] as const),
      ...seen.map((c, i) => [c.key, stat(true, `2026-11-${String(10 + (i % 19)).padStart(2, "0")}T00:00:00Z`)] as const),
    ]);
    const result = pickSmart([...wrong, ...fresh, ...seen], stats, 30);
    expect(result.cards).toHaveLength(30);
    expect(result.counts).toEqual({ wrong: 8, new: 16, old: 6 });
    expect(sorted(result.cards.filter((c) => c.reason === "wrong").map((c) => c.key))).toEqual(sorted(wrong.map((c) => c.key)));
    // 맞힌 단어는 가장 오래 안 본 것부터 (11/10 에 본 3개, 11/11 에 본 3개)
    const oldSeen = result.cards.filter((c) => c.reason === "old").map((c) => stats.get(c.key)!.lastSeenAt.slice(0, 10));
    expect(sorted(oldSeen)).toEqual(["2026-11-10", "2026-11-10", "2026-11-10", "2026-11-11", "2026-11-11", "2026-11-11"]);
  });

  it("틀린 단어가 문제 수보다 많으면 틀린 단어만 모두 낸다", () => {
    const wrong = cards("w", 35);
    const stats = new Map(wrong.map((c) => [c.key, stat(false, "2026-11-29T00:00:00Z")] as const));
    const result = pickSmart([...wrong, ...cards("n", 10)], stats, 30);
    expect(result.counts).toEqual({ wrong: 35, new: 0, old: 0 });
  });

  it("처음 보는 단어가 모자라면 맞힌 단어로, 맞힌 단어가 모자라면 처음 보는 단어로 채운다", () => {
    const seen = cards("o", 40);
    const stats = new Map(seen.map((c) => [c.key, stat(true, "2026-11-20T00:00:00Z")] as const));
    expect(pickSmart([...cards("n", 3), ...seen], stats, 30).counts).toEqual({ wrong: 0, new: 3, old: 27 });
    expect(pickSmart([...cards("n", 40), ...seen.slice(0, 2)], stats, 30).counts).toEqual({ wrong: 0, new: 28, old: 2 });
  });

  it("범위 단어가 문제 수보다 적으면 모두 낸다", () => {
    const result = pickSmart(cards("n", 12), new Map(), 30);
    expect(result.cards).toHaveLength(12);
  });

  it("같은 철자의 기록은 가장 최근 결과를 따르고 틀린 횟수는 더한다", () => {
    const map = statsByKey([
      { key: "present", lastCorrect: false, lastSeenAt: "2026-11-20T00:00:00Z", wrongCount: 2 },
      { key: "present", lastCorrect: true, lastSeenAt: "2026-11-28T00:00:00Z", wrongCount: 1 },
    ]);
    expect(map.get("present")).toEqual({ lastCorrect: true, lastSeenAt: "2026-11-28T00:00:00Z", wrongCount: 3 });
  });
});

describe("시험 만들기 입력 검사", () => {
  const ok = { mode: "smart", count: 40, direction: "ko_en", firstLetterHint: true, testDate: "2026-12-03", passScore: 90, dayIds: [3, 1, 3] };
  it("정상 입력", () => {
    expect(checkMakeTestInput(ok)).toEqual({
      ok: true,
      value: { mode: "smart", count: 40, direction: "ko_en", firstLetterHint: true, testDate: "2026-12-03", passScore: 90, dayIds: [3, 1] },
    });
  });
  it("커트라인을 안 보내면 80점", () => {
    expect(checkMakeTestInput({ ...ok, passScore: undefined })).toMatchObject({ value: { passScore: 80 } });
    expect(checkMakeTestInput({ ...ok, passScore: 0 })).toMatchObject({ value: { passScore: 0 } });
  });
  it("영→한이면 첫 알파벳 힌트는 끈다, 잘못된 값은 막는다", () => {
    expect(checkMakeTestInput({ ...ok, direction: "en_ko" })).toMatchObject({ value: { firstLetterHint: false } });
    expect(checkMakeTestInput({ ...ok, count: 35 })).toMatchObject({ ok: false });
    expect(checkMakeTestInput({ ...ok, mode: "review" })).toMatchObject({ ok: false });
    expect(checkMakeTestInput({ ...ok, testDate: "2026-13-01" })).toMatchObject({ ok: false });
    expect(checkMakeTestInput({ ...ok, passScore: 101 })).toMatchObject({ ok: false });
    expect(checkMakeTestInput({ ...ok, passScore: 72.5 })).toMatchObject({ ok: false });
    expect(checkMakeTestInput({ ...ok, dayIds: [] })).toMatchObject({ ok: false });
  });
});

const seenStats = (list: StudyCard[]) =>
  new Map(list.map((c, i) => [c.key, stat(true, `2026-11-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00Z`)] as const));

// #20 테스트 보강: 문제 수별 몫과 경계
describe("스마트 출제 경계 (#20)", () => {

  it("맞힌 단어 몫은 문제 수의 1/5: 30문제 6개, 40문제 8개, 50문제 10개", () => {
    const seen = cards("o", 60);
    const stats = seenStats(seen);
    const pool = [...cards("n", 60), ...seen];
    expect(pickSmart(pool, stats, 30).counts).toEqual({ wrong: 0, new: 24, old: 6 });
    expect(pickSmart(pool, stats, 40).counts).toEqual({ wrong: 0, new: 32, old: 8 });
    expect(pickSmart(pool, stats, 50).counts).toEqual({ wrong: 0, new: 40, old: 10 });
  });

  it("틀린 단어가 문제 수와 딱 같으면 틀린 단어만 낸다", () => {
    const wrong = cards("w", 30);
    const stats = new Map<string, KeyStat>([
      ...wrong.map((c) => [c.key, stat(false, "2026-11-29T00:00:00Z")] as const),
      ...seenStats(cards("o", 10)),
    ]);
    const result = pickSmart([...wrong, ...cards("n", 10), ...cards("o", 10)], stats, 30);
    expect(result.cards).toHaveLength(30);
    expect(result.counts).toEqual({ wrong: 30, new: 0, old: 0 });
  });

  it("틀린 단어는 많이 틀린 것부터 앞에 고르고, 모두 들어간다", () => {
    const wrong = cards("w", 5);
    const stats = new Map(wrong.map((c, i) => [c.key, stat(false, "2026-11-29T00:00:00Z", i + 1)] as const));
    const result = pickSmart(wrong, stats, 30);
    expect(sorted(result.cards.map((c) => c.key))).toEqual(sorted(wrong.map((c) => c.key)));
    expect(result.cards.every((c) => c.reason === "wrong")).toBe(true);
  });

  it("범위에 단어가 없으면 빈 시험", () => {
    expect(pickSmart([], new Map(), 30)).toEqual({ cards: [], counts: { wrong: 0, new: 0, old: 0 } });
  });

  it("맞힌 단어만 있으면 오래 안 본 것부터 문제 수만큼", () => {
    const seen = cards("o", 40);
    const stats = seenStats(seen);
    const result = pickSmart(seen, stats, 30);
    expect(result.counts).toEqual({ wrong: 0, new: 0, old: 30 });
    const newest = Math.max(...result.cards.map((c) => Date.parse(stats.get(c.key)!.lastSeenAt)));
    const left = seen.filter((c) => !result.cards.some((p) => p.key === c.key));
    expect(left.every((c) => Date.parse(stats.get(c.key)!.lastSeenAt) >= newest)).toBe(true);
  });

  it("같은 범위·같은 기록이면 고르는 단어 수는 늘 같다 (섞는 순서만 다름)", () => {
    const seen = cards("o", 20);
    const pool = [...cards("n", 20), ...seen];
    const a = pickSmart(pool, seenStats(seen), 30, () => 0.1);
    const b = pickSmart(pool, seenStats(seen), 30, () => 0.9);
    expect(a.counts).toEqual(b.counts);
    expect(a.cards).toHaveLength(30);
  });
});
