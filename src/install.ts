import { useEffect, useState } from "react";
import { type InstallGuide, installGuide } from "./lib/install";

// 홈 화면 설치 (#19). 크롬은 화면을 처음 열 때 한 번 beforeinstallprompt 를 보내므로,
// 설정 화면을 열기 전에 놓치지 않게 앱 시작 때(main.tsx) listenInstallPrompt() 로 받아 둡니다.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function listenInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (e) => {
    // 크롬이 스스로 띄우는 설치 알림 대신 설정 화면의 "앱 설치" 버튼으로 띄웁니다.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    justInstalled = true;
    notify();
  });
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function currentGuide(): InstallGuide {
  return installGuide({
    standalone: isStandalone(),
    canPrompt: deferred !== null,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

/** 설정 화면의 설치 칸이 씁니다. installed: 방금 이 화면에서 설치를 마쳤는지 */
export function useInstall(): { guide: InstallGuide; installed: boolean; install: () => Promise<void> } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  async function install() {
    const event = deferred;
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    // 설치 창은 한 번만 쓸 수 있습니다. 취소하면 크롬이 다음에 다시 보내 줄 때까지 메뉴 안내로 바뀝니다.
    deferred = null;
    if (outcome === "accepted") justInstalled = true;
    notify();
  }

  return { guide: currentGuide(), installed: justInstalled, install };
}
