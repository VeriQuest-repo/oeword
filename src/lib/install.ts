// 홈 화면 설치 (#19): 기기·브라우저에 따라 설정 화면에서 어떤 안내를 보여 줄지 정합니다.
//
// - 크롬(갤럭시)은 설치 창을 띄울 수 있는 이벤트(beforeinstallprompt)를 주므로 "앱 설치" 버튼을 보여 줍니다.
// - 사파리(아이패드·아이폰)는 그런 이벤트가 없어 "공유 → 홈 화면에 추가"를 안내합니다.
// - 그 밖(삼성 인터넷, 이미 설치한 크롬 등)은 브라우저 메뉴에서 '홈 화면에 추가'를 안내합니다.

export type InstallGuide =
  /** 이미 홈 화면 앱으로 열려 있음 */
  | "installed"
  /** "앱 설치" 버튼으로 바로 설치 */
  | "button"
  /** 사파리: 공유 → 홈 화면에 추가 */
  | "ios"
  /** 브라우저 메뉴에서 홈 화면에 추가 */
  | "menu";

export interface InstallEnv {
  /** 홈 화면 앱(standalone)으로 열렸는지 */
  standalone: boolean;
  /** 설치 창을 띄울 수 있는지 (beforeinstallprompt 를 받아 둠) */
  canPrompt: boolean;
  userAgent: string;
  /** navigator.maxTouchPoints: 아이패드는 Mac처럼 보여서 터치 지원으로 구별합니다 */
  maxTouchPoints: number;
}

/** 아이폰·아이패드인지. iPadOS 13부터는 사파리가 Mac으로 알려 주므로 "Macintosh + 터치"도 아이패드로 봅니다. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export function installGuide(env: InstallEnv): InstallGuide {
  if (env.standalone) return "installed";
  if (env.canPrompt) return "button";
  if (isAppleMobile(env.userAgent, env.maxTouchPoints)) return "ios";
  return "menu";
}
