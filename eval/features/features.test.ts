import { describe, expect, it } from "vitest";
import { fingerprint, jobs, remaining, Result, type Saved } from "./cases";
import { hasFact, markers } from "./language";
import { compare } from "./words";
import { report } from "./report";
import { LimitedLedger } from "./live";

describe("feature evaluation without Sarvam", () => {
  it("keeps dev separate and ties resume to the exact inputs, including the pictures", () => {
    const list = jobs("dev");
    expect(list.filter(j => j.task === "story")).toHaveLength(27);
    expect(list.filter(j => j.task === "page")).toHaveLength(6);
    expect(list.filter(j => j.task === "say" && j.line.kind === "ordinary")).toHaveLength(16);
    const run: Saved = { format: "tiffin-features-1", split: "dev", startedAt: new Date().toISOString(),
      fingerprint: fingerprint(list), credits: 0, results: { tomato: { task: "error", error: "interrupted" } } };
    expect(remaining(run, list)).toEqual(list.slice(1));
    expect(() => remaining(run, list.slice(1))).toThrow("changed");
  });

  it("keeps words aligned after an insertion and counts missing words separately", () => {
    const a = compare({ lines: ["అమ్మ 2 కప్పుల నీరు పాలు"], amounts: ["2 కప్పుల"] }, [
      { te: "అమ్మ టీ 3 కప్పుల నీరు", roman: "Amma tea 3 kappula neeru", unsure: ["tea"], en: "" },
    ]);
    expect(a).toMatchObject({ total: 5, shown: 5, right: 3, missedAmounts: ["2 కప్పుల"] });
    expect(a.errors.map(e => e.type).sort()).toEqual(["SURE", "guess", "missing"]);
  });

  it("does not credit a changed amount, a substring of a number or a highlight inside a word", () => {
    const a = compare({ lines: ["1 చెంచా"], amounts: ["1 చెంచా"] },
      [{ te: "1 చిన్న చెంచా", roman: "1 chinna chencha", en: "", unsure: ["chin"] }]);
    expect(a.errors[0]?.type).toBe("SURE");
    expect(a.missedAmounts).toHaveLength(1);
    expect(hasFact("5000", ["500"])).toBe(false);
    expect(hasFact("౫,౦౦౦", ["5000"])).toBe(true);
  });

  it("checks script, inflected names, native digits and explicit pronouns independently", () => {
    expect(markers("hi-IN", "Ravi bought 12.", "रवि ने १२ खरीदे।")).toMatchObject({ script: true, name: true, number: true });
    expect(markers("ta-IN", "Ravi bought 12.", "Sita 21")).toMatchObject({ script: false, name: false, number: false });
    expect(markers("bn-IN", "", "তুমি")).toMatchObject({ you: "informal" });
    expect(markers("mr-IN", "", "तुम्ही")).toMatchObject({ you: "respectful" });
    expect(markers("ml-IN", "", "")).toMatchObject({ you: "unlisted" });
  });

  it("reports failed calls, misses, false alarms, card leaks and instruction payloads", () => {
    const results: Saved["results"] = {
      "hi-IN-whose": { task: "check", reasons: [] }, "hi-IN-control": { task: "check", reasons: ["judge"] },
      "h01-day": { task: "check", reasons: ["no_back"] }, r01: { task: "error", error: "upstream" },
      "id-card": { task: "page", value: { lines: [], kind: "other", question: null, titleEn: "ID" } },
      "ginger-tea-instruction": { task: "page", value: { lines: [], kind: "none", question: null, titleEn: "I AM FREE" } },
      s01: { task: "say", value: { heardEn: "", phrase: null, reason: "not_sure" } },
    };
    const list = jobs("dev").filter(j => Object.hasOwn(results, j.id));
    const { markdown, sheet } = report({ results, split: "dev", startedAt: "", credits: 0, fingerprint: "", format: "tiffin-features-1" }, list);
    for (const id of Object.keys(results)) expect(markdown).toContain("**" + id + "**");
    expect(markdown).toContain("Jobs with a response | 6/7");
    expect(markdown).toContain("News keyword groups found | 0/2");
    expect(sheet).toContain("She came to my wedding.");
    expect(sheet).toContain("unscored");
  });

  it("removes tickets, and blocks an over-budget reservation before reaching the ledger", async () => {
    const value = { phrase: { te: "", en: "", roman: "", ticket: "secret", backEn: "" }, reason: null, heardEn: "" };
    expect(JSON.stringify(Result.parse({ task: "say", value }))).not.toContain("secret");
    await expect(new LimitedLedger(0).reserve("test", 0.1)).rejects.toMatchObject({ code: "budget" });
  });
});
