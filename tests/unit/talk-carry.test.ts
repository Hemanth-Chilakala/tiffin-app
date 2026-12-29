import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SayResponse } from "../../src/lib/contracts";
import { AppError } from "../../src/lib/server/errors";
import { BusyError, SarvamError, setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import type { Transcript } from "../../src/lib/server/sarvam/stt";
import { asSpoken } from "../../src/lib/server/talk/carry-voice";
import { makeCarry, type CarryParts, type CarryTrace } from "../../src/lib/server/talk/carry";
import { echoFailures, spokenForm } from "../../src/lib/server/talk/carry-echo";
import { elderNamed } from "../../src/lib/server/talk/carry-hear";
import { durationMs, fitSample, readPcm, trimSilence, writePcm } from "../../src/lib/server/talk/carry-wav";
import { namedOnce, sentenceGroups } from "../../src/lib/server/talk/carry-young";
import { keepNamesRule, keptNamesInEnglish } from "../../src/lib/server/talk/carry-names";
import { splitAddress } from "../../src/lib/server/say";
import type { CarryInput } from "../../src/lib/server/talk/ports";
import { jsonResponse, useTempData } from "./helpers";

const AMMAMMA = { te: "అమ్మమ్మ", roman: "Ammamma" };
const RATE = 16000;

/** A tone of `ms` between `pad` ms of silence on each side, so a clip has a real length and something to trim. */
function tone(ms: number, pad = 0, tag = 0): Uint8Array {
  const n = Math.round((RATE * ms) / 1000);
  const p = Math.round((RATE * pad) / 1000);
  const samples = new Int16Array(n + 2 * p);
  for (let i = 0; i < n; i++) samples[p + i] = Math.round(8000 * Math.sin((i * (440 + tag)) / RATE * 2 * Math.PI));
  return writePcm({ rate: RATE, channels: 1, samples });
}

const SAMPLE = tone(10_000);
const ELDER_TE = "ఈరోజు పులిహోర చేశాను. మీ తాతయ్యకి చాలా నచ్చింది.";
const ELDER_EN = "Today I made pulihora. Your grandfather liked it a lot.";
const YOUNG_EN = "I got a new job! I start on Monday.";
const YOUNG_TE = "నాకు కొత్త జాబ్ వచ్చింది! సోమవారం నుంచి స్టార్ట్ చేస్తాను.";

interface Script {
  /** What Saaras hears in the turn, by language asked. */
  te?: string;
  guess?: { text: string; language: string; p?: number };
  translated?: string;
  /** What Saaras hears in each copied clip, in order; the last repeats. Default: exactly the text spoken. */
  echo?: string[];
  /** Length of each copied clip in ms, in order; the last repeats. */
  cloneMs?: number[];
  say?: (text: string) => SayResponse;
  /** Prism scores for the meaning of her line; anything not given is 0.03. */
  prism?: Record<string, number>;
  hearFails?: boolean;
}

function parts(s: Script) {
  const spoken: { text: string; lang: string; sample: Uint8Array }[] = [];
  const said: string[] = [];
  let echoes = 0;
  const transcribe: CarryParts["transcribe"] = async (audio, _mime, _ms, options = {}): Promise<Transcript> => {
    if (s.hearFails) throw new Error("down");
    const t = (text: string, language: string | null = null, p: number | null = null) => ({ text, words: [], language, languageProbability: p });
    if (audio !== turnAudio) {
      const list = s.echo ?? [];
      const text = list.length ? list[Math.min(echoes, list.length - 1)]! : spoken.at(-1)!.text;
      echoes++;
      return t(text);
    }
    if (options.mode === "translate") return t(s.translated ?? "");
    if (options.language === "unknown") return t(s.guess?.text ?? s.te ?? "", s.guess?.language ?? "te-IN", s.guess?.p ?? 0.99);
    return t(s.te ?? "");
  };
  const speakAs: CarryParts["speakAs"] = async (sample, text, lang) => {
    spoken.push({ text, lang, sample });
    const list = s.cloneMs ?? [];
    const ms = list.length ? list[Math.min(spoken.length - 1, list.length - 1)]! : [...text].length * 80;
    return tone(ms, 300, spoken.length);
  };
  const say: CarryParts["say"] = async (input, _trace, early) => {
    said.push(input.text!);
    const r = s.say?.(input.text!) ?? { heardEn: input.text!, phrase: { te: YOUNG_TE, roman: "Naaku kotta job vachchindi!", en: input.text!, ticket: "t", backEn: "I got a new job! I will start from Monday." }, reason: null };
    if (r.phrase) early?.(r.phrase.te);
    return r;
  };
  return { parts: { transcribe, speakAs, say }, spoken, said };
}

const turnAudio = tone(3000, 0, 7);
function input(over: Partial<CarryInput> = {}): CarryInput {
  return { from: "elder", audio: { bytes: turnAudio, durationMs: 3000 }, voice: SAMPLE, elder: AMMAMMA, recent: [], asked: [], ...over };
}

/** Sarvam's chat and Prism for the parts of /listen that carry uses: her meaning, and the question afterwards. */
function fakeModels(prism: Record<string, number> = {}, meaning = ELDER_EN) {
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(typeof url === "string" ? url : url instanceof URL ? url.href : url.url).pathname;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (path === "/v2/chat/completions") {
      const schema = body.response_format.json_schema;
      const keys: string[] = schema.schema.required;
      const content = schema.name === "listen_meaning"
        ? Object.fromEntries(keys.map((k, i) => [k, meaning.split(/(?<=\.)\s+/)[i] ?? ""]))
        : Object.fromEntries(keys.map((k) => [k, k.endsWith("_te") ? "ఆ పులిహోర ఎలా చేశారు?" : k.endsWith("_en") ? "How did you make that pulihora?" : k.endsWith("_roman") ? "Aa pulihora elaa chesaaru?" : "పులిహోర"]));
      return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 20 } });
    }
    if (path === "/v2/systemone") {
      const answers = Object.fromEntries(Object.keys(body.questions).map((k) => [k, { type: "noul", noul: prism[k] ?? (/respect|gloss/.test(k) ? 0.9 : 0.03) }]));
      return jsonResponse({ answers, usage: { input_tokens: 100 } });
    }
    if (path === "/transliterate") return jsonResponse({ transliterated_text: "Aa pulihora elaa chesaaru?" });
    return jsonResponse({ error: { code: "not_found_error" } }, 404);
  });
}

