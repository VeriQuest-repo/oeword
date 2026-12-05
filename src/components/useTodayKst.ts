// 한국 날짜 '오늘' (#82). 화면을 켜 둔 채 날이 바뀌어도 따라 바뀝니다.
//
// 화면에 돌아올 때(탭 전환, 패드 잠금 해제)와 1분마다 다시 계산합니다.
// 버튼을 누를 때처럼 바로 확인해야 하면 돌려준 check() 를 부릅니다.
import { useCallback, useEffect, useState } from "react";
import { todayKst } from "../lib/schedule";

export function useTodayKst(): [today: string, check: () => string] {
  const [today, setToday] = useState(() => todayKst(new Date()));
  const check = useCallback(() => {
    const now = todayKst(new Date());
    setToday(now);
    return now;
  }, []);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    const timer = setInterval(check, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      clearInterval(timer);
    };
  }, [check]);
  return [today, check];
}
