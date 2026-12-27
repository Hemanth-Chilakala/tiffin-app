import { describe, expect, it } from "vitest";
import { teluguName } from "../../src/lib/client/telugu-name";

describe("a name typed in English letters", () => {
  it("knows the usual family words, however they are spelled", () => {
    for (const [roman, te] of [["Ammamma", "అమ్మమ్మ"], ["Tatayya", "తాతయ్య"], ["Pedda nanna", "పెద్దనాన్న"], ["Naanna", "నాన్న"], ["Babai", "బాబాయ్"], ["athamma", "అత్తమ్మ"]])
      expect(teluguName(roman!)).toBe(te);
  });
  it("spells other names by sound", () => {
    expect(teluguName("Lakshmi")).toBe("లక్ష్మి");
    expect(teluguName("Raamu")).toBe("రాము");
    expect(teluguName("Kamala")).toBe("కమల");
    expect(teluguName("Ganga amma")).toBe("గంగ అమ్మ");
    expect(teluguName("Peddhamma")).toBe("పెద్దమ్మ");
    expect(teluguName("Ramesh")).toBe("రమేష్");
    expect(teluguName("Hema")).toBe("హేమ");
    expect(teluguName("Gopi")).toBe("గోపి");
    expect(teluguName("Venkat")).toBe("వెంకట్");
    expect(teluguName("Reddy")).toMatch(/^రెడ్డ/u);
  });
  it("gives nothing for text with no letters", () => {
    expect(teluguName(" 123 ")).toBe("");
  });
});