beforeEach(() => setLedger(new LocalLedger(`${useTempData()}/ledger.json`)));
afterEach(() => {
  vi.unstubAllGlobals();
  setLedger(undefined);
});

describe("carry: an elder's Telugu", () => {
  it("is heard in English in her voice, checked and heard back, with a question that comes later", async () => {
    fakeModels();
    const f = parts({ te: ELDER_TE });
    const trace: CarryTrace = { timings: {} };
    const r = await makeCarry(f.parts)(input(), trace);
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.own).toBe(false);
    expect(r.heard).toMatchObject({ lang: "te-IN", text: ELDER_TE });
    expect(r.heard.roman).toMatch(/pulihora/i);
    expect(r.said).toEqual({ lang: "en-IN", text: ELDER_EN, roman: null });
    expect(r.backEn).toBeNull();
    expect(f.spoken).toEqual([{ text: ELDER_EN, lang: "en-IN", sample: SAMPLE }]);
    // The silence round the copied voice is cut.
    expect(r.spoken.durationMs).toBeLessThan([...ELDER_EN].length * 80 + 600);
    expect(r.spoken.envelope.values.length).toBeGreaterThan(0);
    expect(Object.keys(trace.timings)).toEqual(expect.arrayContaining(["heard", "meaning", "checked", "spoken", "total"]));
    const q = await r.question;
    expect(q === null || typeof q.te === "string").toBe(true);
  });

  it("asks her to say it again when the meaning is doubtful, and returns no clip", async () => {
    fakeModels({ changed: 0.9 });
    const f = parts({ te: ELDER_TE });
    const r = await makeCarry(f.parts)(input());
    expect(r).toEqual({ kind: "again", reason: "not_sure", heard: expect.objectContaining({ text: ELDER_TE }) });
  });

  it("tries the voice once more when it is heard saying something else, then plays her own recording", async () => {
    fakeModels();
    const once = parts({ te: ELDER_TE, echo: ["Today I made pulihora. Your grandfather did not like it.", ELDER_EN] });
    const r1 = await makeCarry(once.parts)(input());
    expect(r1.kind).toBe("ready");
    expect(once.spoken).toHaveLength(2);
    const never = parts({ te: ELDER_TE, echo: ["Today I made pulihora. Your grandfather liked it a lot. A lot."] });
    const r2 = await makeCarry(never.parts)(input());
    // Her recording, not the copy that said something else.
    expect(r2).toMatchObject({ kind: "ready", own: false, spoken: { bytes: asSpoken(input().audio.bytes).bytes } });
    expect(never.spoken).toHaveLength(2);
  });

  it("does not even listen to a clip twice too long for its words", async () => {
    fakeModels();
    const f = parts({ te: ELDER_TE, cloneMs: [[...ELDER_EN].length * 200, [...ELDER_EN].length * 80] });
    const trace: CarryTrace = { timings: {} };
    const r = await makeCarry(f.parts)(input(), trace);
    expect(r.kind).toBe("ready");
    expect(trace.voice?.map((v) => v.failures)).toEqual([["length"], []]);
  });

  it("refuses a short line Prism calls added to, as it refuses any other", async () => {
    fakeModels({ added: 0.9 }, "Okay dear, I paid the rent.");
    expect(await makeCarry(parts({ te: "సరే కన్నా." }).parts)(input())).toMatchObject({ kind: "again", reason: "not_sure" });
    fakeModels({ added: 0.9 }, "Is that so, that's good, dear.");
    expect(await makeCarry(parts({ te: "అవునా, మంచిది కన్నా." }).parts)(input())).toMatchObject({ kind: "again", reason: "not_sure" });
  });

  it("throws when Sarvam is busy or the budget is gone, instead of asking her to say it again", async () => {
    fakeModels();
    const busy = parts({ te: ELDER_TE });
    busy.parts.speakAs = async () => { throw new BusyError(429); };
    await expect(makeCarry(busy.parts)(input())).rejects.toBeInstanceOf(BusyError);
    const broke = parts({ te: ELDER_TE });
    broke.parts.transcribe = async () => { throw new AppError("budget", "Tiffin has used its budget for now."); };
    await expect(makeCarry(broke.parts)(input())).rejects.toMatchObject({ code: "budget" });
    const credit = parts({ te: ELDER_TE });
    credit.parts.speakAs = async () => { throw new SarvamError(402, "insufficient_quota"); };
    await expect(makeCarry(credit.parts)(input())).rejects.toBeInstanceOf(SarvamError);
  });

  it("passes her own English straight on as her recording", async () => {
    const f = parts({ te: "ఓకే ఐ యామ్ ఫైన్", guess: { text: "Okay, I am fine. Did you eat?", language: "en-IN" } });
    const r = await makeCarry(f.parts)(input());
    expect(r).toMatchObject({ kind: "ready", own: true, said: null, heard: { lang: "en-IN", text: "Okay, I am fine. Did you eat?" } });
    if (r.kind === "ready") expect(r.spoken.bytes.byteLength).toBeLessThanOrEqual(turnAudio.byteLength);
    expect(f.spoken).toHaveLength(0);
  });

  it("keeps Telugu full of English words as Telugu", async () => {
    fakeModels({}, "This week my BP was a little high.");
    const te = "ఈ వీక్ నా బీపీ కొంచెం హై ఉంది.";
    const f = parts({ te, guess: { text: "This week my BP is a little high.", language: "en-IN", p: 0.99 } });
    const r = await makeCarry(f.parts)(input());
    expect(r).toMatchObject({ kind: "ready", own: false, heard: { lang: "te-IN", text: te } });
  });

  it("says nothing was heard for silence, and fails plainly when Saaras is down or the sample cannot be used", async () => {
    expect(await makeCarry(parts({ te: "" }).parts)(input())).toEqual({ kind: "again", reason: "not_heard", heard: null });
    expect(await makeCarry(parts({ hearFails: true }).parts)(input())).toEqual({ kind: "again", reason: "failed", heard: null });
    const short = parts({ te: ELDER_TE });
    expect(await makeCarry(short.parts)(input({ voice: tone(3000) }))).toMatchObject({ kind: "again", reason: "failed" });
    expect(short.spoken).toHaveLength(0);
  });
});

