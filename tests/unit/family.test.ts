import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FamilyStory } from "../../src/lib/contracts";
import { chatPace } from "../../src/lib/server/sarvam/chat-pace";
import { getLedger, setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { withoutExtraName,
  closeFamilyLink, codeReasons, elderGender, familyAudio, hasFamilyWord, openFamilyLink, readFamilyStory, singleStops, splitNumbered, writerPrompt,
} from "../../src/lib/server/story/family";
import type { StoredQuestion } from "../../src/lib/server/story/record";
import { approve, createStory, deleteStory, familyChoice, getAudio, putAudio, readStory } from "../../src/lib/server/story/service";
import { getStore, setStore } from "../../src/lib/server/story/store";
import { asTeluguLetters, canSayInScript, writeTelugu } from "../../src/lib/server/text/scripts";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

vi.mock("../../src/lib/server/story/queue", () => ({ enqueueStory: vi.fn(async () => undefined) }));

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };

const SEGMENTS = [
  { id: "s1", startMs: 0, endMs: 3500, te: "మా నాన్నగారు 40 రూపాయలకి సైకిల్ కొన్నారు.", en: "My father bought a bicycle for 40 rupees.", support: { status: "ok" as const, reasons: [] } },
  { id: "s2", startMs: 4600, endMs: 7200, te: "ఒక సంవత్సరం పెద్ద వరద వచ్చింది.", en: "One year a big flood came.", support: { status: "ok" as const, reasons: [] } },
  { id: "s3", startMs: 7400, endMs: 9000, te: "అది ఏమిటో.", en: "The rest was unclear.", support: { status: "listen" as const, reasons: ["missing" as const] } },
];
const QUESTIONS: StoredQuestion[] = [
  { id: "q1", segmentId: "s2", te: "అమ్మమ్మా, ఆ వరద ఎప్పుడు వచ్చింది?", roman: "Ammamma, aa varada eppudu vachchindi?", en: "Ammamma, when did that flood come?", whyEn: "", answer: null, hasSlowAudio: false },
  { id: "q2", segmentId: "s1", te: "ఆ సైకిల్ ఎలా ఉండేది?", roman: "Aa saikil ela undedi?", en: "What did that bicycle look like?", whyEn: "", answer: null, hasSlowAudio: false },
];

/** Hindi for each English line. The writer leaves the family word in English letters here, as models sometimes do. */
const HINDI: Record<string, string> = {
  "My father bought a bicycle for 40 rupees.": "मेरे पिता ने 40 रुपये में साइकिल खरीदी।",
  "One year a big flood came.": "एक साल बड़ी बाढ़ आई।",
  "The rest was unclear.": "बाकी साफ़ नहीं था।",
  "The flood": "बाढ़",
  "Ammamma, when did that flood come?": "ammamma, वह बाढ़ कब आई?",
  "What did that bicycle look like?": "वह साइकिल कैसी दिखती थी?",
};
/** Pairs whose Hindi has this word are flagged by the fake Prism. */
const WRONG = "गलत";
/** Only the fake judge notices this one, as with the quiet errors real translations make. */
const QUIET = "शायद";

type Writer = "writer" | "mayura:v1";

interface FakeOptions {
  /** English lines each translator gets wrong. */
  wrong?: Partial<Record<Writer, string[]>>;
  /** English lines the writer gets quietly wrong. */
  quiet?: string[];
  /** In a batch, the judge pins any difference on the first pair, as the real one sometimes did. */
  judgeBleeds?: boolean;
  judgeUnreadable?: boolean;
  writerUnreadable?: boolean;
  /** Every chat call answers with this status. */
  chatStatus?: number;
  translateStatus?: number;
  /** Tamil text instead of Hindi. */
  tamil?: boolean;
  onWrite?: () => Promise<void>;
  /** Runs as each judge call arrives; a response it returns is the answer. */
  onJudge?: (user: string) => Promise<Response | void>;
  prismStatus?: number;
  /** Mayura answers numbered lines without their numbers, so they cannot be split. */
  mayuraJoins?: boolean;
}

