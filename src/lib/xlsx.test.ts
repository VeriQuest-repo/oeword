import { describe, expect, it } from "vitest";
import { buildXlsx, columnName, crc32, safeSheetName, zipStored } from "./xlsx";

const decoder = new TextDecoder();

/** 테스트용: 압축하지 않은 zip 의 중앙 디렉터리를 읽어 파일 이름 → 내용을 돌려줍니다. */
function readZip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    const start = offset + 30 + view.getUint16(offset + 26, true);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    files.set(name, decoder.decode(data));
    at += 46 + nameLength;
  }
  return files;
}

describe("엑셀 파일 만들기 (#86)", () => {
  it("CRC-32 는 표준 값과 같다", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("열 이름: A … Z, AA", () => {
    expect([0, 25, 26, 27, 51, 52].map(columnName)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA"]);
  });

  it("시트 이름에 쓸 수 없는 글자는 바꾸고 31자로 자른다", () => {
    expect(safeSheetName("시험/기록?")).toBe("시험 기록");
    expect(safeSheetName("x".repeat(40))).toHaveLength(31);
    expect(safeSheetName("  ")).toBe("Sheet");
  });

  it("zip 안에 엑셀이 읽는 파일들이 들어가고 CRC 가 맞는다", () => {
    const files = readZip(buildXlsx([{ name: "단어장", rows: [["단어", "뜻"], ["give", "(~을) 주다"]] }, { name: "빈 시트", rows: [["이름"]] }]));
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="단어장" sheetId="1" r:id="rId1"/>');
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="빈 시트" sheetId="2" r:id="rId2"/>');
  });

  it("글자는 이스케이프하고, 숫자는 숫자 셀, 빈 칸은 건너뛰고, 첫 줄은 굵게", () => {
    const xml = readZip(buildXlsx([{ name: "a", rows: [["이름", "점수"], ["<A&B>", 80], [null, ""]] }])).get("xl/worksheets/sheet1.xml")!;
    expect(xml).toContain('<c r="A1" t="inlineStr" s="1"><is><t>이름</t></is></c>');
    expect(xml).toContain('<c r="A2" t="inlineStr"><is><t>&lt;A&amp;B&gt;</t></is></c>');
    expect(xml).toContain('<c r="B2"><v>80</v></c>');
    expect(xml).toContain('<row r="3"></row>');
    expect(xml).toContain('state="frozen"');
  });

  it("같은 이름의 시트는 번호를 붙여 겹치지 않게 한다", () => {
    const workbook = readZip(buildXlsx([{ name: "기록", rows: [] }, { name: "기록", rows: [] }])).get("xl/workbook.xml")!;
    expect(workbook).toContain('name="기록"');
    expect(workbook).toContain('name="기록 (2)"');
  });

  it("빈 zip 도 만들 수 있다", () => {
    expect(readZip(zipStored([])).size).toBe(0);
  });
});