describe("carry: the young one's English", () => {
  const young = (over: Partial<CarryInput> = {}) => input({ from: "young", ...over });

  it("becomes /say's polite Telugu in their voice, spoken from the draft before the checks finish", async () => {
    const f = parts({ guess: { text: YOUNG_EN, language: "en-IN" }, translated: YOUNG_EN });
    const r = await makeCarry(f.parts)(young());
    expect(r).toMatchObject({
      kind: "ready", own: false, heard: { lang: "en-IN", text: YOUNG_EN }, said: { lang: "te-IN", text: YOUNG_TE }, backEn: "I got a new job! I will start from Monday.",
    });
    expect(f.spoken).toHaveLength(1);
    if (r.kind === "ready") expect(await r.question).toBeNull();
  });

  it("speaks again when the Telugu that passed is not the draft", async () => {
    const f = parts({ guess: { text: YOUNG_EN, language: "en-IN" } });
    const changed = "నాకు కొత్త జాబ్ వచ్చింది! నేను సోమవారం నుంచి వెళ్తాను.";
    f.parts.say = async (_input, _trace, early) => {
      early?.(YOUNG_TE);
      return { heardEn: YOUNG_EN, phrase: { te: changed, roman: "x", en: YOUNG_EN, ticket: "t", backEn: "b" }, reason: null };
    };
    const r = await makeCarry(f.parts)(young());
    expect(r.kind === "ready" && r.said?.text).toBe(changed);
    expect(f.spoken.map((s) => s.text)).toEqual([YOUNG_TE, changed]);
  });

  it("refuses an unkind line, and a long turn when any of its parts is not sure", async () => {
    const unkind = parts({ guess: { text: "You are useless.", language: "en-IN" }, say: (t) => ({ heardEn: t, phrase: null, reason: "unkind" }) });
    expect(await makeCarry(unkind.parts)(young())).toMatchObject({ kind: "again", reason: "unkind", heard: { text: "You are useless." } });
    expect(unkind.spoken).toHaveLength(0);
    const long = "I wanted to tell you something important today. Last week my manager called me into the office. He said I am getting a promotion soon. I will lead a team of five people. Mom doesn't know yet, so please don't tell her before Sunday.";
    const f = parts({ guess: { text: long, language: "en-IN" }, say: (t) => /Mom/.test(t) ? { heardEn: t, phrase: null, reason: "not_sure" } : { heardEn: t, phrase: { te: YOUNG_TE, roman: "r", en: t, ticket: "t", backEn: "b" }, reason: null } });
    expect(await makeCarry(f.parts)(young())).toMatchObject({ kind: "again", reason: "not_sure" });
    expect(f.said.length).toBeGreaterThan(1);
    expect(f.said.join(" ")).toBe(long);
  });

  it("hears 'Hi Ammamma' that speech recognition wrote as 'Hi, I am Mamma'", async () => {
    const f = parts({ guess: { text: "Hi, I am Mamma. How are you?", language: "en-IN" } });
    await makeCarry(f.parts)(young());
    expect(f.said).toEqual(["Hi Ammamma, how are you?"]);
  });

  it("passes on Telugu they said themselves as their recording, with English only when it checks out", async () => {
    fakeModels({});
    const te = "అమ్మమ్మ, మీరు భోజనం చేశారా?";
    const f = parts({ guess: { text: te, language: "te-IN" }, translated: "Grandma, have you eaten?" });
    const r = await makeCarry(f.parts)(young());
    expect(r).toMatchObject({ kind: "ready", own: true, heard: { lang: "te-IN", text: te }, said: { lang: "en-IN", text: "Ammamma, have you eaten?" }, backEn: null });
    expect(f.spoken).toHaveLength(0);
    fakeModels({ added: 0.9 });
    const doubtful = await makeCarry(parts({ guess: { text: te, language: "te-IN" }, translated: "Grandma, have you eaten rice?" }).parts)(young());
    expect(doubtful).toMatchObject({ kind: "ready", own: true, said: null });
  });

  it("puts a mix of English and Telugu into proper Telugu", async () => {
    const f = parts({ guess: { text: "అమ్మమ్మ, ఐ ఎట్ బిర్యానీ టుడే, చాలా బాగుంది.", language: "te-IN" }, translated: "Grandma, I ate biryani today, it was very good." });
    const r = await makeCarry(f.parts)(young());
    expect(r).toMatchObject({ kind: "ready", own: false });
    // "Grandma," comes off and /say puts the family's own word on.
    expect(f.said).toEqual(["Grandma, I ate biryani today, it was very good."]);
  });
});

