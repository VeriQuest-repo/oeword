// 단어장 언어 (#109): 영어·일본어마다 다른 문구와 발음 언어를 한곳에 모읍니다. 화면과 서버가 함께 씁니다.
//
// 방향 값 en_ko·ko_en 은 처음에 영어만 있을 때 정한 이름입니다.
// 일본어 단어장에서도 en_ko 는 '단어 보고 뜻', ko_en 은 '뜻 보고 단어'로 그대로 씁니다.

export const LANGUAGES = ["en", "ja"] as const;
export type Language = (typeof LANGUAGES)[number];

type Direction = "en_ko" | "ko_en" | "mixed";

export interface LanguageText {
  /** 언어 이름 */
  name: string;
  /** 외우는 단어를 부르는 말 */
  word: string;
  /** 방향 이름에 쓰는 한 글자 */
  short: string;
  /** 뜻→단어 문제의 첫 글자 힌트 이름 */
  firstLetter: string;
  /** 발음을 읽을 언어 */
  speech: string;
  /** 단어 입력칸 예시 */
  example: string;
  /** 엑셀 붙여넣기 예시 (탭으로 나눈 단어·품사·뜻) */
  pasteExample: string;
}

const TEXT: Record<Language, LanguageText> = {
  en: {
    name: "영어",
    word: "영단어",
    short: "영",
    firstLetter: "첫 알파벳",
    speech: "en-US",
    example: "present",
    pasteExample: "present\t명사\t선물, 현재\npresent\t형용사\t출석한, 현재의\ngive\t동사\t(~을) 주다",
  },
  ja: {
    name: "일본어",
    word: "일본어",
    short: "일",
    firstLetter: "첫 글자",
    speech: "ja-JP",
    example: "みず",
    pasteExample: "みず\t명사\t물\nたべる\t동사\t먹다\nおおきい\t형용사\t크다, 큰",
  },
};

/** 언어별 문구. 언어를 모르면(예전 화면이 기기에 남겨 둔 시험 등) 영어로 봅니다. */
export function languageText(language: Language | undefined): LanguageText {
  return TEXT[language ?? "en"];
}

export function isLanguage(value: unknown): value is Language {
  return (LANGUAGES as readonly unknown[]).includes(value);
}

/** 방향 이름. 예: "영→한", "한→일", "섞기" */
export function directionLabel(direction: Direction, language: Language | undefined): string {
  const { short } = languageText(language);
  if (direction === "mixed") return "섞기";
  return direction === "en_ko" ? `${short}→한` : `한→${short}`;
}

/** 방향 설명. 예: "영단어 보고 뜻 쓰기" */
export function directionHint(direction: Direction, language: Language | undefined): string {
  const { word } = languageText(language);
  if (direction === "mixed") return "반반 섞어서";
  return direction === "en_ko" ? `${word} 보고 뜻 쓰기` : `뜻 보고 ${word} 쓰기`;
}

/** 첫 글자 힌트 고르기 문구. 예: "한→영 문제에 첫 알파벳 보여 주기" */
export function hintLabel(language: Language | undefined): string {
  return `${directionLabel("ko_en", language)} 문제에 ${languageText(language).firstLetter} 보여 주기`;
}

/** 시험·외우기 범위(Day 들)의 언어. 시험은 단어장 한 권이나 한 언어로만 만들므로 첫 Day 를 따릅니다. */
export function languageOfDays(days: readonly { language: Language }[]): Language {
  return days[0]?.language ?? "en";
}
