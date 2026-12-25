import { useEffect, useRef } from "react";
import { autoSpeakText } from "../lib/speech";
import type { StudyItem } from "../lib/study";

// 영단어 발음 (#50, #104). 브라우저에 들어 있는 음성 읽기(Web Speech API)를 써서
// 외부 서비스·키·비용 없이 읽습니다. 목소리는 기기에 들어 있는 영어 음성이라 기기마다 조금 다릅니다.

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

function englishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === "en-US") ?? voices.find((v) => v.lang.startsWith("en"));
}

export function speakEnglish(text: string) {
  if (!canSpeak()) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  const voice = englishVoice();
  if (voice) utterance.voice = voice;
  // 앞에서 읽던 것이 있으면 멈추고 새로 읽습니다 (여러 번 눌러도 겹치지 않게).
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/**
 * 아이패드·아이폰 사파리는 누름 동작 안에서 음성 읽기를 한 번 시작해야 그 뒤로 자동 재생을 허용합니다.
 * 시작 버튼은 단어를 불러온 뒤에 화면을 바꿔 그때는 이미 누름 동작이 끝나 있으므로,
 * 외우기·시험 화면에서 처음 누르는 순간 소리 없는 읽기를 한 번 해 둡니다.
 */
export function useUnlockSpeech() {
  useEffect(() => {
    if (!canSpeak()) return;
    const unlock = () => {
      const silent = new SpeechSynthesisUtterance("");
      silent.volume = 0;
      window.speechSynthesis.speak(silent);
    };
    document.addEventListener("click", unlock, { capture: true, once: true });
    return () => document.removeEventListener("click", unlock, { capture: true });
  }, []);
}

/** 영단어→뜻 문제가 처음 나올 때 발음을 한 번 읽고, 화면을 나가면 멈춥니다. */
export function useAutoSpeak(item: StudyItem, index: number) {
  const spoken = useRef(new Set<number>());

  useEffect(() => {
    const text = autoSpeakText(item, index, spoken.current);
    if (text !== null) {
      spoken.current.add(index);
      speakEnglish(text);
    } else if (canSpeak()) {
      // 읽지 않는 문제로 넘어오면 앞 문제의 소리가 남지 않게 합니다.
      window.speechSynthesis.cancel();
    }
    // 답을 쓰는 동안 다시 그려져도 읽지 않게, 문제가 바뀔 때만 봅니다.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    const seen = spoken.current;
    return () => {
      seen.clear();
      if (canSpeak()) window.speechSynthesis.cancel();
    };
  }, []);
}
