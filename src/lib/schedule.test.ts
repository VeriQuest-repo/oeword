import { describe, expect, it } from "vitest";
import {
  addDays,
  checkScheduleInput,
  dateLabel,
  isValidDate,
  cancelledBetween,
  lessonOn,
  lessonsBetween,
  lessonsFrom,
  rangeLabel,
  reanchor,
  relativeDateLabel,
  type Schedule,
  todayKst,
  weekdayBit,
  weekdayOf,
  weekdaysLabel,
} from "./schedule";

// 2026-12-01 은 화요일입니다.
const TUE_THU = weekdayBit(2) | weekdayBit(4);
const base: Schedule = { bookId: 1, weekdays: TUE_THU, startDate: "2026-12-01", startDayNumber: 4, daysPerTest: 3 };

describe("날짜 도우미", () => {
  it("요일과 날짜 더하기", () => {
    expect(weekdayOf("2026-12-01")).toBe(2);
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdaysLabel(TUE_THU)).toBe("화·목");
  });

  it("한국 시간으로 오늘을 정한다 (UTC 15시 = 한국 다음 날 0시)", () => {
    expect(todayKst(new Date("2026-11-30T14:59:00Z"))).toBe("2026-11-30");
    expect(todayKst(new Date("2026-11-30T15:00:00Z"))).toBe("2026-12-01");
  });

  it("날짜 모양 검사", () => {
    expect(isValidDate("2026-12-01")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-1-1")).toBe(false);
  });

  it("이름", () => {
    expect(rangeLabel([4, 5, 6])).toBe("Day 4·5·6");
    expect(dateLabel("2026-12-01")).toBe("12월 1일 (화)");
    expect(relativeDateLabel("2026-12-01", "2026-11-30")).toBe("내일 · 12월 1일 (화)");
    expect(relativeDateLabel("2026-11-30", "2026-11-30")).toBe("오늘 · 11월 30일 (월)");
  });
});

describe("휴강 (#72)", () => {
  it("휴강한 날은 수업에서 빠지고 그날 범위가 다음 수업으로 넘어간다", () => {
    const skipped = { ...base, skips: ["2026-12-03"] };
    expect(lessonsFrom(skipped, "2026-12-01", 3).map((l) => [l.date, l.dayNumbers])).toEqual([
      ["2026-12-01", [4, 5, 6]],
      ["2026-12-08", [5, 6, 7]],
      ["2026-12-10", [6, 7, 8]],
    ]);
    expect(lessonOn(skipped, "2026-12-03")).toBeNull();
    expect(lessonOn(skipped, "2026-12-08")?.dayNumbers).toEqual([5, 6, 7]);
    expect(cancelledBetween(skipped, "2026-12-01", "2026-12-31")).toEqual(["2026-12-03"]);
  });
  it("시작 날짜에 휴강하면 다음 수업이 시작 범위", () => {
    expect(lessonsFrom({ ...base, skips: ["2026-12-01"] }, "2026-12-01", 1)[0]).toMatchObject({
      date: "2026-12-03",
      dayNumbers: [4, 5, 6],
    });
  });
  it("한 달치 수업", () => {
    expect(lessonsBetween(base, "2026-12-01", "2026-12-10").map((l) => l.date)).toEqual([
      "2026-12-01",
      "2026-12-03",
      "2026-12-08",
      "2026-12-10",
    ]);
  });
});

describe("3일치 자동 밀기", () => {
  it("화 Day 4·5·6 → 목 Day 5·6·7 → 다음 화 Day 6·7·8 (기획 예시)", () => {
    expect(lessonsFrom(base, "2026-12-01", 3)).toEqual([
      { date: "2026-12-01", weekday: 2, dayNumbers: [4, 5, 6] },
      { date: "2026-12-03", weekday: 4, dayNumbers: [5, 6, 7] },
      { date: "2026-12-08", weekday: 2, dayNumbers: [6, 7, 8] },
    ]);
  });

  it("중간 날짜부터 세도 범위가 이어진다", () => {
    // 수요일부터: 목(5·6·7), 화(6·7·8)
    expect(lessonsFrom(base, "2026-12-02", 2).map((l) => l.dayNumbers)).toEqual([
      [5, 6, 7],
      [6, 7, 8],
    ]);
    // 몇 주 뒤: 12/1 이후 화·목 4번 지남 → 12/15(화) 는 Day 8
    expect(lessonOn(base, "2026-12-15")?.dayNumbers).toEqual([8, 9, 10]);
  });

  it("시작 날짜 앞이거나 수업 요일이 아니면 수업이 없다", () => {
    expect(lessonOn(base, "2026-11-26")).toBeNull(); // 시작 전 목요일
    expect(lessonOn(base, "2026-12-02")).toBeNull(); // 수요일
    // 시작 전에 물으면 시작 날짜가 첫 수업
    expect(lessonsFrom(base, "2026-11-20", 1)[0]).toMatchObject({ date: "2026-12-01", dayNumbers: [4, 5, 6] });
  });

  it("주 3회, 한 번에 2개 같은 다른 설정도 된다", () => {
    const mwf: Schedule = { ...base, weekdays: weekdayBit(1) | weekdayBit(3) | weekdayBit(5), startDate: "2026-11-30", startDayNumber: 1, daysPerTest: 2 };
    expect(lessonsFrom(mwf, "2026-11-30", 4).map((l) => [l.date, l.dayNumbers])).toEqual([
      ["2026-11-30", [1, 2]],
      ["2026-12-02", [2, 3]],
      ["2026-12-04", [3, 4]],
      ["2026-12-07", [4, 5]],
    ]);
  });

  it("범위를 직접 고치면 그 수업부터 고친 범위로 다시 밀린다", () => {
    // 12/3(목) 학원을 쉬어 진도가 안 나갔다 → 12/8(화) 를 Day 5·6·7 로 고침
    const fixed = reanchor(base, "2026-12-08", 5);
    expect(lessonsFrom(fixed, "2026-12-08", 2).map((l) => l.dayNumbers)).toEqual([
      [5, 6, 7],
      [6, 7, 8],
    ]);
  });
});

