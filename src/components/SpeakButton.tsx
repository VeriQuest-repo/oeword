import type { Language } from "../lib/language";
import { canSpeak, speakWord } from "./useSpeech";

/** 스피커 버튼. 음성 읽기를 지원하지 않는 브라우저에서는 보이지 않습니다. */
export function SpeakButton({ text, language, small = false, className = "" }: { text: string; language: Language | undefined; small?: boolean; className?: string }) {
  if (!canSpeak()) return null;
  return (
    <button
      type="button"
      onClick={() => speakWord(text, language)}
      aria-label={`${text} 발음 듣기`}
      title="발음 듣기"
      className={`inline-flex ${small ? "size-11" : "size-14"} shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100 hover:bg-indigo-100 active:bg-indigo-200 ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={small ? "size-6" : "size-7"} aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </svg>
    </button>
  );
}
