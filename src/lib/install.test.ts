import { describe, expect, it } from "vitest";
import { installGuide, isAppleMobile } from "./install";

const IPAD_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const GALAXY_TAB_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SAMSUNG_INTERNET =
  "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36";

describe("isAppleMobile", () => {
  it("아이패드는 Mac처럼 보여도 터치가 되면 아이패드로 봅니다", () => {
    expect(isAppleMobile(IPAD_SAFARI, 5)).toBe(true);
    expect(isAppleMobile(IPAD_SAFARI, 0)).toBe(false);
    expect(isAppleMobile(IPHONE, 5)).toBe(true);
    expect(isAppleMobile(GALAXY_TAB_CHROME, 10)).toBe(false);
  });
});

describe("installGuide", () => {
  it("홈 화면 앱으로 열려 있으면 설치 안내를 하지 않습니다", () => {
    expect(installGuide({ standalone: true, canPrompt: true, userAgent: GALAXY_TAB_CHROME, maxTouchPoints: 10 })).toBe(
      "installed",
    );
  });
  it("크롬이 설치 창을 줄 수 있으면 앱 설치 버튼", () => {
    expect(installGuide({ standalone: false, canPrompt: true, userAgent: GALAXY_TAB_CHROME, maxTouchPoints: 10 })).toBe(
      "button",
    );
  });
  it("아이패드·아이폰 사파리는 공유 → 홈 화면에 추가 안내", () => {
    expect(installGuide({ standalone: false, canPrompt: false, userAgent: IPAD_SAFARI, maxTouchPoints: 5 })).toBe("ios");
    expect(installGuide({ standalone: false, canPrompt: false, userAgent: IPHONE, maxTouchPoints: 5 })).toBe("ios");
  });
  it("설치 창을 줄 수 없는 브라우저는 메뉴 안내", () => {
    expect(installGuide({ standalone: false, canPrompt: false, userAgent: SAMSUNG_INTERNET, maxTouchPoints: 10 })).toBe(
      "menu",
    );
    expect(installGuide({ standalone: false, canPrompt: false, userAgent: GALAXY_TAB_CHROME, maxTouchPoints: 10 })).toBe(
      "menu",
    );
  });
});