describe("the voice heard back", () => {
  // Real hearings from the dev set, 27 Dec, and planted changes to them.
  const en = "When I started working as a teacher, my salary was thirty rupees a month. I would save the rest.";
  const te = "కరెంట్ బిల్లు కోసం 2000 రూపాయలు పంపించాను.";
  const ms = (t: string) => [...t].length * 80;

  it("lets through what was said, however Saaras writes numbers", () => {
    expect(echoFailures(en, "When I started working as a teacher, my salary was 30 rupees a month. I would save the rest.", ms(en), "en-IN")).toEqual([]);
    expect(echoFailures(te, "కరెంట్ బిల్లు కోసం ₹2000 పంపించాను.", ms(te), "te-IN")).toEqual([]);
    expect(echoFailures("Susheela's wedding is on March 15th, you must come.", "So Sheela's wedding is on 15th March, you must come.", 3500, "en-IN")).toEqual([]);
  });

  it("refuses a changed number, a lost 'not', a name, a line said twice, words added at the end, and an end cut off", () => {
    expect(echoFailures(en, en.replace("thirty", "forty"), ms(en), "en-IN")).toContain("number");
    expect(echoFailures(te, te.replace("2000", "3000"), ms(te), "te-IN")).toContain("number");
    expect(echoFailures("I haven't gone to the doctor yet.", "I have gone to the doctor yet.", 2500, "en-IN")).toContain("not");
    expect(echoFailures("అరిసెలు సరిగ్గా రాలేదు.", "అరిసెలు సరిగ్గా వచ్చాయి.", 2000, "te-IN")).toContain("not");
    expect(echoFailures("Priya burnt the milk.", "Riya burnt the milk.", 1500, "en-IN").length).toBeGreaterThan(0);
    expect(echoFailures("బాగున్నారా?", "బాగున్నారా? బాగున్నారా?", 2400, "te-IN")).toEqual(expect.arrayContaining(["length", "repeat"]));
    expect(echoFailures(en, `${en} A rust.`, ms(en), "en-IN")).toContain("end");
    expect(echoFailures(en, en.replace(" I would save the rest.", ""), ms(en), "en-IN")).toContain("end");
  });

  it("gives the voice rupees and percent as words", () => {
    expect(spokenForm("I took ₹5000 and passed with 80%.", "en-IN")).toBe("I took 5000 rupees and passed with 80 percent.");
    expect(spokenForm("₹2,000 పంపాను", "te-IN")).toBe("2000 రూపాయలు పంపాను");
  });
});

