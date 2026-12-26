import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { asBackground } from "../../src/lib/server/sarvam/chat-pace";
import { complete, decide, prismPace, type PrismQuestion } from "../../src/lib/server/sarvam/prism";
import { jsonResponse, useTempData } from "./helpers";

const QUESTIONS: Record<string, PrismQuestion> = {
  added: { type: "noul", instructions: "Does it add anything?" },
  same: { type: "choice", criteria: { same: "Same", different: "Different" } },
};

describe("Prism answers", () => {
  let ledger: LocalLedger;
  beforeEach(() => {
    const dir = useTempData();
    ledger = new LocalLedger(`${dir}/ledger.json`);
    setLedger(ledger);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  const choice = (probabilities: Record<string, number>) => ({ type: "choice", choice: "same", probabilities });

  it("count only when every question has an answer of its type, with probabilities between 0 and 1", () => {
    const good = { added: { type: "noul" as const, noul: 0.1 }, same: choice({ same: 0.9, different: 0.1 }) };
    expect(complete(good as never, QUESTIONS)).toBe(true);
    expect(complete({} as never, QUESTIONS)).toBe(false);
    expect(complete({ ...good, added: undefined } as never, QUESTIONS)).toBe(false);
    expect(complete({ ...good, added: { type: "score", score: 0 } } as never, QUESTIONS)).toBe(false);
    expect(complete({ ...good, added: { type: "noul", noul: 1.5 } } as never, QUESTIONS)).toBe(false);
    expect(complete({ ...good, same: choice({ same: 0.9 }) } as never, QUESTIONS)).toBe(false);
  });

  it("after a 429, the other calls wait with it instead of knocking again, and a live one goes before background ones", async () => {
    prismPace.reset({ gapMs: 20 });
    const knocks: string[] = [];
    let first = true;
    const answer = { added: { type: "noul", noul: 0.1 }, same: choice({ same: 0.9, different: 0.1 }) };
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const who = String(init.body).includes("state-a") ? "a" : String(init.body).includes("state-b") ? "background" : "live";
      knocks.push(who);
      if (first) {
        first = false;
        return new Response("{}", { status: 429, headers: { "retry-after": "0.4" } });
      }
      return jsonResponse({ answers: answer, usage: { input_tokens: 50 } });
    });
    const a = decide("state-a", QUESTIONS);
    await new Promise((r) => setTimeout(r, 50));
    const b = asBackground(() => decide("state-b", QUESTIONS));
    const c = decide("state-c", QUESTIONS);
    await new Promise((r) => setTimeout(r, 100));
    // Still inside the hold: nobody else has knocked.
    expect(knocks).toEqual(["a"]);
    await Promise.all([a, b, c]);
    expect(knocks.slice(1).indexOf("live")).toBeLessThan(knocks.slice(1).indexOf("background"));
    prismPace.reset();
  });

  it("throw when Prism leaves a question out, after settling what it cost", async () => {
    vi.stubGlobal("fetch", async () => jsonResponse({ answers: { added: { type: "noul", noul: 0 } }, usage: { input_tokens: 50 } }));
    await expect(decide("state", QUESTIONS)).rejects.toMatchObject({ name: "IncompleteAnswers", code: "upstream" });
    expect((await ledger.entries()).filter((e) => e.kind === "prism").map((e) => e.status)).toEqual(["settled"]);
  });
});
