import { describe, expect, it } from "vitest";
import { FAMILY_LANGUAGES, FAMILY_WORDS } from "../../src/content/family";
import { callReducer, initialCall, type CallState } from "../../src/lib/client/call-machine";
import { FamilyLanguage } from "../../src/lib/contracts";
import { familyLink } from "../../src/lib/client/links";
import { markUnsure } from "../../src/lib/client/photo";

const phrase = { te: "నాకు కొత్త ఉద్యోగం వచ్చింది", roman: "Naaku kotta udyogam vachchindi", en: "I got a new job", ticket: "t" };

describe("saying something of your own in a call", () => {
  const you: CallState = { ...initialCall, phase: "you", suggestion: { ...phrase, te: "ఏం వండారు?" }, problem: "old" };

  it("takes the place of the suggestion on your turn", () => {
    expect(callReducer(you, { type: "own", suggestion: phrase })).toMatchObject({ phase: "you", suggestion: phrase, problem: null });
  });

  it("is ignored once the turn has moved on", () => {
    for (const phase of ["her", "sending", "recording", "over"] as const) {
      const s = { ...you, phase };
      expect(callReducer(s, { type: "own", suggestion: phrase })).toBe(s);
    }
  });
});

describe("marking words that were hard to read", () => {
  const shown = (roman: string, unsure: string[]) => markUnsure(roman, unsure).map((p) => (p.unsure ? `[${p.text}]` : p.text)).join("");

  it("marks each one where it stands", () => {
    expect(shown("Andulo vellipaayalu veyyaali", ["vellipaayalu"])).toBe("Andulo [vellipaayalu] veyyaali");
    expect(shown("uppu, kaaram, uppu", ["uppu"])).toBe("[uppu], kaaram, [uppu]");
  });

  it("marks whole words only, and loses no letters", () => {
    expect(shown("pappuppu uppu", ["uppu"])).toBe("pappuppu [uppu]");
    expect(shown("oka dabbaa", ["ledu", ""])).toBe("oka dabbaa");
  });

  it("marks the longer of two that overlap", () => {
    expect(shown("rendu glaasula neellu", ["glaasula neellu", "neellu"])).toBe("rendu [glaasula neellu]");
  });
});

describe("the family page", () => {
  it("has every word in every language", () => {
    expect([...FAMILY_LANGUAGES].sort()).toEqual([...FamilyLanguage.options].sort());
    for (const words of Object.values(FAMILY_WORDS)) for (const w of Object.values(words)) expect(w.trim()).not.toBe("");
  });

  it("keeps the key after the #, where servers never see it", () => {
    expect(new URL(familyLink("https://x.test", "abc", "secret")).pathname).toBe("/family/abc");
  });
});
