// 로마자 → 히라가나 (#110). 영어 자판으로 mizu 를 치면 みず 로 바꿉니다. 화면 입력칸과 채점이 함께 씁니다.
//
// 영어 알파벳만 바꾸고 나머지 글자는 그대로 둡니다. 펜 글씨나 일본어 키보드로 쓴 히라가나는 손대지 않습니다.

const VOWELS = ["a", "i", "u", "e", "o"];

/** 자음마다 a·i·u·e·o 순서의 글자. 빈칸("")은 쓰지 않는 소리입니다. */
const ROWS: Record<string, string> = {
  "": "あ い う え お",
  k: "か き く け こ",
  g: "が ぎ ぐ げ ご",
  s: "さ し す せ そ",
  z: "ざ じ ず ぜ ぞ",
  t: "た ち つ て と",
  d: "だ ぢ づ で ど",
  n: "な に ぬ ね の",
  h: "は ひ ふ へ ほ",
  b: "ば び ぶ べ ぼ",
  p: "ぱ ぴ ぷ ぺ ぽ",
  m: "ま み む め も",
  y: "や - ゆ いぇ よ",
  r: "ら り る れ ろ",
  w: "わ うぃ う うぇ を",
  f: "ふぁ ふぃ ふ ふぇ ふぉ",
  v: "ゔぁ ゔぃ ゔ ゔぇ ゔぉ",
  j: "じゃ じ じゅ じぇ じょ",
  sh: "しゃ し しゅ しぇ しょ",
  ch: "ちゃ ち ちゅ ちぇ ちょ",
  ts: "つぁ つぃ つ つぇ つぉ",
  th: "- てぃ - - -",
  dh: "- でぃ - - -",
  // 작은 글자를 따로 칠 때
  x: "ぁ ぃ ぅ ぇ ぉ",
  xy: "ゃ - ゅ - ょ",
  xt: "- - っ - -",
  xts: "- - っ - -",
};

/** 요음: 자음 + y + a·u·e·o (kya → きゃ) */
const Y_ROWS: Record<string, string> = {
  k: "き", g: "ぎ", s: "し", z: "じ", j: "じ", t: "ち", c: "ち", d: "ぢ", n: "に", h: "ひ", b: "び", p: "ぴ", m: "み", r: "り",
};

const KANA = new Map<string, string>();
for (const [head, row] of Object.entries(ROWS)) {
  row.split(" ").forEach((kana, i) => {
    if (kana !== "-") KANA.set(head + VOWELS[i]!, kana);
  });
}
for (const [head, kana] of Object.entries(Y_ROWS)) {
  for (const [vowel, small] of [["a", "ゃ"], ["u", "ゅ"], ["e", "ぇ"], ["o", "ょ"]]) KANA.set(`${head}y${vowel}`, kana + small);
}
const LONGEST = Math.max(...[...KANA.keys()].map((k) => k.length));

/**
 * 치는 도중의 글자를 히라가나로 바꿉니다. 아직 글자가 안 된 자음은 그대로 둡니다 (mizu 를 치는 중: "みz").
 * - ん: 뒤에 자음·띄어쓰기가 오면 n 하나로 됩니다. nn 도 ん 이고, 모음이나 y 앞에서는 n' 로 씁니다 (hon'ya → ほんや).
 * - っ: 자음을 두 번 칩니다 (kitte → きって, matcha → まっちゃ).
 */