describe("the small parts", () => {
  it("groups a long turn by whole sentences, everything kept in order", () => {
    const text = "One two three four five six seven eight nine ten. ".repeat(6).trim();
    const groups = sentenceGroups(text);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.every((g) => g.length <= 180)).toBe(true);
    expect(groups.join(" ")).toBe(text);
  });

  it("never loses or splits an amount, a decimal or a time, in a short turn or a long one", () => {
    const bare = (s: string) => s.replace(/\s+/g, "");
    const lines = ["The train leaves at 6.30.", "I paid Rs. 500.", "It came to ₹1,250.50 in all.", "Come at 7.30 p.m. tomorrow.", "I need 20. 30 would be fine too."];
    for (const line of lines) expect(sentenceGroups(line)).toEqual([line]);
    const long = `${lines.join(" ")} ${"One two three four five six seven eight nine ten. ".repeat(4)}I paid Rs. 500. The bus is at 5.30. 7.30 p.m. is late.`;
    const groups = sentenceGroups(long);
    expect(groups.length).toBeGreaterThan(1);
    expect(bare(groups.join(""))).toBe(bare(long));
    for (const g of groups) {
      expect(g).not.toMatch(/\bRs\.$|p\.$|^\d+\.$|^m\./);
      expect(g).toMatch(/\p{L}/u);
    }
    expect(groups.some((g) => g.includes("Rs. 500"))).toBe(true);
    expect(groups.some((g) => g.includes("7.30 p.m."))).toBe(true);
  });

  it("finds the family's word however speech recognition spells it, once, spoken to or about, and leaves other words alone", () => {
    const AMMAMMA_ = AMMAMMA;
    const NANAMMA = { te: "నానమ్మ", roman: "Nanamma" };
    const THATAYYA = { te: "తాతయ్య", roman: "Thatayya" };
    const cases: [typeof AMMAMMA, string, string, boolean][] = [
      [AMMAMMA_, "Hi Amamma, I got a new job.", "Hi Ammamma, I got a new job.", true],
      [AMMAMMA_, "Hi, I am Mamma. How are you?", "Hi Ammamma, how are you?", true],
      [AMMAMMA_, "Amma ma, I got a new job.", "Ammamma, I got a new job.", true],
      [AMMAMMA_, "I got a new job, Ammama.", "I got a new job, Ammamma.", true],
      [AMMAMMA_, "Hello Mamma, good morning", "Hello Ammamma, good morning", true],
      [AMMAMMA_, "Please tell Amamma I called.", "Please tell Ammamma I called.", false],
      [NANAMMA, "Hi Nana ma, how are you?", "Hi Nanamma, how are you?", true],
      [NANAMMA, "I miss you, Nanama.", "I miss you, Nanamma.", true],
      [NANAMMA, "Naanamma, did you eat?", "Nanamma, did you eat?", true],
      [THATAYYA, "Hi Tata ya, how are you?", "Hi Thatayya, how are you?", true],
      [THATAYYA, "Tatayya, I passed!", "Thatayya, I passed!", true],
      [THATAYYA, "Tell Thathayya I said hi.", "Tell Thatayya I said hi.", false],
      [THATAYYA, "I will call you tomorrow, Thataya.", "I will call you tomorrow, Thatayya.", true],
    ];
    for (const [elder, heard, named, addressed] of cases) {
      expect(elderNamed(heard, elder)).toBe(named);
      // /say then takes the address off and puts the family's own word back on, once.
      expect(splitAddress(named, elder).addressed).toBe(addressed);
    }
    for (const plain of ["I am making tea.", "I am a mom now.", "My mama came home.", "I ate a banana.", "Amma, I miss you.", "Nana came yesterday."]) {
      expect(elderNamed(plain, AMMAMMA_)).toBe(plain);
      expect(elderNamed(plain, NANAMMA)).toBe(plain);
    }
    expect(elderNamed("The data is ready at the station.", THATAYYA)).toBe("The data is ready at the station.");
  });

  it("never doubles the family's word on the Telugu", () => {
    expect(namedOnce("అమ్మమ్మ, హాయ్ అమ్మమ్మ! ఈరోజు ఇంటికి లేట్‌గా వచ్చాను.", "Ammamma, hi! I got home late today.", AMMAMMA)).toBe("అమ్మమ్మ, హాయ్! ఈరోజు ఇంటికి లేట్‌గా వచ్చాను.");
    expect(namedOnce("అమ్మమ్మ, అమ్మమ్మా ఎలా ఉన్నారు?", "Ammamma, how are you?", AMMAMMA)).toBe("అమ్మమ్మ, ఎలా ఉన్నారు?");
    expect(namedOnce("అమ్మమ్మకి చెప్పండి", "tell Ammamma", AMMAMMA)).toBe("అమ్మమ్మకి చెప్పండి");
  });

  it("keeps dishes, festivals and relations as people say them, only when they are said", () => {
    expect(keepNamesRule("పప్పు చారు చేశాను కన్నా")).toEqual(['- Keep these as people say them, in English letters, never translated: పప్పు చారు is "pappu charu".']);
    expect(keepNamesRule("సంక్రాంతికి గోంగూర పచ్చడి చేస్తాను")[0]).toMatch(/"Sankranti".*"gongura pachadi"|"gongura pachadi".*"Sankranti"/);
    expect(keepNamesRule("సంక్రాంతికి గోంగూర పచ్చడి చేస్తాను")[0]).not.toMatch(/"gongura"[^ ]/);
    expect(keepNamesRule("చాలా బావుంది, అన్నం తిన్నాను")).toEqual([]);
    expect(keptNamesInEnglish("I made your pesarattu and Pinni loved it.")).toEqual(["pesarattu", "pinni"]);
  });

  it("trims silence and fits the voice sample into 5 to 15 s", () => {
    const trimmed = readPcm(trimSilence(tone(1000, 800)))!;
    expect(durationMs(trimmed)).toBeGreaterThan(1000);
    expect(durationMs(trimmed)).toBeLessThan(1400);
    expect(fitSample(tone(4000))).toBeNull();
    expect(fitSample(SAMPLE)).toBe(SAMPLE);
    expect(durationMs(readPcm(fitSample(tone(20_000))!)!)).toBeLessThanOrEqual(15_000);
    expect(fitSample(new Uint8Array(10))).toBeNull();
  });
});