describe("학원 일정 입력 검사", () => {
  const input = { bookId: 1, weekdays: TUE_THU, startDate: "2026-12-01", startDayNumber: 4 };

  it("한 번에 보는 Day 수는 비우면 3", () => {
    expect(checkScheduleInput(input)).toEqual({ ok: true, value: { ...input, daysPerTest: 3 } });
  });

  it("요일·날짜·Day 를 확인한다", () => {
    expect(checkScheduleInput({ ...input, weekdays: 0 })).toMatchObject({ ok: false });
    expect(checkScheduleInput({ ...input, startDate: "2026-12-02" })).toEqual({
      ok: false,
      message: "시작 날짜는 학원 가는 요일(화·목) 중 하루로 골라 주세요.",
    });
    expect(checkScheduleInput({ ...input, startDayNumber: 0 })).toMatchObject({ ok: false });
    expect(checkScheduleInput({ ...input, daysPerTest: 11 })).toMatchObject({ ok: false });
    expect(checkScheduleInput({ ...input, bookId: "1" })).toMatchObject({ ok: false });
  });
});

// #20 테스트 보강: 달·해 넘김, 휴강과 범위 고치기가 함께 있을 때
describe("달·해 넘김과 겹친 설정 (#20)", () => {
  const yearEnd: Schedule = { bookId: 1, weekdays: TUE_THU, startDate: "2026-12-29", startDayNumber: 10, daysPerTest: 3 };

  it("연말에서 새해로 넘어가도 범위가 이어진다", () => {
    expect(lessonsFrom(yearEnd, "2026-12-29", 3).map((l) => [l.date, l.dayNumbers[0]])).toEqual([
      ["2026-12-29", 10],
      ["2026-12-31", 11],
      ["2027-01-05", 12],
    ]);
    expect(lessonOn(yearEnd, "2027-01-07")?.dayNumbers).toEqual([13, 14, 15]);
  });

  it("한국 시간 새해 0시에 오늘이 바뀐다", () => {
    expect(todayKst(new Date("2026-12-31T14:59:59Z"))).toBe("2026-12-31");
    expect(todayKst(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });

  it("윤년 2월 29일과 달 끝을 건너뛰지 않는다", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2027-02-29")).toBe(false);
  });

  it("휴강한 뒤 범위를 고치면, 고친 날부터 고친 범위로 다시 밀린다", () => {
    // 12/3(목) 휴강 → 12/8(화)가 Day 5. 그 뒤 12/10(목)을 Day 9 로 고침.
    const skipped: Schedule = { ...base, skips: ["2026-12-03"] };
    expect(lessonOn(skipped, "2026-12-08")?.dayNumbers[0]).toBe(5);
    const fixed = reanchor(skipped, "2026-12-10", 9);
    expect(lessonsFrom(fixed, "2026-12-08", 3).map((l) => [l.date, l.dayNumbers[0]])).toEqual([
      ["2026-12-10", 9],
      ["2026-12-15", 10],
      ["2026-12-17", 11],
    ]);
    // 고친 날 뒤의 휴강도 그대로 반영된다
    const later = { ...fixed, skips: [...fixed.skips!, "2026-12-15"] };
    expect(lessonOn(later, "2026-12-17")?.dayNumbers[0]).toBe(10);
  });

  it("한 달 보기에서 휴강한 날은 수업에서 빠지고 휴강 목록에만 남는다", () => {
    const skipped: Schedule = { ...base, skips: ["2026-12-03", "2026-12-24", "2026-12-05"] };
    const dates = lessonsBetween(skipped, "2026-12-01", "2026-12-31").map((l) => l.date);
    expect(dates).not.toContain("2026-12-03");
    expect(dates).not.toContain("2026-12-24");
    // 12/5(토)는 수업 요일이 아니므로 휴강 목록에도 없다
    expect(cancelledBetween(skipped, "2026-12-01", "2026-12-31")).toEqual(["2026-12-03", "2026-12-24"]);
  });
});