function fakeSarvam(options: FakeOptions = {}) {
  const calls = {
    translate: [] as { model: string; input: string; to: string; gender?: string }[], prism: [] as string[], judge: [] as string[], writer: [] as string[],
  };
  const out = (en: string, who: Writer) => {
    let text = HINDI[en] ?? "अनुवाद";
    if (options.tamil) text = text.replace(/[^\d.\s,?।]+/gu, "தமிழ்").replace(/தமிழ், /u, "அம்மம்மா, ");
    if (options.wrong?.[who]?.includes(en)) return `${WRONG} ${text}`;
    return who === "writer" && options.quiet?.includes(en) ? `${QUIET} ${text}` : text;
  };
  const chat = (content: string) => jsonResponse({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 300, completion_tokens: 100 } });
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body));
    if (url.pathname === "/translate") {
      calls.translate.push({ model: body.model, input: body.input, to: body.target_language_code, gender: body.speaker_gender });
      if (options.translateStatus) return jsonResponse({ error: { code: "internal_server_error" } }, options.translateStatus);
      const lines = String(body.input).split("\n");
      if (options.mayuraJoins && lines.length > 1) return jsonResponse({ request_id: null, translated_text: lines.map(() => "अनुवाद").join(" "), source_language_code: "en-IN" });
      const text = lines.length === 1 ? out(lines[0]!, "mayura:v1") : lines.map((l) => /^(\d+)\. (.*)$/.exec(l)!).map((m) => `${m[1]}. ${out(m[2]!, "mayura:v1")}`).join(" ");
      return jsonResponse({ request_id: null, translated_text: text, source_language_code: "en-IN" });
    }
    if (url.pathname === "/v2/chat/completions") {
      if (options.chatStatus) return new Response(JSON.stringify({ error: { code: "rate_limit_exceeded_error" } }), { status: options.chatStatus, headers: { "retry-after": "0.01" } });
      const user = String(body.messages[1].content);
      if (body.response_format.json_schema.name === "family_story") {
        calls.writer.push(user);
        await options.onWrite?.();
        const [, from, to] = /Write items (\d+) to (\d+)/.exec(user)!.map(Number);
        const items = Object.fromEntries([...user.matchAll(/^(\d+)\.(?: \([^)]*\))? (.*)$/gmu)].map((m) => [Number(m[1]), m[2]!]));
        const content = Object.fromEntries(Array.from({ length: to! - from! + 1 }, (_, i) => [`t${from! + i}`, out(items[from! + i]!, "writer")]));
        return chat(options.writerUnreadable ? "not json" : JSON.stringify(content));
      }
      calls.judge.push(user);
      const answer = await options.onJudge?.(user);
      if (answer) return answer;
      const pairs = [...user.matchAll(/^(\d+)\. ENGLISH[^:]*: .*\n {3}[A-Za-z]+: (.*)$/gmu)].map((m) => m[2]!);
      const any = pairs.some((t) => t.includes(QUIET) || t.includes(WRONG));
      const content = Object.fromEntries(pairs.flatMap((t, i) => {
        const different = options.judgeBleeds && pairs.length > 1 ? i === 0 && any : t.includes(QUIET) || t.includes(WRONG);
        return [[`p${i + 1}_why`, different ? "something differs" : "nothing"], [`p${i + 1}`, different ? "different" : "same"]];
      }));
      return chat(options.judgeUnreadable ? "not json" : JSON.stringify(content));
    }
    if (url.pathname === "/v2/systemone") {
      calls.prism.push(body.state);
      if (options.prismStatus) return jsonResponse({ error: { code: "internal_server_error" } }, options.prismStatus);
      const pairs = [...String(body.state).matchAll(/^(\d+)\. ENGLISH: .*\n {3}[A-Z]+: (.*)$/gmu)];
      const answers = Object.fromEntries(Object.keys(body.questions).map((k) => {
        const n = Number(/^p(\d+)_/.exec(k)![1]);
        const flagged = k.endsWith("_changed") && pairs[n - 1]![2]!.includes(WRONG);
        return [k, { type: "noul", noul: flagged ? 0.95 : 0.04 }];
      }));
      return jsonResponse({ answers, usage: { input_tokens: 300 } });
    }
    return jsonResponse({ error: { code: "not_found_error" } }, 404);
  };
  return { fetch, calls };
}

async function readyStory(family: boolean) {
  const s = await createStory(elder);
  await putAudio(s.storyId, s.recordToken, silentWav(8));
  await approve(s.storyId, s.recordToken, family);
  await getStore().update(s.storyId, (r) => ({ ...r, status: "ready", titleEn: "The flood", segments: SEGMENTS, questions: QUESTIONS, questionsWritten: true }));
  return s;
}

async function sharedStory() {
  const s = await readyStory(true);
  const { familyToken } = await openFamilyLink(s.storyId, s.ownerToken);
  return { ...s, familyToken };
}

const free = async () => undefined;

