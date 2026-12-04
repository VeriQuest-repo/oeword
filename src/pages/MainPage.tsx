import { useEffect, useState } from "react";
import { Logo, SubtleButton } from "../components/ui";
import { api } from "../api";
import type { MenuKey } from "../lib/permissions";
import type { SessionResponse } from "../lib/session";
import BooksPage from "./books/BooksPage";
import LessonCard from "./home/LessonCard";
import TodayTestCard from "./home/TodayTestCard";
import MakeTestPage from "./make/MakeTestPage";
import PaperCheckCard from "./home/PaperCheckCard";
import PaperCheckPage from "./paper/PaperCheckPage";
import RecordsPage from "./records/RecordsPage";
import PrintSheet from "./print/PrintSheet";
import SettingsPage from "./settings/SettingsPage";
import StudyPage from "./study/StudyPage";
import ReviewHomeCard from "./test/ReviewHomeCard";
import TestPage from "./test/TestPage";

type Ready = Extract<SessionResponse, { state: "ready" }>;

// 메뉴가 있는 화면. 단어장(#4~#6)·외우기(#7)·시험(#10)·설정의 학원 일정(#13)·시험 만들기(#14)·시험지 출력(#15)·종이 시험 체크(#16)·공부 기록(#17).
export default function MainPage({
  session,
  onChange,
}: {
  session: Ready;
  onChange: (session: SessionResponse) => void;
}) {
  const [current, setCurrent] = useState<MenuKey>("home");
  // 시험지 출력 화면 (#15). 열려 있으면 시험 만들기 대신 보여 줍니다.
  const [printTestId, setPrintTestId] = useState<number | null>(null);
  // 다른 화면에서 "결과 체크"·"결과 고치기"를 눌러 종이 시험 체크로 넘어갈 때 열 시험 (#16)
  const [paperTestId, setPaperTestId] = useState<number | null>(null);
  const checkPaper = (testId: number | null) => {
    setPrintTestId(null);
    setPaperTestId(testId);
    setCurrent("paper-check");
  };
  const item = session.menu.find((m) => m.key === current) ?? session.menu[0];

  // 다른 기기에서 관리 방식·구성원·가족 비밀번호를 바꿨을 수 있어서, 화면으로 돌아올 때 세션을 다시 확인합니다 (#18).
  // 바뀐 게 있을 때만 갈아 끼워, 하던 화면이 괜히 다시 그려지지 않게 합니다.
  useEffect(() => {
    function check() {
      if (document.visibilityState !== "visible") return;
      api
        .session()
        .then((next) => {
          if (sessionKey(next) !== sessionKey(session)) onChange(next);
        })
        .catch(() => {});
    }
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [session, onChange]);

  async function switchMember() {
    onChange(await api.chooseMember(null).catch(() => session));
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 print:block print:min-h-0 print:bg-white">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo className="text-2xl" />
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate text-base font-medium text-slate-700">{session.member.name}</span>
            <SubtleButton onClick={switchMember} className="shrink-0">
              구성원 바꾸기
            </SubtleButton>
          </div>
        </div>
        <nav aria-label="메뉴" className="mx-auto max-w-6xl overflow-x-auto px-2 sm:px-4">
          <ul className="flex gap-1">
            {session.menu.map((m) => (
              <li key={m.key}>
                <button
                  type="button"
                  aria-current={m.key === item?.key ? "page" : undefined}
                  onClick={() => {
                    setPrintTestId(null);
                    setCurrent(m.key);
                  }}
                  className={`min-h-12 whitespace-nowrap border-b-2 px-4 text-base font-medium ${
                    m.key === item?.key
                      ? "border-indigo-600 text-indigo-700"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {m.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 print:max-w-none print:p-0">
        {item?.key === "home" ? (
          <section>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">안녕하세요, {session.member.name}님</h1>
            <p className="mt-2 text-base text-slate-500">{session.family.name}</p>
            <div className="mt-6 space-y-4">
              <LessonCard
                member={session.member}
                students={session.members.filter((m) => m.role === "student")}
                canManage={session.canManage}
                onOpenSettings={() => setCurrent("settings")}
              />
              {session.canManage && (
                <PaperCheckCard
                  students={
                    session.member.role === "student"
                      ? [session.member]
                      : session.members.filter((m) => m.role === "student")
                  }
                  onOpen={() => checkPaper(null)}
                />
              )}
              {session.member.role === "student" && (
                <TodayTestCard studentId={session.member.id} onOpen={() => setCurrent("test")} />
              )}
              {session.member.role === "student" && (
                <ReviewHomeCard studentId={session.member.id} onOpen={() => setCurrent("self-test")} />
              )}
            </div>
          </section>
        ) : item?.key === "study" ? (
          <StudyPage member={session.member} members={session.members} />
        ) : item?.key === "test" || item?.key === "self-test" ? (
          <TestPage
            key={item.key}
            section={item.key === "test" ? "assigned" : "self"}
            member={session.member}
            members={session.members}
            onEditPaper={session.canManage ? (testId) => checkPaper(testId) : undefined}
          />
        ) : item?.key === "books" && session.canManage ? (
          <BooksPage />
        ) : item?.key === "make-test" && session.canManage && printTestId !== null ? (
          <PrintSheet testId={printTestId} members={session.members} onBack={() => setPrintTestId(null)} />
        ) : item?.key === "make-test" && session.canManage ? (
          <MakeTestPage
            members={session.members}
            onCheckPaper={(testId) => checkPaper(testId)}
            onPrint={(testId) => {
              setPrintTestId(testId);
              window.scrollTo({ top: 0 });
            }}
          />
        ) : item?.key === "paper-check" && session.canManage ? (
          <PaperCheckPage
            member={session.member}
            members={session.members}
            openTestId={paperTestId}
            onOpened={() => setPaperTestId(null)}
          />
        ) : item?.key === "records" ? (
          <RecordsPage
            member={session.member}
            members={session.members}
            onEditPaper={session.canManage ? (testId) => checkPaper(testId) : undefined}
          />
        ) : item?.key === "settings" && (session.canManage || session.member.role === "guardian") ? (
          <SettingsPage session={session} onSessionChange={onChange} />
        ) : (
          <section>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{item?.label}</h1>
            <p className="mt-6 rounded-2xl bg-white p-5 text-base text-slate-600 ring-1 ring-slate-200">
              준비 중이에요.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

/** 화면을 다시 그려야 할 만큼 세션이 바뀌었는지 비교하는 값 */
function sessionKey(session: SessionResponse): string {
  if (session.state !== "ready") return session.state;
  return JSON.stringify([session.member, session.members, session.manageMode, session.menu.map((m) => m.key)]);
}