export function romajiToKana(text: string): string {
  // 전각 알파벳과 둥근 따옴표도 같은 글자로 봅니다.
  const source = text
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[A-Z]/g, (c) => c.toLowerCase())
    .replace(/n[‘’]/g, "n'");
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];
    let matched = false;
    for (let size = Math.min(LONGEST, source.length - i); size > 0; size--) {
      const kana = KANA.get(source.slice(i, i + size));
      if (kana === undefined) continue;
      out += kana;
      i += size;
      matched = true;
      break;
    }
    if (matched) continue;
    if (ch === "n" && next !== undefined && next !== "y") {
      // 이미 ん 이 있으면(nn 의 두 번째 n) 또 넣지 않습니다.
      if (!out.endsWith("ん")) out += "ん";
      i += next === "'" ? 2 : 1;
    } else if (/[a-z]/.test(ch) && (ch === next || (ch === "t" && source.startsWith("ch", i + 1)))) {
      out += "っ";
      i += 1;
    } else if (/[-‐–—―−]/.test(ch) && /[ぁ-ゖァ-ヶ]$/.test(out)) {
      out += "ー";
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** 다 쓴 답을 히라가나로 마무리합니다. 끝에 남은 n 은 ん 입니다 (hon → ほん). */
export function finishKana(text: string): string {
  return romajiToKana(text.trimEnd()).replace(/ん?n$/, "ん");
}

/**
 * 입력칸에서 쓰는 변환: 커서 앞만 바꾸고 커서 자리를 함께 돌려줍니다.
 * 가운데를 고칠 때 커서가 맨 끝으로 튀지 않게 합니다.
 */
export function convertTyping(value: string, caret: number | null): { value: string; caret: number } {
  const at = caret ?? value.length;
  const before = romajiToKana(value.slice(0, at));
  return { value: before + value.slice(at), caret: before.length };
}

/** 치는 법으로 보여 줄 로마자. 여러 방법이 있으면 소리에 가까운 것을 씁니다 (し = shi). */
const SPELLING = new Map<string, string>();
for (const [romaji, kana] of KANA) if (!SPELLING.has(kana) && !romaji.startsWith("x")) SPELLING.set(kana, romaji);
const PREFERRED: Record<string, string> = {
  う: "u", し: "shi", ち: "chi", つ: "tsu", ふ: "fu", じ: "ji",
  しゃ: "sha", しゅ: "shu", しぇ: "she", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちぇ: "che", ちょ: "cho",
  じゃ: "ja", じゅ: "ju", じぇ: "je", じょ: "jo",
  ぁ: "xa", ぃ: "xi", ぅ: "xu", ぇ: "xe", ぉ: "xo", ゃ: "xya", ゅ: "xyu", ょ: "xyo",
};
for (const [kana, romaji] of Object.entries(PREFERRED)) SPELLING.set(kana, romaji);

/**
 * 단어를 영어 자판으로 치는 법 (みず → mizu). 띄어쓰기와 괄호 같은 기호는 그대로 둡니다.
 * 한자처럼 치는 법을 알 수 없는 글자가 있으면 null 입니다 (틀린 치는 법을 보여 주지 않게).
 */
export function kanaToRomaji(word: string): string | null {
  const text = word.normalize("NFKC").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  // は 를 '와'로 읽는 인사말은 소리 나는 대로 보여 줍니다. 채점도 이 답을 받습니다.
  if (text === "こんにちは" || text === "こんばんは") return `${kanaToRomaji(text.slice(0, -1))}wa`;
  let out = "";
  let doubled = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    const pair = SPELLING.get(text.slice(i, i + 2));
    const romaji = (text.length > i + 1 ? pair : undefined) ?? SPELLING.get(ch);
    if (ch === "っ") {
      if (doubled) return null;
      doubled = true;
      i += 1;
      continue;
    }
    if (doubled && (romaji === undefined || !/^[^aiueon]/.test(romaji))) return null;
    if (ch === "ん") {
      const next = SPELLING.get(text.slice(i + 1, i + 2)) ?? "";
      out += /^[aiueoy]/.test(next) ? "n'" : "n";
      i += 1;
    } else if (ch === "ー") {
      out += "-";
      i += 1;
    } else if (romaji !== undefined) {
      out += (doubled ? (romaji.startsWith("ch") ? "t" : romaji[0]) : "") + romaji;
      doubled = false;
      i += text.length > i + 1 && pair !== undefined ? 2 : 1;
    } else if (/[\p{L}\p{N}]/u.test(ch)) {
      return null;
    } else {
      out += ch;
      i += 1;
    }
  }
  return doubled || out === "" ? null : out;
}

/** 로마자 표에 보여 줄 글자. 빈칸은 "" 입니다. */
export const KANA_TABLE: { title: string; columns: number; kana: string[] }[] = [
  {
    title: "기본 글자",
    columns: 5,
    kana: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもや ゆ よらりるれろわ   を".split("").map((c) => c.trim()),
  },
  { title: "점이 붙은 글자", columns: 5, kana: "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ".split("") },
  {
    title: "작은 ゃ·ゅ·ょ 가 붙은 글자",
    columns: 3,
    kana: "きぎしじちにひびぴみり".split("").flatMap((c) => ["ゃ", "ゅ", "ょ"].map((small) => c + small)),
  },
];