describe("family link: permission", () => {
  let dir: string;
  beforeEach(() => {
    dir = useTempData();
    setLedger(new LocalLedger(path.join(dir, "ledger.json")));
    setStore(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("reads the approval body: only an explicit true means yes, and no body still works", async () => {
    const req = (body?: string) => new Request("http://t/x", { method: "POST", ...(body === undefined ? {} : { body }) });
    expect(await familyChoice(req(JSON.stringify({ family: true })))).toBe(true);
    expect(await familyChoice(req())).toBe(false);
    expect(await familyChoice(req(""))).toBe(false);
    expect(await familyChoice(req(JSON.stringify({ family: "true" })))).toBe(false);
    expect(await familyChoice(req(JSON.stringify({ family: 1 })))).toBe(false);
    expect(await familyChoice(req("not json"))).toBe(false);
    expect(await familyChoice(req("null"))).toBe(false);
    await expect(familyChoice(req("x".repeat(5000)))).rejects.toMatchObject({ code: "too_large" });
  });

  it("lets only the approval that starts processing decide", async () => {
    const s = await createStory(elder);
    await putAudio(s.storyId, s.recordToken, silentWav(4));
    expect((await readStory(s.storyId, s.ownerToken)).family).toBe("not_allowed");
    await approve(s.storyId, s.recordToken, false);
    await approve(s.storyId, s.ownerToken, true);
    expect((await readStory(s.storyId, s.ownerToken)).family).toBe("not_allowed");

    const t = await createStory(elder);
    await putAudio(t.storyId, t.recordToken, silentWav(4));
    await approve(t.storyId, t.recordToken, true);
    await approve(t.storyId, t.ownerToken, false);
    expect((await readStory(t.storyId, t.ownerToken)).family).toBe("off");
  });

  it("treats a story without the field, as every older one is, as not allowed, and refuses a link kindly", async () => {
    const s = await readyStory(true);
    await getStore().update(s.storyId, (r) => {
      const old = { ...r };
      delete old.family;
      delete old.familyHash;
      return old;
    });
    expect((await readStory(s.storyId, s.ownerToken)).family).toBe("not_allowed");
    const refused = openFamilyLink(s.storyId, s.ownerToken);
    await expect(refused).rejects.toMatchObject({ code: "conflict", status: 409 });
    await expect(refused).rejects.toThrow(/Ammamma/);
  });

  it("waits until the story is ready before giving a link", async () => {
    const s = await createStory(elder);
    await putAudio(s.storyId, s.recordToken, silentWav(4));
    await approve(s.storyId, s.recordToken, true);
    await expect(openFamilyLink(s.storyId, s.ownerToken)).rejects.toMatchObject({ code: "conflict" });
  });

  it("gives links only to the owner, stores only a hash, and says nothing about it in the story", async () => {
    const s = await readyStory(true);
    await expect(openFamilyLink(s.storyId, s.recordToken)).rejects.toMatchObject({ code: "unauthorised" });
    const { familyToken } = await openFamilyLink(s.storyId, s.ownerToken);
    const stored = JSON.stringify(await getStore().get(s.storyId));
    expect(stored).not.toContain(familyToken);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.family).toBe("on");
    expect(JSON.stringify(story)).not.toMatch(/familyHash|familyTexts|familyLeases|ownerHash|recordHash/);
  });

  it("never lets the family token into the owner's routes, and never the owner's token into the family's", async () => {
    const s = await sharedStory();
    const f = s.familyToken;
    await expect(readStory(s.storyId, f)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(getAudio(s.storyId, f)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(deleteStory(s.storyId, f)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(approve(s.storyId, f, true)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(putAudio(s.storyId, f, silentWav(2))).rejects.toMatchObject({ code: "unauthorised" });
    await expect(openFamilyLink(s.storyId, f)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(closeFamilyLink(s.storyId, f)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(readFamilyStory(s.storyId, s.ownerToken, "en-IN", free)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(readFamilyStory(s.storyId, s.recordToken, "en-IN", free)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(familyAudio(s.storyId, s.ownerToken)).rejects.toMatchObject({ code: "unauthorised" });
    expect((await getStore().get(s.storyId))?.status).toBe("ready");
  });

  it("plays the recording for the family token", async () => {
    const s = await sharedStory();
    expect((await familyAudio(s.storyId, s.familyToken)).mime).toBe("audio/wav");
  });

  it("makes a missing story, a wrong token, a replaced link and a link turned off look the same", async () => {
    const s = await sharedStory();
    const { familyToken: second } = await openFamilyLink(s.storyId, s.ownerToken);
    const other = await sharedStory();
    await closeFamilyLink(other.storyId, other.ownerToken);
    const failures = await Promise.all([
      readFamilyStory("NoSuchStory123", second, "en-IN", free),
      readFamilyStory(s.storyId, "wrong-token", "en-IN", free),
      readFamilyStory(s.storyId, s.familyToken, "en-IN", free),
      readFamilyStory(other.storyId, other.familyToken, "en-IN", free),
      readFamilyStory(s.storyId, null, "en-IN", free),
      familyAudio(other.storyId, other.familyToken),
    ].map((p) => p.then(() => null, (e: { code: string; message: string; status: number }) => [e.code, e.status, e.message])));
    expect(new Set(failures.map((f) => JSON.stringify(f))).size).toBe(1);
    expect(failures[0]![0]).toBe("unauthorised");
    await expect(readFamilyStory(s.storyId, second, "en-IN", free)).resolves.toMatchObject({ lang: "en-IN" });
  });

  it("turning the link off works at once and can be done twice", async () => {
    const s = await sharedStory();
    await closeFamilyLink(s.storyId, s.ownerToken);
    await closeFamilyLink(s.storyId, s.ownerToken);
    expect((await readStory(s.storyId, s.ownerToken)).family).toBe("off");
    await expect(familyAudio(s.storyId, s.familyToken)).rejects.toMatchObject({ code: "unauthorised" });
  });
});

describe("family link: reading in another language", () => {
  let dir: string;
  let ledger: LocalLedger;
  beforeEach(() => {
    dir = useTempData();
    ledger = new LocalLedger(path.join(dir, "ledger.json"));
    setLedger(ledger);
    setStore(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
    chatPace.reset();
  });

  it("gives the English for nothing, with the story's own support", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const spend = vi.fn(free);
    const story = FamilyStory.parse(await readFamilyStory(s.storyId, s.familyToken, "en-IN", spend));
    expect(story.lines.map((l) => [l.id, l.text, l.support])).toEqual([
      ["s1", SEGMENTS[0]!.en, "ok"], ["s2", SEGMENTS[1]!.en, "ok"], ["s3", SEGMENTS[2]!.en, "listen"],
    ]);
    expect(story.questions).toEqual([
      { id: "q1", say: QUESTIONS[0]!.roman, text: QUESTIONS[0]!.en },
      { id: "q2", say: QUESTIONS[1]!.roman, text: QUESTIONS[1]!.en },
    ]);
    expect(story.audioUrl).toBe(`/api/family/${s.storyId}/audio`);
    expect(story.title).toBe("The flood");
    expect(fake.calls.translate.length + fake.calls.prism.length + fake.calls.judge.length + fake.calls.writer.length).toBe(0);
    expect(spend).not.toHaveBeenCalled();
  });

  it("translates once from the English, checks it, writes the family word in the reader's script, and stores it", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const spend = vi.fn(free);
    const story = FamilyStory.parse(await readFamilyStory(s.storyId, s.familyToken, "hi-IN", spend));
    expect(story.lines.map((l) => [l.id, l.text, l.support])).toEqual([
      ["s1", "मेरे पिता ने 40 रुपये में साइकिल खरीदी।", "ok"],
      ["s2", "एक साल बड़ी बाढ़ आई।", "ok"],
      // The story said "listen" here, so it stays "listen" whatever the check says.
      ["s3", "बाकी साफ़ नहीं था।", "listen"],
    ]);
    expect(story.title).toBe("बाढ़");
    expect(story.questions).toEqual([
      { id: "q1", say: "अम्मम्मा, आ वरदा एप्पुडु वच्चिंदि?", text: "अम्मम्मा, वह बाढ़ कब आई?" },
      { id: "q2", say: "आ सइकिल एला उंडेदि?", text: "वह साइकिल कैसी दिखती थी?" },
    ]);
    // One writer request for every line, the title and the questions, from the English only; nothing failed, so no Mayura.
    expect(fake.calls.writer).toHaveLength(1);
    expect(fake.calls.writer[0]).not.toMatch(/[\u0C00-\u0C7F]/u);
    expect(fake.calls.translate).toHaveLength(0);
    expect(fake.calls.prism.join("\n")).not.toContain("The rest was unclear.");
    expect(spend).toHaveBeenCalledTimes(1);

    await readFamilyStory(s.storyId, s.familyToken, "hi-IN", spend);
    expect(fake.calls.writer).toHaveLength(1);
    expect(spend).toHaveBeenCalledTimes(1);
    expect((await ledger.totals()).open).toBe(0);
  });

  it("writes the question in English letters for readers whose script would not say it well", async () => {
    const fake = fakeSarvam({ tamil: true });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "ta-IN", free);
    expect(story.questions.map((q) => q.say)).toEqual([QUESTIONS[0]!.roman, QUESTIONS[1]!.roman]);
  });

  it("charges and counts two readers who open the same language at once only once", async () => {
    const fake = fakeSarvam({ onWrite: () => new Promise((r) => setTimeout(r, 300)) });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const spend = vi.fn(free);
    const [a, b] = await Promise.all([
      readFamilyStory(s.storyId, s.familyToken, "hi-IN", spend),
      readFamilyStory(s.storyId, s.familyToken, "hi-IN", spend),
    ]);
    expect(a).toEqual(b);
    expect(fake.calls.writer).toHaveLength(1);
    expect(spend).toHaveBeenCalledTimes(1);
    expect((await getStore().get(s.storyId))!.familyLeases).toEqual({});
  });

  it("tries Mayura for a line that fails, and sends the reader to the voice when both fail", async () => {
    const fake = fakeSarvam({
      wrong: {
        writer: ["One year a big flood came.", "My father bought a bicycle for 40 rupees.", "The flood", "What did that bicycle look like?"],
        "mayura:v1": ["My father bought a bicycle for 40 rupees.", "The flood", "What did that bicycle look like?"],
      },
    });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect(story.lines.map((l) => [l.id, l.support])).toEqual([["s1", "listen"], ["s2", "ok"], ["s3", "listen"]]);
    expect(story.lines[1]!.text).toBe("एक साल बड़ी बाढ़ आई।");
    // A failed title or question meaning falls back to the English.
    expect(story.title).toBe("The flood");
    expect(story.questions[1]!.text).toBe(QUESTIONS[1]!.en);
    expect(fake.calls.translate).toHaveLength(1);
    expect(fake.calls.translate[0]!.input.split("\n")).toHaveLength(4);
    // Ammamma is a woman, so Mayura is told who is speaking.
    expect(fake.calls.translate[0]!.gender).toBe("Female");
  });

  it("sends a line only the judge flags to Mayura, and keeps it only if that one passes", async () => {
    const fake = fakeSarvam({ quiet: ["One year a big flood came.", "The flood"] });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect(story.lines[1]).toMatchObject({ text: "एक साल बड़ी बाढ़ आई।", support: "ok" });
    expect(story.title).toBe("बाढ़");
    expect(fake.calls.translate.map((c) => c.model)).toEqual(["mayura:v1"]);
  });

  it("asks the judge again about a pair it flagged in a batch, and keeps the pair when it was someone else's difference", async () => {
    const fake = fakeSarvam({ quiet: ["One year a big flood came."], judgeBleeds: true });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    // s1 was blamed in the batch for s2's difference; asked alone it passed.
    expect(story.lines[0]).toMatchObject({ text: "मेरे पिता ने 40 रुपये में साइकिल खरीदी।", support: "ok" });
    expect(fake.calls.judge.some((u) => !u.includes("\n2. ") && u.includes("40"))).toBe(true);
  });

  it("shows a line as 'listen', never 'ok', when the judge could not be read twice, and pays no second translator for that", async () => {
    const fake = fakeSarvam({ judgeUnreadable: true });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect(story.lines.map((l) => l.support)).toEqual(["listen", "listen", "listen"]);
    // Still something to read along with.
    expect(story.lines[1]!.text).toBe("एक साल बड़ी बाढ़ आई।");
    expect(story.title).toBe("The flood");
    expect(fake.calls.translate).toHaveLength(0);
    // Each batch was asked once more before giving up.
    expect(fake.calls.judge.length).toBe(2 * fake.calls.prism.length);
  });

  it("stores nothing when the translation fails, and lets a later request try again", async () => {
    let status: number | undefined = 500;
    const ok = fakeSarvam();
    const failing = fakeSarvam({ chatStatus: 500 });
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) => (status ? failing : ok).fetch(input, init));
    const s = await sharedStory();
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ name: "SarvamError" });
    const after = (await getStore().get(s.storyId))!;
    expect(after.familyTexts).toBeUndefined();
    expect(after.familyLeases).toEqual({});
    status = undefined;
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).resolves.toMatchObject({ lang: "hi-IN" });
    expect((await ledger.totals()).open).toBe(0);
  });

  it("spends nothing when the reader is over the limit", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const limited = async () => {
      const { AppError } = await import("../../src/lib/server/errors");
      throw new AppError("rate_limited", "That was a lot at once.");
    };
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", limited)).rejects.toMatchObject({ code: "rate_limited" });
    expect(fake.calls.writer.length + fake.calls.translate.length).toBe(0);
    expect((await getStore().get(s.storyId))!.familyLeases).toEqual({});
  });

  it("answers the shared per-minute limit with 'try again shortly', never with failed lines", async () => {
    // Without the one-a-second spacing after a 429, so the retry budget runs out in well under a second.
    chatPace.reset({ gapMs: 0, carefulMs: 0 });
    const fake = fakeSarvam({ chatStatus: 429 });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "rate_limited", status: 429 });
    const after = (await getStore().get(s.storyId))!;
    expect(after.familyTexts).toBeUndefined();
    expect(after.familyLeases).toEqual({});
  });

  it("shows and stores nothing when the link is turned off while translating", async () => {
    let s: Awaited<ReturnType<typeof sharedStory>>;
    const fake = fakeSarvam({ onWrite: () => closeFamilyLink(s.storyId, s.ownerToken) });
    vi.stubGlobal("fetch", fake.fetch);
    s = await sharedStory();
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "unauthorised" });
    const after = (await getStore().get(s.storyId))!;
    expect(after.family).toBe("off");
    expect(after.familyHash).toBeNull();
    expect(after.familyTexts).toBeUndefined();
  });

  it("brings nothing back when the story is deleted while translating", async () => {
    let s: Awaited<ReturnType<typeof sharedStory>>;
    const fake = fakeSarvam({ onWrite: () => deleteStory(s.storyId, s.ownerToken) });
    vi.stubGlobal("fetch", fake.fetch);
    s = await sharedStory();
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "unauthorised" });
    expect(await getStore().get(s.storyId)).toBeNull();
    expect(existsSync(path.join(dir, "stories", s.storyId))).toBe(false);
    // Nothing more is paid for once it is gone.
    expect(fake.calls.prism.length + fake.calls.judge.length + fake.calls.translate.length).toBe(0);
  });

  it("shows a line as 'listen' when Prism could not answer twice", async () => {
    const fake = fakeSarvam({ prismStatus: 500 });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect(story.lines.map((l) => l.support)).toEqual(["listen", "listen", "listen"]);
    expect(story.questions.map((q) => q.text)).toEqual(QUESTIONS.map((q) => q.en));
    expect(fake.calls.prism).toHaveLength(2);
  });

  it("keeps the newer translation when an older request outlives its lease", async () => {
    let release!: () => void;
    let started!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const writing = new Promise<void>((r) => (started = r));
    let writes = 0;
    const fake = fakeSarvam({
      onWrite: async () => {
        if (++writes > 1) return;
        started();
        await hold;
      },
    });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    const older = readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    await writing;
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    const newer = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    const kept = (await getStore().get(s.storyId))!.familyTexts!["hi-IN"];
    release();
    // The older one may not save over it, and may not even go on to its checks.
    await expect(older).rejects.toMatchObject({ code: "upstream" });
    clock.mockRestore();
    expect((await getStore().get(s.storyId))!.familyTexts!["hi-IN"]).toEqual(kept);
    expect(newer.lines[0]!.support).toBe("ok");
  });

  it("starts no new check after one fails, and gives the lease back only when the running ones are done", async () => {
    chatPace.reset({ gapMs: 0, carefulMs: 0 });
    const s = await sharedStory();
    const many = Array.from({ length: 25 }, (_, i) => ({ ...SEGMENTS[1]!, id: `m${i}`, en: `Line ${i} of the story.` }));
    await getStore().update(s.storyId, (r) => ({ ...r, segments: many, questions: [] }));
    let finish!: () => void;
    const gate = new Promise<void>((r) => (finish = r));
    const fake = fakeSarvam({
      onJudge: async (user) => {
        // The first batch meets Sarvam's limit to the end; the others are still running when it gives up.
        if (user.includes("Line 0 of")) return new Response("{}", { status: 429, headers: { "retry-after": "0" } });
        await gate;
      },
    });
    vi.stubGlobal("fetch", fake.fetch);
    let done = false;
    const reading = readFamilyStory(s.storyId, s.familyToken, "hi-IN", free).catch((e: unknown) => e).finally(() => (done = true));
    // Wait for the refused batch to exhaust its retries, even when the writer ran slowly.
    await vi.waitFor(async () => {
      const entries = await (getLedger() as LocalLedger).entries();
      expect(entries.some((e) => e.status === "released")).toBe(true);
      expect(fake.calls.prism).toHaveLength(4);
    }, { timeout: 8000 });
    expect(done).toBe(false);
    expect((await getStore().get(s.storyId))!.familyLeases?.["hi-IN"]).toBeTruthy();
    finish();
    expect(await reading).toMatchObject({ code: "rate_limited" });
    expect((await getStore().get(s.storyId))!.familyLeases).toEqual({});
    // Six batches to check, four at a time: no new one began after the failure.
    expect(fake.calls.prism).toHaveLength(4);
  });

  it("sends Mayura at most 1000 characters for one story and language", async () => {
    const s = await sharedStory();
    const long = "Once the rain stopped we walked home and then we sat down to eat.";
    const many = Array.from({ length: 10 }, (_, i) => ({ ...SEGMENTS[1]!, id: `m${i}`, en: long }));
    await getStore().update(s.storyId, (r) => ({ ...r, segments: many, questions: [], titleEn: "" }));
    const fake = fakeSarvam({ writerUnreadable: true, mayuraJoins: true });
    vi.stubGlobal("fetch", fake.fetch);
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    const sent = fake.calls.translate.reduce((n, c) => n + [...c.input].length, 0);
    expect(sent).toBeLessThanOrEqual(1000);
    expect(fake.calls.translate.length).toBeLessThan(11);
    // Lines past the budget are not shown as fine, and have nothing to read.
    const past = story.lines.filter((l) => l.support === "listen");
    expect(past.length).toBeGreaterThan(0);
    expect(past.every((l) => l.text === "")).toBe(true);
  });

  it("starts nothing new once the request's minute is up", async () => {
    let s: Awaited<ReturnType<typeof sharedStory>>;
    const now = Date.now();
    let clock: ReturnType<typeof vi.spyOn> | undefined;
    const fake = fakeSarvam({
      onWrite: async () => {
        clock = vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
      },
    });
    vi.stubGlobal("fetch", fake.fetch);
    s = await sharedStory();
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "upstream" });
    clock?.mockRestore();
    expect(fake.calls.prism.length + fake.calls.judge.length).toBe(0);
    expect((await getStore().get(s.storyId))!.familyTexts).toBeUndefined();
  });

  it("writes one full stop where a translator wrote two", () => {
    expect(singleStops("ਪੈਸੇ ਨਹੀਂ ਲਏ।।")).toBe("ਪੈਸੇ ਨਹੀਂ ਲਏ।");
    expect(singleStops("ଟଙ୍କା ନେବାକୁ ମନା କରିଦେଇଥିଲେ।।")).toBe("ଟଙ୍କା ନେବାକୁ ମନା କରିଦେଇଥିଲେ।");
    expect(singleStops("बारिश हुई।.")).toBe("बारिश हुई।");
    expect(singleStops("बारिश हुई.।")).toBe("बारिश हुई।");
    expect(singleStops("It rained..")).toBe("It rained.");
    expect(singleStops("और फिर...")).toBe("और फिर...");
    expect(singleStops("एक। दो।")).toBe("एक। दो।");
  });

  it("removes stored translations with the story", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect((await getStore().get(s.storyId))!.familyTexts?.["hi-IN"]).toBeTruthy();
    await deleteStory(s.storyId, s.ownerToken);
    expect(existsSync(path.join(dir, "stories", s.storyId))).toBe(false);
    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "unauthorised" });
  });

  it("gives every item to Mayura when the writer's reply cannot be read, one line at a time when Mayura's does not split", async () => {
    const fake = fakeSarvam({ writerUnreadable: true });
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (String(input).endsWith("/translate") && String(body.input).includes("\n")) {
        return jsonResponse({ request_id: null, translated_text: "सब कुछ एक साथ", source_language_code: "en-IN" });
      }
      return fake.fetch(input, init);
    });
    const s = await sharedStory();
    const story = await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free);
    expect(story.lines[0]).toMatchObject({ text: "मेरे पिता ने 40 रुपये में साइकिल खरीदी।", support: "ok" });
    // Five items, one at a time; the line the story marks "listen" is not asked again.
    expect(fake.calls.translate.length).toBe(5);
    expect(story.lines[2]).toMatchObject({ text: "", support: "listen" });
  });
});

