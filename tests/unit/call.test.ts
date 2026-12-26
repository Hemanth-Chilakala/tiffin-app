import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALL_OPENING } from "../../src/content/call";
import type { CallLine } from "../../src/lib/contracts";
import { checkTicket, flawed, next, say, strays, ticketed, tidy, voice } from "../../src/lib/server/call";
import { aboutThem, isKind } from "../../src/lib/server/checks/question";
import { situationFromWords } from "../../src/lib/server/checks/situation";
import { respond, sameQuestion } from "../../src/lib/server/listen";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { readWavLevels } from "../../src/lib/server/wav-levels";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };

function chatReplies(replies: string[]) {
  const prompts: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    prompts.push(String(init.body));
    return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: replies[Math.min(prompts.length, replies.length) - 1] }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
  });
  return prompts;
}

describe("practice call", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("voices and follows up only lines this server wrote", () => {
    const line = ticketed("పులిహోర చేశాను.");
    expect(checkTicket(line)).toBe(line.te);
    expect(() => checkTicket({ ...line, te: "ఇంకేదో మాట." })).toThrow();
    expect(() => checkTicket({ te: line.te, ticket: "" })).toThrow();
    expect(checkTicket({ te: CALL_OPENING.suggestion.te, ticket: "" })).toBe(CALL_OPENING.suggestion.te);
  });

  it("never voices a learner's own line as her, nor one of hers as theirs", async () => {
    const mine = ticketed("నాకు కొత్త ఉద్యోగం వచ్చింది.");
    const hers = ticketed("పులిహోర చేశాను.", "her");
    expect(() => checkTicket(mine, "her")).toThrow();
    expect(() => checkTicket(hers, "learner")).toThrow();
    expect(() => checkTicket({ te: CALL_OPENING.suggestion.te, ticket: "" }, "her")).toThrow();
    expect(checkTicket(hers, "her")).toBe(hers.te);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(voice(mine, "her")).rejects.toMatchObject({ code: "bad_request" });
    await expect(voice(hers, "slow")).rejects.toMatchObject({ code: "bad_request" });
    await expect(next(mine, [], [])).rejects.toMatchObject({ code: "bad_request" });
    expect(fetch).not.toHaveBeenCalled();
    // Her reply comes back with a ticket for her voice.
    chatReplies(["పులిహోర చేశాను."]);
    const r = await say({ audio: null, say: ticketed("మీరు ఏం వండారు?"), history: [], suggested: null, last: false });
    expect(checkTicket(r.reply!, "her")).toBe("పులిహోర చేశాను.");
  });

  it("notices a man's verb form and a line she has already said", () => {
    const history: CallLine[] = [{ who: "her", te: "పులిహోర చేశాను బంగారం. కాస్త పుల్లగా వచ్చింది." }, { who: "you", te: "మోకాలు నొప్పి తగ్గిందా?" }];
    expect(flawed("నేను పాటలు పాడేవాడిని.", [])).toBe(true);
    expect(flawed("నేను పాటలు పాడేదాన్ని.", [])).toBe(false);
    expect(flawed("నా మనవడి కోసం చేశాను.", [])).toBe(true);
    expect(flawed("కొత్త ఇంట్లో ఉండడం కన్నా భయం వేసింది.", [])).toBe(true);
    expect(flawed("పులిహోర చేశాను బంగారం.", history)).toBe(true);
    expect(flawed("మోకాలు నొప్పి తగ్గింది.", history)).toBe(false);
  });

  it("asks once more when her answer repeats itself, and keeps the better one", async () => {
    chatReplies(["పులిహోర చేశాను బంగారం.", "చింతపండు రెండు సార్లు వేసేశాను."]);
    const r = await say({ audio: null, say: ticketed("ఎందుకు పుల్లగా వచ్చింది?"), history: [{ who: "her", te: "పులిహోర చేశాను బంగారం." }], suggested: null, last: false });
    expect(r.reply?.te).toBe("చింతపండు రెండు సార్లు వేసేశాను.");
  });

  it("drops a learner's greeting even if both attempts echo it", async () => {
    const prompts = chatReplies(["పాయసం చేశాను. హాయ్ గ్రాండ్మా!"]);
    const r = await say({ audio: null, say: ticketed("ఏం వండారు?"), history: [], suggested: null, last: false });
    expect(prompts).toHaveLength(2);
    expect(r.reply?.te).toBe("పాయసం చేశాను.");
  });

  it("keeps whole sentences and drops symbols and speaker names", () => {
    expect(tidy('అమ్మమ్మ: "పులిహోర చేశాను."')).toBe("పులిహోర చేశాను.");
    const long = "పులిహోర చేశాను బంగారం. ".repeat(20);
    expect([...tidy(long)].length).toBeLessThanOrEqual(260);
    expect(tidy(long).endsWith(".")).toBe(true);
  });

  it("measures how long a voice is, even when the header lies about its size", () => {
    const wav = silentWav(2);
    new DataView(wav.buffer).setUint32(40, 0xffffffff, true);
    const { durationMs, envelope } = readWavLevels(wav);
    expect(durationMs).toBe(2000);
    expect(envelope.values).toHaveLength(50);
    expect(Math.max(...envelope.values)).toBe(0);
  });
});

