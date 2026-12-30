import { useState } from "react";
import type { Language } from "../lib/language";
import { KANA_TABLE, kanaToRomaji } from "../lib/romaji";

// 일본어 단어를 영어 자판으로 치는 법 (#110).
// 문제를 푸는 동안에는 단어 옆에 보여 주지 않습니다. 뜻→일본어에서는 곧 정답이고,
// 일본어→뜻에서는 히라가나 대신 로마자만 읽게 되기 때문입니다 (2026-12-30 대표 확인).

/** 정답·목록의 단어 옆에 붙이는 "(mizu)". 영어 단어나 치는 법을 모르는 글자면 아무것도 보여 주지 않습니다. */
export function RomajiHint({ text, language, className = "text-base" }: { text: string; language: Language; className?: string }) {
  const romaji = language === "ja" ? kanaToRomaji(text) : null;
  if (romaji === null) return null;
  return (
    <span lang="en" className={`break-words font-normal text-slate-500 ${className}`}>
      {" "}
      ({romaji})
    </span>
  );
}

/** 표를 열어 두면 다음 문제에서도 열려 있습니다. */
let keepOpen = false;

/** 답 쓰는 칸 아래의 "로마자 표" 버튼과 표. 모든 글자가 나오는 표라 정답이 드러나지 않습니다. */
export function RomajiTable({ language }: { language: Language }) {
  const [open, setOpen] = useState(keepOpen);
  if (language !== "ja") return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        // 누를 때 입력칸의 키보드가 닫히지 않게 합니다.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          keepOpen = !open;
          setOpen(!open);
        }}
        className="min-h-11 rounded-xl px-3 text-base font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
      >
        {open ? "로마자 표 닫기" : "로마자 표"}
      </button>
      {open && (
        <div className="mt-2 max-h-80 space-y-4 overflow-y-auto rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <ul className="space-y-1 text-base text-slate-700">
            <li>
              작은 <b lang="ja">っ</b>: 다음 자음을 두 번 (<span lang="ja">きって</span> = kitte)
            </li>
            <li>
              <b lang="ja">ん</b>: n, 뒤에 모음이나 <span lang="ja">や·ゆ·よ</span> 가 오면 n' (<span lang="ja">ほんや</span> = hon'ya)
            </li>
            <li>
              긴 소리 <b lang="ja">ー</b>: - (<span lang="ja">コーヒー</span> = ko-hi-)
            </li>
          </ul>
          {KANA_TABLE.map(({ title, columns, kana }) => (
            <section key={title}>
              <h3 className="mb-1 text-base font-semibold text-slate-700">{title}</h3>
              <ul className={`grid gap-1 ${columns === 3 ? "grid-cols-3" : "grid-cols-5"}`}>
                {kana.map((k, i) =>
                  k === "" ? (
                    // oxlint-disable-next-line react/no-array-index-key
                    <li key={`blank-${i}`} aria-hidden="true" />
                  ) : (
                    <li key={k} className="rounded-lg bg-white py-1 text-center">
                      <span lang="ja" className="block text-xl font-bold text-slate-900">
                        {k}
                      </span>
                      <span className="block text-sm text-slate-600">{kanaToRomaji(k)}</span>
                    </li>
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
