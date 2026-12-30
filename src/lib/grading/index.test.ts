import { describe, expect, it } from "vitest";
import { acceptedForms, gradeEnKo, gradeKoEn, gradeKoJa, gradeWord, isSenseCorrect, normalizeAnswer } from ".";

// 예시 단어는 직접 만든 짧은 예시입니다 (CLAUDE.md 6장).
const present = [
  { pos: "명사", meanings: ["선물", "현재"] },
  { pos: "형용사", meanings: ["출석한", "현재의"] },
];

describe("품사마다 뜻 하나 이상", () => {
  it("품사마다 뜻 하나씩만 써도 정답", () => {
    const grade = gradeEnKo(present, ["선물", "출석한"]);
    expect(grade.correct).toBe(true);
    expect(grade.senses.map((s) => s.correct)).toEqual([true, true]);
  });

  it("한 품사에 뜻이 여러 개면 그중 어느 것이든 정답", () => {
    expect(gradeEnKo(present, ["현재", "현재의"]).correct).toBe(true);
  });

  it("품사 두 개 중 하나만 쓰면 틀림, 어느 품사를 틀렸는지 알려 준다", () => {
    const grade = gradeEnKo(present, ["선물", ""]);
    expect(grade.correct).toBe(false);
    expect(grade.senses.map((s) => s.correct)).toEqual([true, false]);
    expect(grade.senses[1]).toMatchObject({ pos: "형용사", answer: "", meanings: ["출석한", "현재의"] });
  });

  it("다른 품사의 뜻을 쓰면 틀림", () => {
    expect(gradeEnKo(present, ["출석한", "선물"]).correct).toBe(false);
  });

  it("답 칸이 모자라면 빈 답으로 보고 틀림", () => {
    expect(gradeEnKo(present, ["선물"]).correct).toBe(false);
  });

  it("뜻이 없는 단어는 정답이 될 수 없다", () => {
    expect(gradeEnKo([], []).correct).toBe(false);
  });
});

describe("공백·쉼표·물결 무시", () => {
  const give = ["~에게 주다"];

  it("앞뒤·중간 공백을 더하거나 빼도 정답", () => {
    expect(isSenseCorrect("  ~에게   주다 ", give)).toBe(true);
    expect(isSenseCorrect("~에게주다", give)).toBe(true);
  });

  it("물결을 빼거나 전각 물결(～)로 써도 정답", () => {
    expect(isSenseCorrect("에게 주다", give)).toBe(true);
    expect(isSenseCorrect("～에게 주다", give)).toBe(true);
  });

  it("쉼표를 더해도 정답", () => {
    expect(isSenseCorrect("~에게, 주다", give)).toBe(true);
  });

  it("빈 답이나 무시하는 글자만 쓴 답은 틀림", () => {
    expect(isSenseCorrect("", give)).toBe(false);
    expect(isSenseCorrect(" ~ , ", give)).toBe(false);
  });
});

describe("괄호 부분은 써도 되고 생략해도 됨", () => {
  const give = ["(~을) 주다"];

  it("노션 예시: (~을) 주다 → ~을 주다, 주다 모두 정답", () => {
    expect(isSenseCorrect("~을 주다", give)).toBe(true);
    expect(isSenseCorrect("주다", give)).toBe(true);
  });

  it("괄호까지 그대로 써도 정답", () => {
    expect(isSenseCorrect("(~을) 주다", give)).toBe(true);
    expect(isSenseCorrect("을 주다", give)).toBe(true);
  });

  it("괄호 밖 글자를 빼면 틀림", () => {
    expect(isSenseCorrect("~을", give)).toBe(false);
  });

  it("괄호가 여러 개면 각각 써도 되고 빼도 된다", () => {
    const meaning = ["(~에게) (~을) 건네다"];
    for (const answer of ["건네다", "~에게 건네다", "~을 건네다", "~에게 ~을 건네다"]) {
      expect(isSenseCorrect(answer, meaning)).toBe(true);
    }
    expect(isSenseCorrect("~을 ~에게 건네다", meaning)).toBe(false);
  });

  it("뒤쪽 괄호와 전각 괄호도 같다", () => {
    expect(isSenseCorrect("빠른", ["빠른（속도가）"])).toBe(true);
    expect(isSenseCorrect("빠른 속도가", ["빠른（속도가）"])).toBe(true);
  });

  it("acceptedForms 는 정리한 모양을 돌려준다", () => {
    expect(new Set(acceptedForms("(~을) 주다"))).toEqual(new Set(["주다", "을주다"]));
  });
});

