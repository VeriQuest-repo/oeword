import { describe, expect, it } from "vitest";
import { isNewerBuild } from "./build";

describe("isNewerBuild", () => {
  it("서버 버전이 화면과 다를 때만 새 버전으로 봅니다", () => {
    expect(isNewerBuild("20261205T0100", "20261202T0500")).toBe(true);
    expect(isNewerBuild("20261205T0100", "20261205T0100")).toBe(false);
  });
  it("헤더가 없으면 모른다고 봅니다", () => {
    expect(isNewerBuild(null, "20261202T0500")).toBe(false);
    expect(isNewerBuild("", "20261202T0500")).toBe(false);
  });
});
