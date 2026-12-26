import { beforeEach, describe, expect, it, vi } from "vitest";

const decide = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/server/sarvam", async (original) => ({ ...(await original<object>()), decide }));

import { checkMeaning } from "../../src/lib/server/checks/meaning";
import { judgeCandidates, pickPlainer, pickQuestion } from "../../src/lib/server/checks/question";
import { comparePractice } from "../../src/lib/server/practice";
import { readingPasses } from "../../src/lib/server/roman";
import { IncompleteAnswers } from "../../src/lib/server/sarvam";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const said = "పొద్దున్నే పులిహోర చేశాను.";
const question = { te: "ఆ పులిహోర ఎలా వచ్చింది?", en: "How did that pulihora turn out?", detail: "పులిహోర" };

describe("a check that only half came back", () => {
  beforeEach(() => {
    decide.mockReset().mockRejectedValue(new IncompleteAnswers());
  });
  it("keeps the meaning, as one to compare with their voice", async () => {
    expect(await checkMeaning(said, "I made pulihora this morning.")).toMatchObject({ status: "listen" });
  });
  it("never shows the question it was about", async () => {
    const verdicts = await judgeCandidates([question], said, "I made pulihora this morning.", elder);
    expect(verdicts[0]!.failures).toEqual(["unchecked"]);
    expect(pickQuestion(verdicts) ?? pickPlainer(verdicts)).toBeNull();
  });
  it("asks the learner to try again", async () => {
    expect(await comparePractice("పులిహోర ఎలా ఉంది", { te: question.te, en: question.en, roman: "Aa pulihora elaa vachchindi?" })).toBe("try_again");
  });
  it("still fails loudly when Sarvam itself fails", async () => {
    decide.mockRejectedValue(new Error("down"));
    await expect(checkMeaning(said, "I made pulihora.")).rejects.toThrow("down");
  });
});

describe("a reading cut in the wrong place", () => {
  it("refuses a scrap, and keeps two real halves", () => {
    expect(readingPasses("Aa kaala va ekkada undedi?", "ఆ కాలవ ఎక్కడ ఉండేది?", elder)).toBe(false);
    expect(readingPasses("Aa kaalava ekkada undedi?", "ఆ కాలవ ఎక్కడ ఉండేది?", elder)).toBe(true);
  });
});