describe("어미 차이는 틀림", () => {
  it("~하다 / ~한 은 서로 틀림", () => {
    expect(isSenseCorrect("행복한", ["행복하다"])).toBe(false);
    expect(isSenseCorrect("행복하다", ["행복한"])).toBe(false);
  });

  it("틀려도 결과에 단어장 뜻을 그대로 돌려준다", () => {
    const grade = gradeEnKo([{ pos: "형용사", meanings: ["행복한"] }], ["행복하다"]);
    expect(grade.senses[0]).toEqual({ pos: "형용사", answer: "행복하다", correct: false, meanings: ["행복한"] });
  });
});

describe("단어장 뜻만 정답", () => {
  it("뜻이 비슷해도 단어장에 없는 말은 틀림", () => {
    expect(isSenseCorrect("기쁜", ["행복한"])).toBe(false);
    expect(isSenseCorrect("선물하다", ["선물"])).toBe(false);
  });

  it("뜻의 일부만 쓰면 틀림", () => {
    expect(isSenseCorrect("출석", ["출석한"])).toBe(false);
  });
});

describe("한 칸에 뜻을 여러 개 적으면", () => {
  it("적은 뜻이 모두 그 품사의 단어장 뜻이면 정답", () => {
    expect(isSenseCorrect("현재, 선물", ["선물", "현재"])).toBe(true);
    expect(isSenseCorrect("선물; 현재", ["선물", "현재"])).toBe(true);
  });

  it("하나라도 단어장에 없는 뜻이면 틀림", () => {
    expect(isSenseCorrect("선물, 사과", ["선물", "현재"])).toBe(false);
  });
});

describe("normalizeAnswer", () => {
  it("유니코드 모양이 달라도(NFD) 같은 글자로 본다", () => {
    expect(normalizeAnswer("주다".normalize("NFD"))).toBe("주다");
    expect(isSenseCorrect("주다".normalize("NFD"), ["(~을) 주다"])).toBe(true);
  });
});

describe("한→영 채점", () => {
  it("대소문자·앞뒤 공백은 무시", () => {
    expect(gradeKoEn("present", "  Present ")).toBe(true);
    expect(gradeKoEn("give up", "GIVE  UP")).toBe(true);
  });

  it("아이패드 둥근 따옴표도 같은 글자로 본다", () => {
    expect(gradeKoEn("don't", "don’t")).toBe(true);
  });

  it("철자가 다르거나 비어 있으면 틀림", () => {
    expect(gradeKoEn("present", "presant")).toBe(false);
    expect(gradeKoEn("present", "presents")).toBe(false);
    expect(gradeKoEn("present", "  ")).toBe(false);
  });
});

