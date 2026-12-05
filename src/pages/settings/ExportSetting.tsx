import { Panel } from "../../components/ui";

/**
 * 내 데이터 내려받기 (#86). 가족 전체의 단어장·시험 기록·공부 기록을 엑셀 파일 하나로 받습니다.
 * 기록 보관용이라 다시 올리기는 없습니다 (2026-12-05 결정).
 */
export default function ExportSetting() {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">내 데이터 내려받기</h2>
        <p className="mt-1 text-base text-slate-500">
          가족 전체의 단어장, 시험 기록, 공부 기록을 엑셀 파일 하나로 받아요. 기록을 따로 보관해 두는 용도예요.
        </p>
      </div>
      <Panel className="space-y-3">
        <ul className="list-disc space-y-1 pl-6 text-base text-slate-700">
          <li>단어장: 단어장, Day, 단어, 품사, 뜻</li>
          <li>시험 기록: 이름, 날짜, 점수, 커트라인, 통과, 틀린 단어</li>
          <li>공부 기록: 이름, 날짜, 단계, 범위, 단어 수</li>
        </ul>
        <a
          href="/api/export"
          download
          className="inline-flex min-h-14 w-full items-center justify-center rounded-2xl bg-indigo-600 px-6 text-lg font-semibold text-white hover:bg-indigo-700 sm:w-auto"
        >
          엑셀로 내려받기
        </a>
        <p className="text-sm text-slate-500">엑셀 파일은 다시 올릴 수 없어요. 아이패드에서는 '파일' 앱의 다운로드 폴더에 저장돼요.</p>
      </Panel>
    </section>
  );
}
