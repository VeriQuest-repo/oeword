import { describe, expect, it } from "vitest";
import { posShort, sensesLine, sheetDate, sheetDensity } from "./print";

describe("시험지 도우미", () => {
  it("품사는 짧게, 모르는 품사는 그대로", () => {
    expect(posShort("형용사")).toBe("형");
    expect(posShort("숙어")).toBe("숙어");
  });

  it("뜻 한 줄", () => {
    expect(
      sensesLine([
        { pos: "명사", meanings: ["선물", "현재"] },
        { pos: "형용사", meanings: ["출석한"] },
      ]),
    ).toBe("명 선물, 현재 / 형 출석한");
  });

  it("문제 수에 따라 줄 간격을 줄인다", () => {
    expect(sheetDensity(30)).toBe("roomy");
    expect(sheetDensity(40)).toBe("normal");
    expect(sheetDensity(90)).toBe("dense");
  });

  it("날짜는 한국 시간", () => {
    expect(sheetDate("2026-11-30T16:00:00Z")).toBe("12월 1일 (화)");
  });
});