describe("family checks by code", () => {
  const nanamma = { te: "నానమ్మ", roman: "Nanamma" };

  it("splits numbered replies, and refuses one with a number missing", () => {
    expect(splitNumbered("1. एक। 2. दो। 3. तीन?", 3)).toEqual(["एक।", "दो।", "तीन?"]);
    expect(splitNumbered("1. 1977 में। 2. दो।", 2)).toEqual(["1977 में।", "दो।"]);
    expect(splitNumbered("1. एक। 3. तीन?", 3)).toBeNull();
    expect(splitNumbered("एक। 2. दो।", 2)).toBeNull();
  });

  it("flags a family word swapped for another relation, and accepts it with an ending", () => {
    expect(codeReasons("Nanamma, what did Ravi study after that?", "नानी, उसके बाद रवि ने क्या पढ़ा?", "hi-IN", nanamma)).toContain("family_word");
    expect(codeReasons("Nanamma, what did Ravi study after that?", "नानाम्मा, उसके बाद रवि ने क्या पढ़ा?", "hi-IN", nanamma)).toEqual([]);
    expect(hasFamilyWord("நானம்மாவுக்கு அது பிடிக்கும்", nanamma)).toBe(true);
    // "nanam" and "nanna" are other words, though close.
    expect(hasFamilyWord("നാനം, അതിനുശേഷം", nanamma)).toBe(false);
    // Malayalam calls her with another final vowel.
    expect(hasFamilyWord("അമ്മമ്മേ, നിങ്ങൾ എവിടെയാണ് പഠിച്ചത്?", { te: "అమ్మమ్మ", roman: "Ammamma" })).toBe(true);
    expect(hasFamilyWord("ନାନ୍ନା, ତା'ପରେ", nanamma)).toBe(false);
  });

  it("flags the familiar 'you' in a question to the elder, but not in her own lines, and not Kannada 'yesterday'", () => {
    const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
    const en = "Were you scared, walking home in the rain?";
    expect(codeReasons(en, "क्या तुम बारिश में घर जाते समय डर गई थीं?", "hi-IN", ammamma, true)).toContain("informal");
    expect(codeReasons(en, "क्या आप बारिश में घर जाते समय डर गई थीं?", "hi-IN", ammamma, true)).toEqual([]);
    expect(codeReasons(en, "ಮಳೆಯಲ್ಲಿ ಮನೆಗೆ ಹೋಗುವಾಗ ನಿನಗೆ ಭಯವಾಗಿತ್ತಾ?", "kn-IN", ammamma, true)).toContain("informal");
    expect(codeReasons("Where did you buy the ticket?", "ನೀವು ಟಿಕೆಟ್ ಎಲ್ಲಿಂದ ಖರೀದಿಸಿದಿರಿ?", "kn-IN", ammamma, true)).toEqual([]);
  });

  it("takes off a name the English question does not have, and only that", () => {
    const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
    const strip = (en: string, text: string, kind: "question" | "line" = "question") => withoutExtraName({ kind, en }, text, "hi-IN", ammamma);
    expect(strip("Where did you buy the ticket?", "अम्मम्मा, आपने टिकट कहाँ से खरीदा था?")).toBe("आपने टिकट कहाँ से खरीदा था?");
    for (const same of [strip("Ammamma, where did you buy it?", "अम्मम्मा, आपने कहाँ से लिया?"), strip("Where?", "अम्मम्मा, आपने कहाँ से लिया?", "line")]) expect(same).toMatch(/^अम्मम्मा/);
    expect(strip("Where did your sister go?", "अम्मम्मा की बहन कहाँ गईं?")).toBe("अम्मम्मा की बहन कहाँ गईं?");
    expect(codeReasons("Did it rain yesterday?", "ನಿನ್ನೆ ಮಳೆ ಬಂತಾ?", "kn-IN", ammamma, true)).toEqual([]);
    expect(codeReasons("She asked me, \"Are you cold?\"", "उसने पूछा, \"तुम्हें ठंड लग रही है?\"", "hi-IN", ammamma)).toEqual([]);
  });

  it("flags the family's word where the English speaks of someone else, as when 'my mother' became Ammamma", () => {
    const ammamma = { te: "అమ్మమ్మ", roman: "Ammamma" };
    expect(codeReasons("My mother did not say a word.", "അമ്മമ്മ ഒരു വാക്കുപോലും പറഞ്ഞില്ല.", "ml-IN", ammamma)).toContain("family_word");
    expect(codeReasons("My mother did not say a word.", "അമ്മ ഒന്നും പറഞ്ഞില്ല.", "ml-IN", ammamma)).toEqual([]);
    // A question may call her by it.
    expect(codeReasons("Were you scared?", "अम्मम्मा, क्या आप डर गई थीं?", "hi-IN", ammamma, true)).toEqual([]);
  });

  it("knows a man or a woman only from the family's word, and tells the writer so", () => {
    const thatayya = { te: "తాతయ్య", roman: "Thatayya" };
    expect(elderGender(thatayya)).toBe("man");
    expect(elderGender({ te: "అమ్మమ్మ", roman: "Ammamma" })).toBe("woman");
    expect(elderGender({ te: "పెద్దనాన్నగారు", roman: "Peddananna" })).toBeNull();
    const prompt = writerPrompt("hi-IN", thatayya);
    expect(prompt).toContain("a man");
    expect(prompt).toContain("आप");
    expect(prompt).toContain("तातय्या");
    expect(writerPrompt("hi-IN", { te: "పెద్దనాన్నగారు", roman: "Peddananna" })).toContain("not known");
  });

  it("flags other names, digits that differ, and replies not in the reader's script", () => {
    expect(codeReasons("My brother Ravi came.", "मेरा भाई राजू आया।", "hi-IN", nanamma)).toContain("name");
    // Bengali writes v as b: রবি is still Ravi.
    expect(codeReasons("My brother Ravi came.", "আমার ভাই রবি এসেছিল।", "bn-IN", nanamma)).toEqual([]);
    // Tamil writes Subbarao with p; a capital after an opening quote starts speech, not a name.
    expect(codeReasons("My brother Subbarao found it.", "என் அண்ணன் சுப்பாராவ் அதைக் கண்டுபிடித்தார்.", "ta-IN", nanamma)).toEqual([]);
    expect(codeReasons("My brother Subbarao found it.", "என் அண்ணன் ராஜு அதைக் கண்டுபிடித்தார்.", "ta-IN", nanamma)).toContain("name");
    expect(codeReasons("My mother said, \"Let it go.\"", "मेरी माँ ने कहा, 'जाने दो।'", "hi-IN", nanamma)).toEqual([]);
    expect(codeReasons("It cost 40 rupees.", "इसकी कीमत 50 रुपये थी।", "hi-IN", nanamma)).toContain("number");
    expect(codeReasons("It cost 40 rupees.", "इसकी कीमत ४० रुपये थी।", "hi-IN", nanamma)).toEqual([]);
    expect(codeReasons("It cost forty rupees.", "इसकी कीमत चालीस रुपये थी।", "hi-IN", nanamma)).toEqual([]);
    expect(codeReasons("It cost 40 rupees.", "It cost 40 rupees.", "hi-IN", nanamma)).toContain("script");
    expect(codeReasons("It cost 40 rupees.", " ", "hi-IN", nanamma)).toEqual(["empty"]);
  });
});