describe("questions already asked", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("never come round again, not even the ones written by hand", async () => {
    const q = "ఆ గుడి ఎలా ఉండేది?";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).includes("systemone")) {
        const asked = Object.keys(JSON.parse(String(init.body)).questions as Record<string, unknown>);
        // "past" is the situation check's: a childhood memory.
        return jsonResponse({ answers: Object.fromEntries(asked.map((k) => [k, { type: "noul", noul: k === "past" ? 1 : 0 }])), usage: { input_tokens: 1 } });
      }
      const v = { english: "We stayed in the temple for three days.", ...Object.fromEntries([1, 2, 3].flatMap((i) => [[`q${i}_te`, q], [`q${i}_en`, "What was that temple like?"], [`q${i}_roman`, "Aa gudi ela undedi?"], [`q${i}_detail`, "గుడి"]])) };
      return jsonResponse({ choices: [{ message: { content: JSON.stringify(v) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    const r = await respond("చిన్నప్పుడు మేము మూడు రోజులు గుడిలో ఉన్నాం", elder, [], { asked: [`${elder.te}, ${q}`, "అమ్మమ్మ, అప్పుడు మీకు ఎలా అనిపించింది?"] });
    expect(r.question?.te).toContain("ఇంకా ఏం గుర్తుంది");
  });
});

describe("when someone has died", () => {
  it("never asks why, when or how, and asks what they were like instead", () => {
    const heard = "మీ తాతయ్యకి ఆ పాటలు అంటే ప్రాణం, ఇప్పుడు ఆయన లేరు.";
    expect(isKind("ఆయన ఇప్పుడు ఎందుకు లేరు?", heard)).toBe(false);
    expect(isKind("ఆయన ఎప్పుడు చనిపోయారు?", heard)).toBe(false);
    expect(isKind("ఆయన ఏ పాటలు పాడేవారు?", heard)).toBe(true);
    expect(isKind("ఎందుకు పుల్లగా వచ్చింది?", "పులిహోర పుల్లగా వచ్చింది.")).toBe(true);
    // "ఆయన లేరు" alone may mean he is out, so the words leave it to Prism, which here says he has died.
    expect(aboutThem(heard, elder)).toBeNull();
    const died = situationFromWords(heard);
    expect(aboutThem(heard, elder, { ...died, is: { ...died.is, loss: true } })?.en).toContain("what was my grandfather like");
    expect(aboutThem("పులిహోర చేశాను.", elder)).toBeNull();
  });
});

describe("when Sarvam refuses one of the two language calls", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  const busyFor = (refused: string) =>
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).includes("systemone")) return jsonResponse({ answers: { added: { type: "noul", noul: 0 }, changed: { type: "noul", noul: 0 }, missing: { type: "noul", noul: 0 } }, usage: { input_tokens: 1 } });
      if (String(init.body).includes(`"name":"${refused}"`)) return jsonResponse({ error: { code: "x" } }, 400);
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ english: "I made pulihora this morning, dear." }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });

  it("still gives the meaning, with a question written by hand", async () => {
    busyFor("listen_reply");
    const r = await respond("పొద్దున్నే పులిహోర చేశాను కన్నా", elder, []);
    expect(r).toMatchObject({ heardEn: "I made pulihora this morning, dear.", support: { status: "ok" } });
    expect(r.question?.en).toMatch(/tell me more|what else/);
  });
});

describe("sameQuestion", () => {
  it("knows a question again when only its order or an ending changed, and lets a new one through", () => {
    expect(sameQuestion("ఆ పాటలంటే ఆయనకు ఎందుకు అంత ఇష్టం?", "ఆయనకు ఆ పాటలు ఎందుకు అంత ఇష్టం?")).toBe(true);
    expect(sameQuestion("ఆ పాటలంటే ఆయనకు ఎందుకు అంత ఇష్టం?", "ఆ పాత రికార్డు ఎక్కడ దొరికింది?")).toBe(false);
  });
});

describe("strays", () => {
  it("notices when she brings up something nobody mentioned", () => {
    expect(strays("పులిహోర చేశాను, మీ తాతయ్య మొహం చూడాలి!", "మీరు ఏం వండారు?")).toBe(true);
    expect(strays("మీ తాతయ్యకి పాటలంటే ప్రాణం.", "తాతయ్య గురించి చెప్పండి")).toBe(false);
  });
});
