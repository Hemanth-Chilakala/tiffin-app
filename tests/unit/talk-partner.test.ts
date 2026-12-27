import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeWav } from "../../scripts/wav";
import { DAYS } from "../../src/lib/server/call-days";
import { HER_VOICE, reply } from "../../src/lib/server/call";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { makeAnswerAlone, shortAnswer, type PartnerDeps } from "../../src/lib/server/talk/partner";
import type { Exchange } from "../../src/lib/server/talk/ports";
import { jsonResponse, useTempData } from "./helpers";

const wav = writeWav({ sampleRate: 24000, samples: new Int16Array(24000).map((_, i) => Math.round(3000 * Math.sin(i / 9))) });
const young = (en: string, te: string): Exchange => ({ from: "young", te, en });
const talk: Exchange[] = [
  young("What did you cook today?", "ఈ రోజు ఏం వండారు?"),
  { from: "elder", te: "పులిహోర చేశాను.", en: "I made pulihora." },
  young("Who ate it?", "ఎవరు తిన్నారు?"),
];

function deps(over: Partial<PartnerDeps> = {}) {
  let clock = 0;
  const d = {
    answer: vi.fn(async () => "పక్కింటి సుజాత తిన్నది. చాలా బాగుందంది!"),
    english: vi.fn(async () => "Sujatha from next door ate it. She said it was very good!"),
    question: vi.fn(async () => ({ te: "సుజాత గారు ఇంకేమన్నారు?", roman: "Sujaata gaaru inkemannaaru?", en: "What else did Sujatha say?" })),
    speak: vi.fn(async () => wav),
    now: () => clock,
    ...over,
  };
  return { d, tick: (ms: number) => (clock += ms) };
}

