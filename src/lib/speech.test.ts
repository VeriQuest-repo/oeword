import { describe, expect, it } from "vitest";
import { autoSpeakText } from "./speech";

describe("autoSpeakText", () => {
  it("영단어→뜻 문제가 처음 나오면 영단어를 읽는다", () => {
    expect(autoSpeakText({ text: "apple", direction: "en_ko" }, 0, new Set())).toBe("apple");
  });

  it("뜻→영단어 문제는 정답이라 읽지 않는다", () => {
    expect(autoSpeakText({ text: "apple", direction: "ko_en" }, 0, new Set())).toBeNull();
  });

  it("이미 읽은 문제로 돌아오면 다시 읽지 않고, 안 읽은 문제는 읽는다", () => {
    const spoken = new Set([0, 1]);
    expect(autoSpeakText({ text: "apple", direction: "en_ko" }, 1, spoken)).toBeNull();
    expect(autoSpeakText({ text: "river", direction: "en_ko" }, 2, spoken)).toBe("river");
  });
});
