import { describe, expect, it } from "vitest";
import { directionHint, directionLabel, hintLabel, languageOfDays, languageText } from "./language";

describe("언어별 문구 (#109)", () => {
  it("영어 문구는 예전과 같다", () => {
    expect((["en_ko", "ko_en", "mixed"] as const).map((d) => directionLabel(d, "en"))).toEqual(["영→한", "한→영", "섞기"]);
    expect(directionHint("en_ko", "en")).toBe("영단어 보고 뜻 쓰기");
    expect(directionHint("ko_en", "en")).toBe("뜻 보고 영단어 쓰기");
    expect(hintLabel("en")).toBe("한→영 문제에 첫 알파벳 보여 주기");
  });

  it("일본어 단어장은 일본어로 부르고 일본어 음성으로 읽는다", () => {
    expect((["en_ko", "ko_en", "mixed"] as const).map((d) => directionLabel(d, "ja"))).toEqual(["일→한", "한→일", "섞기"]);
    expect(directionHint("ko_en", "ja")).toBe("뜻 보고 일본어 쓰기");
    expect(hintLabel("ja")).toBe("한→일 문제에 첫 글자 보여 주기");
    expect(languageText("ja").speech).toBe("ja-JP");
  });

  it("언어를 모르면 영어로 본다", () => {
    expect(languageText(undefined).speech).toBe("en-US");
    expect(languageOfDays([])).toBe("en");
    expect(languageOfDays([{ language: "ja" }])).toBe("ja");
  });
});
