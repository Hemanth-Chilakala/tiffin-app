import { describe, expect, it, vi } from "vitest";
import { forgetStory, recordLink, savedStories, saveStory, storyLink, telHref, tokenFromHash, whatsappNumber } from "../../src/lib/client/links";
import { formatLog, median, type TurnLog } from "../../src/lib/client/test-log";

describe("links", () => {
  it("keeps tokens after # so they never reach the server", () => {
    const link = recordLink("https://tiffin.example", "abc", "tok123");
    expect(link).toBe("https://tiffin.example/record/abc#tok123");
    expect(new URL(link).search).toBe("");
    expect(storyLink("https://tiffin.example", "abc", "own")).toBe("https://tiffin.example/story/abc#own");
    expect(tokenFromHash("#tok123")).toBe("tok123");
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#abc%")).toBeNull();
  });

  it("ignores damaged saved links and keeps working when storage is full", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify([{ id: "a", ownerToken: "b" }]),
      setItem: () => { throw new Error("full"); },
    });
    try {
      expect(savedStories()).toEqual([]);
      saveStory({ id: "a", ownerToken: "b", elder: { te: "అమ్మ", roman: "Amma" }, savedAt: "2026-12-26" });
      forgetStory("a");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("builds call links from what the family types", () => {
    expect(whatsappNumber("98480 12345")).toBe("919848012345");
    expect(whatsappNumber("+91 98480-12345")).toBe("919848012345");
    expect(whatsappNumber("123")).toBeNull();
    expect(telHref("+91 98480 12345")).toBe("tel:+919848012345");
    expect(telHref("12")).toBeNull();
  });
});

describe("test log", () => {
  const turn = (n: number, ms: number | null, over: Partial<TurnLog> = {}): TurnLog => ({
    n, at: "18:00:00", releaseToShownMs: ms, serverMs: null, clipMs: 4000, mode: "Browser default", settings: "s",
    peak: 0.1, outcome: "question", heardTe: "", heardEn: "a\tb", questionRoman: "", questionEn: "", meaning: null, question: null, ...over,
  });

  it("takes the median of the sent turns", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("copies as tab-separated text with a summary and the tester's marks", () => {
    const text = formatLog([turn(1, 1800, { meaning: "right", question: "good" }), turn(2, 4200, { meaning: "wrong" }), turn(3, null, { outcome: "no_speech" })]);
    expect(text).toContain("median 3000 ms, within 4 s: 1/2");
    expect(text).toContain("meaning right 1, wrong 1, unmarked 1");
    const rows = text.split("\n").filter((l) => /^\d\t/.test(l));
    expect(rows).toHaveLength(3);
    expect(rows[0]!.split("\t")).toHaveLength(15);
  });
});