// #20 테스트 보강: 규칙 여러 개가 한 답에 겹칠 때
describe("규칙이 겹칠 때 (#20)", () => {
  const give = [{ pos: "동사", meanings: ["(~을) 주다", "제공하다"] }];

  it("한 칸에 뜻 여러 개 + 괄호 생략: 적은 뜻이 모두 단어장 뜻이면 정답", () => {
    expect(gradeEnKo(give, ["주다, 제공하다"]).correct).toBe(true);
    expect(gradeEnKo(give, ["~을 주다, 제공하다"]).correct).toBe(true);
    expect(gradeEnKo(give, ["(~을) 주다,제공하다"]).correct).toBe(true);
  });

  it("한 칸에 뜻 여러 개 중 어미가 다른 뜻이 하나라도 있으면 틀림", () => {
    expect(gradeEnKo(give, ["주다, 제공한"]).correct).toBe(false);
    expect(gradeEnKo(give, ["주는, 제공하다"]).correct).toBe(false);
  });

  it("세미콜론·전각 쉼표·모점으로 나눠 적어도 쉼표와 같다", () => {
    expect(isSenseCorrect("주다; 제공하다", give[0]!.meanings)).toBe(true);
    expect(isSenseCorrect("주다，제공하다", give[0]!.meanings)).toBe(true);
    expect(isSenseCorrect("주다、제공하다", give[0]!.meanings)).toBe(true);
    expect(isSenseCorrect("주다; 선물", give[0]!.meanings)).toBe(false);
  });

  it("같은 뜻을 두 번 적어도 정답", () => {
    expect(isSenseCorrect("주다, 주다", give[0]!.meanings)).toBe(true);
  });

  it("괄호 안에 쉼표가 있는 뜻도 괄호째 쓰거나 빼거나 모두 정답", () => {
    const meanings = ["(~에게, ~을) 주다"];
    expect(isSenseCorrect("주다", meanings)).toBe(true);
    expect(isSenseCorrect("~에게, ~을 주다", meanings)).toBe(true);
    expect(isSenseCorrect("(~에게, ~을) 주다", meanings)).toBe(true);
    expect(isSenseCorrect("에게", meanings)).toBe(false);
  });

  it("품사가 셋이면 셋 모두 맞혀야 정답, 틀린 품사만 알려 준다", () => {
    const light = [
      { pos: "명사", meanings: ["빛"] },
      { pos: "형용사", meanings: ["가벼운", "밝은"] },
      { pos: "동사", meanings: ["(불을) 켜다"] },
    ];
    expect(gradeEnKo(light, ["빛", "밝은", "켜다"]).correct).toBe(true);
    const grade = gradeEnKo(light, ["빛", "가볍다", "불을 켜다"]);
    expect(grade.correct).toBe(false);
    expect(grade.senses.map((s) => s.correct)).toEqual([true, false, true]);
  });

  it("같은 뜻이 두 품사에 있으면 각 칸에서 따로 정답", () => {
    const close = [
      { pos: "형용사", meanings: ["가까운"] },
      { pos: "부사", meanings: ["가까이", "가까운"] },
    ];
    expect(gradeEnKo(close, ["가까운", "가까운"]).correct).toBe(true);
    expect(gradeEnKo(close, ["가까이", "가까운"]).correct).toBe(false);
  });

  it("답 칸이 남아도 단어장 품사만 채점한다", () => {
    const grade = gradeEnKo(give, ["주다", "아무 말"]);
    expect(grade.correct).toBe(true);
    expect(grade.senses).toHaveLength(1);
  });
});

describe("뜻→일본어 (#110)", () => {
  it("히라가나로 쓰든 로마자로 치든 정답", () => {
    for (const answer of ["みず", "mizu", " MIZU ", "み ず", "ミズ"]) expect(gradeKoJa("みず", answer)).toBe(true);
    expect(gradeKoJa("みず", "みす")).toBe(false);
    expect(gradeKoJa("みず", "")).toBe(false);
    expect(gradeKoJa("みず", " ")).toBe(false);
  });

  it("긴 소리와 작은 글자는 적힌 대로 써야 정답", () => {
    expect(gradeKoJa("おとうさん", "otousan")).toBe(true);
    expect(gradeKoJa("おとうさん", "otosan")).toBe(false);
    expect(gradeKoJa("きって", "kitte")).toBe(true);
    expect(gradeKoJa("きって", "kite")).toBe(false);
    expect(gradeKoJa("きって", "きつて")).toBe(false);
  });

  it("가타카나 단어는 소리가 같으면 정답", () => {
    for (const answer of ["コーヒー", "こーひー", "ko-hi-"]) expect(gradeKoJa("コーヒー", answer)).toBe(true);
    expect(gradeKoJa("コーヒー", "kohi")).toBe(false);
  });

  it("인사말 두 개만 わ 로 써도 정답 (2026-12-30 대표 결정)", () => {
    for (const answer of ["こんにちは", "konnichiha", "konnichiwa", "こんにちわ"]) expect(gradeKoJa("こんにちは", answer)).toBe(true);
    for (const answer of ["konbanha", "konbanwa", "こんばんわ"]) expect(gradeKoJa("こんばんは", answer)).toBe(true);
    expect(gradeKoJa("はは", "はわ")).toBe(false);
  });

  it("영어 단어장은 로마자로 바꾸지 않고 예전 규칙으로 채점한다", () => {
    expect(gradeWord("mizu", "みず", "en")).toBe(false);
    expect(gradeWord("Hat", "hat", "en")).toBe(true);
    expect(gradeWord("みず", "mizu", "ja")).toBe(true);
  });
});