describe("Telugu in other scripts", () => {
  const q = "ఆ సైకిల్ ఇంతకు ముందు ఎవరిది, అమ్మమ్మా?";

  it("writes Hindi, Marathi, Gujarati, Kannada and Malayalam so a reader says it the Telugu way", () => {
    expect(writeTelugu(q, "hi-IN")).toBe("आ सइकिल इंतकु मुंदु एवरिदि, अम्मम्मा?");
    expect(writeTelugu(q, "mr-IN")).toBe("आ सैकिल इंतकु मुंदु एवरिदि, अम्मम्मा?");
    expect(writeTelugu(q, "gu-IN")).toBe("આ સઇકિલ ઇંતકુ મુંદુ એવરિદિ, અમ્મમ્મા?");
    expect(writeTelugu(q, "kn-IN")).toBe("ಆ ಸೈಕಿಲ್ ಇಂತಕು ಮುಂದು ಎವರಿದಿ, ಅಮ್ಮಮ್ಮಾ?");
    expect(writeTelugu(q, "ml-IN")).toBe("ആ സൈകിൽ ഇന്തകു മുന്ദു എവരിദി, അമ്മമ്മാ?");
  });

  it("handles a final ం, short ఎ and ఒ, ఱ, ళ and joiners", () => {
    expect(writeTelugu("భయం", "hi-IN")).toBe("भयम");
    expect(writeTelugu("భయం", "kn-IN")).toBe("ಭಯಂ");
    expect(writeTelugu("ఒక ఎక్కడ", "hi-IN")).toBe("ओका एक्कडा");
    expect(writeTelugu("ఒక ఎక్కడ", "kn-IN")).toBe("ಒಕ ಎಕ್ಕಡ");
    expect(writeTelugu("పెళ్ళి ఱ", "hi-IN")).toBe("पेल्लि रा");
    expect(writeTelugu("పెళ్ళి", "mr-IN")).toBe("पेळ्ळि");
    expect(writeTelugu("ఱ", "ml-IN")).toBe("റ");
    // The joiner only shapes the Telugu; the virama inside the word stays, so it reads "teechargaa".
    expect(writeTelugu("టీచర్\u200Cగా", "hi-IN")).toBe("टीचर्गा");
  });

  it("leaves no Telugu letter behind in any script", () => {
    const all = "అఆఇఈఉఊఋఎఏఐఒఓఔ కఖగఘఙచఛజఝఞటఠడఢణతథదధనపఫబభమయరఱలళవశషసహ కా కి కీ కు కూ కృ కె కే కై కొ కో కౌ క్క రం ౧౨";
    for (const lang of ["hi-IN", "mr-IN", "kn-IN", "ta-IN", "ml-IN", "bn-IN", "gu-IN", "pa-IN", "od-IN"] as const) {
      expect(writeTelugu(all, lang)).not.toMatch(/[\u0C00-\u0C7F]/u);
    }
  });

  it("reads any script back onto Telugu letters", () => {
    expect(asTeluguLetters("ಅಮ್ಮಮ್ಮ")).toBe("అమ్మమ్మ");
    expect(asTeluguLetters("अम्मम्मा")).toBe("అమ్మమ్మా");
  });

  it("says in letters only where the reader can say it", () => {
    expect(["hi-IN", "mr-IN", "gu-IN", "kn-IN", "ml-IN"].every((l) => canSayInScript(l as never))).toBe(true);
    expect(["ta-IN", "bn-IN", "pa-IN", "od-IN", "en-IN"].some((l) => canSayInScript(l as never))).toBe(false);
  });
});

