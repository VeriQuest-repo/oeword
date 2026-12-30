import { describe, expect, it } from "vitest";
import { gradeKoJa } from "./grading";
import { convertTyping, finishKana, KANA_TABLE, kanaToRomaji, romajiToKana } from "./romaji";

/** 한 글자씩 칠 때 입력칸이 바뀌는 것과 같은 순서로 바꿉니다. */
function type(keys: string): string {
  let value = "";
  for (const key of keys) value = convertTyping(value + key, null).value;
  return finishKana(value);
}

describe("로마자 → 히라가나 (#110)", () => {
  it.each([
    ["mizu", "みず"],
    ["inu", "いぬ"],
    ["shi", "し"], ["si", "し"],
    ["chi", "ち"], ["ti", "ち"],
    ["tsu", "つ"], ["tu", "つ"],
    ["fu", "ふ"], ["hu", "ふ"],
    ["ji", "じ"], ["zi", "じ"],
    ["di", "ぢ"], ["du", "づ"], ["wo", "を"],
    ["kyaku", "きゃく"],
    ["ocha", "おちゃ"], ["otya", "おちゃ"],
    ["densha", "でんしゃ"], ["densya", "でんしゃ"],
    ["juu", "じゅう"], ["zyuu", "じゅう"], ["jyuu", "じゅう"],
    ["kitte", "きって"], ["matcha", "まっちゃ"], ["zasshi", "ざっし"], ["ippai", "いっぱい"],
    ["hon", "ほん"], ["honn", "ほん"],
    ["ringo", "りんご"], ["rinngo", "りんご"],
    ["onna", "おんな"], ["onnna", "おんな"],
    ["konnyaku", "こんにゃく"],
    ["hon'ya", "ほんや"], ["hon’ya", "ほんや"], ["kin'en", "きんえん"], ["kinen", "きねん"],
    ["konnichiwa", "こんにちわ"], ["konnichiha", "こんにちは"],
    ["otousan", "おとうさん"], ["otosan", "おとさん"],
    ["ko-hi-", "こーひー"],
    ["MIZU", "みず"], ["ｍｉｚｕ", "みず"],
  ])("%s → %s (한 번에 넣어도, 한 글자씩 쳐도 같다)", (romaji, kana) => {
    expect(finishKana(romaji)).toBe(kana);
    expect(type(romaji)).toBe(kana);
  });

  it("치는 도중의 자음은 그대로 보인다", () => {
    expect(romajiToKana("miz")).toBe("みz");
    expect(romajiToKana("hon")).toBe("ほn");
    expect(romajiToKana("kitt")).toBe("きっt");
    expect(romajiToKana("ny")).toBe("ny");
  });

  it("펜이나 일본어 키보드로 쓴 글자, 한글은 건드리지 않는다", () => {
    for (const text of ["みず", "コーヒー", "おはようございます", "가나다", "水", "が"]) {
      expect(romajiToKana(text)).toBe(text);
      expect(finishKana(text)).toBe(text);
    }
    expect(finishKana("みzu")).toBe("みず");
  });

  it("가운데를 고치면 커서 앞만 바꾸고 커서 자리를 지킨다", () => {
    expect(convertTyping("みzuです", 3)).toEqual({ value: "みずです", caret: 2 });
    expect(convertTyping("みず", 1)).toEqual({ value: "みず", caret: 1 });
  });
});

describe("치는 법 보여 주기 (#110)", () => {
  it.each([
    ["みず", "mizu"], ["しゃしん", "shashin"], ["おちゃ", "ocha"], ["つき", "tsuki"], ["ふゆ", "fuyu"],
    ["きって", "kitte"], ["まっちゃ", "matcha"], ["ざっし", "zasshi"], ["けっこん", "kekkon"],
    ["ほんや", "hon'ya"], ["きんえん", "kin'en"], ["おんな", "onna"], ["こんにゃく", "konnyaku"], ["ほん", "hon"],
    ["おとうさん", "otousan"], ["コーヒー", "ko-hi-"], ["はなぢ", "hanadi"], ["つづく", "tsuduku"],
    ["こんにちは", "konnichiwa"], ["こんばんは", "konbanwa"], ["ティー", "thi-"], ["おはよう ございます", "ohayou gozaimasu"],
  ])("%s → %s, 그대로 치면 정답이다", (kana, romaji) => {
    expect(kanaToRomaji(kana)).toBe(romaji);
    expect(gradeKoJa(kana, romaji)).toBe(true);
  });

  it("한자·영어·끝의 っ 처럼 치는 법을 알 수 없으면 보여 주지 않는다", () => {
    for (const word of ["水", "食べる", "Tシャツ", "あっ", ""]) expect(kanaToRomaji(word)).toBeNull();
  });

  it("로마자 표의 글자는 모두 표대로 치면 그 글자가 된다", () => {
    const kana = KANA_TABLE.flatMap((t) => t.kana).filter(Boolean);
    expect(kana).toHaveLength(45 + 25 + 33);
    for (const k of kana) expect(finishKana(kanaToRomaji(k)!)).toBe(k);
    for (const t of KANA_TABLE) expect(t.kana.length % t.columns).toBe(0);
  });
});