describe("the made-up Ammamma of a practice talk", () => {
  it("answers in Telugu, is heard in English in her own stock voice, and keeps her Telugu as the original", async () => {
    const { d } = deps();
    const r = await makeAnswerAlone(d)(talk, ["ఆ పులిహోర ఎలా ఉంది?"], 5);
    expect(r).not.toBeNull();
    expect(r!.heard).toMatchObject({ lang: "te-IN", text: "పక్కింటి సుజాత తిన్నది. చాలా బాగుందంది!" });
    expect(r!.heard.roman).toMatch(/[a-z]/);
    expect(r!.said).toEqual({ lang: "en-IN", text: "Sujatha from next door ate it. She said it was very good!", roman: null });
    expect(d.speak).toHaveBeenCalledWith(r!.said.text, "en-IN", expect.any(Number), HER_VOICE);
    expect(d.speak).toHaveBeenCalledWith(r!.heard.text, "te-IN", expect.any(Number), HER_VOICE);
    expect(r!.spoken.bytes).toBe(wav);
    expect(r!.spoken.durationMs).toBe(1000);
    expect(r!.spoken.envelope.values.length).toBeGreaterThan(0);
    expect(r!.original).toBe(wav);
    // What the young one said last, with the earlier talk and the day of this practice.
    expect(d.answer).toHaveBeenCalledWith("ఎవరు తిన్నారు?", [{ who: "you", te: "ఈ రోజు ఏం వండారు?" }, { who: "her", te: "పులిహోర చేశాను." }], "Who ate it?", 5);
    expect(d.english).toHaveBeenCalledWith(r!.heard.text, ["I made pulihora."], "Who ate it?");
    expect(await r!.question).toMatchObject({ te: "సుజాత గారు ఇంకేమన్నారు?" });
    // Questions already offered, then the young one's own lines, theirs last.
    expect(d.question).toHaveBeenCalledWith(r!.heard.text, ["I made pulihora."], ["ఆ పులిహోర ఎలా ఉంది?", "ఈ రోజు ఏం వండారు?", "ఎవరు తిన్నారు?"]);
  });

  it("answers once more when her English does not pass, and else says nothing", async () => {
    const english = vi.fn<PartnerDeps["english"]>().mockResolvedValueOnce(null).mockResolvedValueOnce("Sujatha ate it.");
    const { d } = deps({ english });
    expect((await makeAnswerAlone(d)(talk, [], 0))!.said.text).toBe("Sujatha ate it.");
    expect(d.answer).toHaveBeenCalledTimes(2);

    const none = deps({ english: vi.fn(async () => null) });
    expect(await makeAnswerAlone(none.d)(talk, [], 0)).toBeNull();
    expect(none.d.answer).toHaveBeenCalledTimes(2);
    expect(none.d.speak).not.toHaveBeenCalled();

    const failing = deps({ answer: vi.fn(async () => { throw new Error("upstream"); }) });
    expect(await makeAnswerAlone(failing.d)(talk, [], 0)).toBeNull();
    expect(failing.d.answer).toHaveBeenCalledTimes(2);
  });

  it("starts nothing new late, and never answers when the young one did not speak last", async () => {
    const slow = deps();
    vi.mocked(slow.d.answer).mockImplementation(async () => { slow.tick(19_000); return "పక్కింటి సుజాత తిన్నది."; });
    expect(await makeAnswerAlone(slow.d)(talk, [], 0)).toBeNull();
    expect(slow.d.english).not.toHaveBeenCalled();
    expect(slow.d.speak).not.toHaveBeenCalled();

    const late = deps({ english: vi.fn(async () => null) });
    vi.mocked(late.d.answer).mockImplementation(async () => { late.tick(10_000); return "పక్కింటి సుజాత తిన్నది."; });
    expect(await makeAnswerAlone(late.d)(talk, [], 0)).toBeNull();
    expect(late.d.answer).toHaveBeenCalledTimes(1);

    const { d } = deps();
    expect(await makeAnswerAlone(d)(talk.slice(0, 2), [], 0)).toBeNull();
    expect(await makeAnswerAlone(d)([], [], 0)).toBeNull();
    expect(d.answer).not.toHaveBeenCalled();
  });

  it("never waits for the question, and a failed question is only no question", async () => {
    const hang = deps({ question: () => new Promise(() => undefined) });
    const r = await makeAnswerAlone(hang.d)(talk, [], 0);
    expect(r).not.toBeNull();
    const broken = deps({ question: vi.fn(async () => { throw new Error("busy"); }) });
    expect(await (await makeAnswerAlone(broken.d)(talk, [], 0))!.question).toBeNull();
  });

  it("keeps her answer to one or two sentences, without a question at the end", () => {
    expect(shortAnswer("అబ్బ, సంతోషం కన్నా! కొత్త ఉద్యోగం గొప్ప విషయం. మా ఇంట్లో ఒకరు తిని మొహం చిట్లించారు.")).toBe("అబ్బ, సంతోషం కన్నా! కొత్త ఉద్యోగం గొప్ప విషయం.");
    expect(shortAnswer("చెప్పాను కన్నా. వాళ్ళకి కూడా హలో చెప్పమంటావా?")).toBe("చెప్పాను కన్నా.");
    expect(shortAnswer("ఏమిటి కన్నా?")).toBe("ఏమిటి కన్నా?");
    const d = deps({ answer: vi.fn(async () => "ఒకటి. రెండు. మూడు.") }).d;
    return makeAnswerAlone(d)(talk, [], 0).then((r) => expect(r!.heard.text).toBe("ఒకటి. రెండు."));
  });
});

describe("her day in a practice talk", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(`${dir}/ledger.json`));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("comes from the talk, even with no earlier line to carry it", async () => {
    const prompts: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      prompts.push(String(init.body));
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: "ఇడ్లీ చేశాను." }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
    await reply("ఏం వండారు?", { say: null, history: [], suggested: null, last: false, day: 4 }, "What did you cook?");
    expect(prompts[0]).toContain(JSON.stringify(DAYS[4]!.facts).slice(1, -1));
    await reply("ఏం వండారు?", { say: null, history: [], suggested: null, last: false }, "What did you cook?");
    expect(prompts[1]).toContain(JSON.stringify(DAYS[0]!.facts).slice(1, -1));
  });
});