describe("family translation of a long story", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(path.join(dir, "ledger.json")));
    setStore(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setLedger(undefined);
    chatPace.reset();
  });

  it("keeps what one request paid for when it runs out of time, so the next request carries on and finishes", async () => {
    // 40 lines, each different, with no numbers or names for the code checks to trip on.
    const lines = Array.from({ length: 40 }, (_, i) => ({
      id: `s${i + 1}`, startMs: i * 1000, endMs: i * 1000 + 900, te: "మేము నడిచాము.", en: `We walked on${" and on".repeat(i)}.`,
      support: { status: "ok" as const, reasons: [] },
    }));
    const real = Date.now.bind(Date);
    let skew = 0;
    vi.spyOn(Date, "now").mockImplementation(() => real() + skew);
    let writes = 0;
    // Move the clock only after all six writer charges settle. A jump inside the ledger lock would expire it.
    const ledger = getLedger();
    const settle = ledger.settle.bind(ledger);
    vi.spyOn(ledger, "settle").mockImplementation(async (id, amount) => {
      await settle(id, amount);
      if (++writes === 6) skew = 61_000;
    });
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await sharedStory();
    await getStore().update(s.storyId, (r) => ({ ...r, segments: lines }));

    await expect(readFamilyStory(s.storyId, s.familyToken, "hi-IN", free)).rejects.toMatchObject({ code: "upstream" });
    const after = (await getStore().get(s.storyId))!;
    expect(after.familyTexts).toBeUndefined();
    expect(Object.keys(after.familyWork!["hi-IN"]!.first)).toHaveLength(43);
    expect(fake.calls.writer).toHaveLength(6);
    expect(fake.calls.prism).toHaveLength(0);

    skew = 0;
    const story = FamilyStory.parse(await readFamilyStory(s.storyId, s.familyToken, "hi-IN", free));
    // Nothing written again; the checks ran once, in 9 batches of 5.
    expect(fake.calls.writer).toHaveLength(6);
    expect(fake.calls.prism).toHaveLength(9);
    expect(story.lines).toHaveLength(40);
    expect(story.lines.every((l) => l.text === "अनुवाद" && l.support === "ok")).toBe(true);
    const done = (await getStore().get(s.storyId))!;
    expect(done.familyTexts?.["hi-IN"]).toBeTruthy();
    expect(done.familyWork).toEqual({});
  });
});
