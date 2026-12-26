import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatPace } from "../../src/lib/server/sarvam/chat-pace";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { prismPace } from "../../src/lib/server/sarvam/prism";
import { createStory, putAudio, readStory } from "../../src/lib/server/story/service";
import { getStore, setStore } from "../../src/lib/server/story/store";
import { MAX_BUSY_RUNS, runStory } from "../../src/lib/server/story/worker";
import { fakeSarvam, silentWav } from "./fake-sarvam";
import { useTempData } from "./helpers";

vi.mock("../../src/lib/server/story/queue", () => ({ enqueueStory: vi.fn(async () => {}) }));

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const busy = () => new Response("{}", { status: 429, headers: { "retry-after": "0" } });

type Rule = (path: string, body: string) => boolean;

/** The fake Sarvam, turning away with 429 whatever `rule` picks. Counts meaning checks per line. */
function sarvam() {
  const fake = fakeSarvam();
  const state = { rule: (() => false) as Rule, meaning: [] as string[] };
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const p = new URL(input).pathname;
    const body = typeof init?.body === "string" ? init.body : "";
    if (state.rule(p, body)) return busy();
    if (p === "/v2/systemone" && body.includes('"added"')) state.meaning.push(/ENGLISH \(translation\): [^"\\]*bicycle/.test(body) ? "s1" : "s2");
    return fake.fetch(input, init);
  });
  return { fake, state };
}

async function storyAt(status: "queued" | "translating", busyRuns = 0) {
  const created = await createStory(elder);
  await putAudio(created.storyId, created.recordToken, silentWav(8));
  await getStore().update(created.storyId, (r) => ({ ...r, status: "queued", busyRuns }));
  return created;
}

vi.setConfig({ testTimeout: 20_000 });

describe("a story while Sarvam is busy", () => {
  beforeEach(() => {
    const dir = useTempData();
    setLedger(new LocalLedger(path.join(dir, "ledger.json")));
    setStore(undefined);
    chatPace.reset({ gapMs: 0, carefulMs: 0 });
    prismPace.reset({ gapMs: 0, carefulMs: 0 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("keeps each line's finished check, so the next run checks only the line that was turned away", async () => {
    const { state } = sarvam();
    state.rule = (p, body) => p === "/v2/systemone" && body.includes('"added"') && body.includes("flood");
    const s = await storyAt("queued");
    expect(await runStory(s.storyId, 60_000)).toBe("pending");
    const saved = (await getStore().get(s.storyId))!;
    expect(saved.status).toBe("checking");
    expect(saved.segments.map((g) => g.support.status)).toEqual(["ok", "listen"]);
    expect(state.meaning).toEqual(["s1"]);

    state.rule = () => false;
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    expect(state.meaning).toEqual(["s1", "s2"]);
    expect((await readStory(s.storyId, s.ownerToken)).status).toBe("ready");
  });

  it("waits for the model's questions instead of keeping only the ones written by hand", async () => {
    const { state } = sarvam();
    state.rule = (_p, body) => body.includes("story_questions");
    const s = await storyAt("queued");
    expect(await runStory(s.storyId, 60_000)).toBe("pending");
    expect((await getStore().get(s.storyId))!.questionsWritten).toBe(false);

    state.rule = () => false;
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.questions.map((q) => q.te)).toEqual(["అమ్మమ్మ, ఆ వరద ఎప్పుడు వచ్చింది?", "ఆ సైకిల్ ఎలా ఉండేది?"]);
  });

  it("waits for the slow readings instead of dropping them", async () => {
    const { state } = sarvam();
    state.rule = (p) => p === "/text-to-speech";
    const s = await storyAt("queued");
    expect(await runStory(s.storyId, 60_000)).toBe("pending");
    expect((await getStore().get(s.storyId))!.status).toBe("checking");

    state.rule = () => false;
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.questions.every((q) => q.slowAudioUrl !== null)).toBe(true);
  });

  it("after waiting too long, finishes with what there is: every unchecked line marked to listen to, nothing guessed", async () => {
    const { state } = sarvam();
    const s = await storyAt("queued");
    // Transcribed and translated, then busy for good.
    state.rule = (p, body) => p === "/v2/systemone" || body.includes("story_questions") || p === "/text-to-speech";
    expect(await runStory(s.storyId, 60_000)).toBe("pending");
    await getStore().update(s.storyId, (r) => ({ ...r, busyRuns: MAX_BUSY_RUNS }));
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.segments.map((g) => g.en)).toEqual(["My father bought a bicycle for 40 rupees.", "One year a big flood came."]);
    expect(story.segments.every((g) => g.support.status === "listen")).toBe(true);
    // No line passed its check, so no question is suggested at all, and nothing is guessed.
    expect(story.questions).toEqual([]);
  });

  it("after waiting too long while translating, still gives the family their words to listen to", async () => {
    const { state } = sarvam();
    const s = await storyAt("queued", MAX_BUSY_RUNS);
    state.rule = (p) => p === "/v2/chat/completions";
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.segments.map((g) => [g.en, g.support.status])).toEqual([["", "listen"], ["", "listen"]]);
  });

  it("a story that fails for another reason fails as before", async () => {
    const { fake } = sarvam();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      new URL(input).pathname === "/v2/systemone" ? new Response("{}", { status: 400 }) : fake.fetch(input, init));
    const s = await storyAt("queued");
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    expect((await readStory(s.storyId, s.ownerToken)).status).toBe("failed");
  });
});
