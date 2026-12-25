import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inspectAudio } from "../../src/lib/server/audio-info";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { authorise, createStory, deleteStory, getAudio, putAudio, readStory } from "../../src/lib/server/story/service";
import { getStore, setStore } from "../../src/lib/server/story/store";
import { runStory } from "../../src/lib/server/story/worker";
import { fakeSarvam, silentWav } from "./fake-sarvam";
import { useTempData } from "./helpers";

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };

/** A story with a recording, approved and waiting for the worker. */
async function queuedStory() {
  const created = await createStory(elder);
  await putAudio(created.storyId, created.recordToken, silentWav(8));
  await getStore().update(created.storyId, (r) => ({ ...r, status: "queued" }));
  return created;
}

describe("private story flow", () => {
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
  });

  it("refuses a wrong token, and the recording token once approved", async () => {
    const s = await createStory(elder);
    await expect(readStory(s.storyId, "wrong")).rejects.toMatchObject({ code: "unauthorised" });
    await expect(readStory(s.storyId, s.recordToken)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(authorise(s.storyId, s.recordToken, ["record"])).resolves.toBeTruthy();
    await getStore().update(s.storyId, (r) => ({ ...r, status: "queued" }));
    await expect(authorise(s.storyId, s.recordToken, ["record"])).rejects.toMatchObject({ code: "unauthorised" });
    await expect(readStory(s.storyId, s.ownerToken)).resolves.toMatchObject({ status: "queued" });
  });

  it("stores only hashes of the tokens", async () => {
    const s = await createStory(elder);
    const text = JSON.stringify(await getStore().get(s.storyId));
    expect(text).not.toContain(s.ownerToken);
    expect(text).not.toContain(s.recordToken);
  });

  it("refuses a recording longer than 3 minutes, or one that is not audio", async () => {
    const s = await createStory(elder);
    await expect(putAudio(s.storyId, s.recordToken, silentWav(181))).rejects.toMatchObject({ code: "too_long" });
    await expect(putAudio(s.storyId, s.recordToken, new TextEncoder().encode("not a recording at all"))).rejects.toMatchObject({ code: "bad_request" });
  });

  it("lets only the owner listen, and replaces an earlier recording", async () => {
    const s = await createStory(elder);
    await putAudio(s.storyId, s.recordToken, silentWav(4));
    const first = (await getStore().get(s.storyId))!.audio!.file!;
    await putAudio(s.storyId, s.recordToken, silentWav(6));
    expect(await getStore().getFile(s.storyId, first)).toBeNull();
    await expect(getAudio(s.storyId, s.recordToken)).rejects.toMatchObject({ code: "unauthorised" });
    await expect(getAudio(s.storyId, s.ownerToken)).resolves.toMatchObject({ mime: "audio/wav" });
  });

  it("keeps the approved recording when another upload arrives late", async () => {
    const s = await createStory(elder);
    await putAudio(s.storyId, s.recordToken, silentWav(4));
    const store = getStore();
    const put = store.putFile.bind(store);
    vi.spyOn(store, "putFile").mockImplementationOnce(async (...args) => {
      await put(...args);
      await store.update(s.storyId, (r) => ({ ...r, status: "queued" }));
    });
    await expect(putAudio(s.storyId, s.ownerToken, silentWav(9))).rejects.toMatchObject({ code: "conflict" });
    expect((await store.get(s.storyId))!.audio!.durationMs).toBe(4000);
    expect((await getAudio(s.storyId, s.ownerToken)).bytes.length).toBe(silentWav(4).length);
  });

  it("delivers the story without the slow reading when that voice fails", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      String(input).endsWith("/text-to-speech") ? new Response("{}", { status: 400 }) : fake.fetch(input, init));
    const s = await queuedStory();
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.questions.map((q) => q.slowAudioUrl)).toEqual([null, null]);
  });

  it("processes a story to ready with checked segments and questions from passing segments", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await queuedStory();
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.titleEn).toBe("The flood");
    expect(story.segments.map((g) => [g.id, g.startMs, g.endMs, g.support.status])).toEqual([
      ["s1", 0, 3500, "ok"],
      ["s2", 4600, 7200, "ok"],
    ]);
    expect(story.questions.map((q) => [q.id, q.segmentId, q.te])).toEqual([
      ["q1", "s2", "అమ్మమ్మ, ఆ వరద ఎప్పుడు వచ్చింది?"],
      ["q2", "s1", "ఆ సైకిల్ ఎలా ఉండేది?"],
    ]);
    expect(story.questions[0]!.slowAudioUrl).toBe(`/api/stories/${s.storyId}/questions/q1/audio`);
    expect(fake.count("POST /speech-to-text/job/v1")).toBe(1);
    expect((await ledger.totals()).open).toBe(0);
  });

  it("still delivers the story, with a question written by hand, when the question step fails", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      String(init?.body).includes("story_questions") ? new Response("{}", { status: 400 }) : fake.fetch(input, init));
    const s = await queuedStory();
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("ready");
    expect(story.segments[0]!.roman).toMatch(/^[A-Z][\x20-\x7E]+$/);
    expect(story.questions.map((q) => q.roman)).toEqual(["Ammamma, meeku inkaa em gurtundi?"]);
  });

  it("never questions a segment marked listen", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const res = await fake.fetch(input, init);
      // Flag every meaning check on the flood line (s2) as "added".
      if (String(input).endsWith("/v2/systemone") && String(init?.body).includes("వరద") && String(init?.body).includes('"added"')) {
        const body = await res.json();
        body.answers.added.noul = 0.9;
        return new Response(JSON.stringify(body), { status: 200 });
      }
      return res;
    });
    const s = await queuedStory();
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.segments[1]!.support).toEqual({ status: "listen", reasons: ["added"] });
    expect(story.questions.every((q) => q.segmentId !== "s2")).toBe(true);
  });

  it("stores the job id before waiting, and resumes without creating a second job", async () => {
    const fake = fakeSarvam({ states: ["Running", "Completed"] });
    vi.stubGlobal("fetch", fake.fetch);
    const s = await queuedStory();
    expect(await runStory(s.storyId, 1000)).toBe("pending");
    const saved = await getStore().get(s.storyId);
    expect(saved?.batch).toMatchObject({ jobId: "job-1", uploaded: true, started: true });
    expect(saved?.status).toBe("transcribing");
    expect(await runStory(s.storyId, 60_000)).toBe("done");
    expect((await readStory(s.storyId, s.ownerToken)).status).toBe("ready");
    expect(fake.count("POST /speech-to-text/job/v1")).toBe(1);
    expect(fake.count("POST /speech-to-text/job/v1/job-1/start")).toBe(1);
  });

  it("does not repeat a batch request that may have reached Sarvam", async () => {
    const fake = fakeSarvam();
    vi.stubGlobal("fetch", fake.fetch);
    const s = await queuedStory();
    await getStore().update(s.storyId, (r) => ({ ...r, status: "transcribing", batchRequested: true }));
    await runStory(s.storyId, 60_000);
    const story = await readStory(s.storyId, s.ownerToken);
    expect(story.status).toBe("failed");
    expect(story.failure).toMatch(/record it again/);
    expect(fake.count("POST /speech-to-text/job/v1")).toBe(0);
  });

  it("fails cleanly on an ambiguous chat timeout, keeping its reservation and not retrying", async () => {
    const fake = fakeSarvam({ hangChat: true });
    vi.stubGlobal("fetch", fake.fetch);
    {
      const s = await queuedStory();
      await runStory(s.storyId, 120_000);
      const story = await readStory(s.storyId, s.ownerToken);
      expect(story.status).toBe("failed");
      expect(fake.count("POST /v2/chat/completions")).toBe(1);
      const entries = await ledger.entries();
      expect(entries.filter((e) => e.status === "ambiguous").map((e) => e.kind)).toEqual(["chat_sarvam-105b-conversations"]);
      expect(story.failure).toMatch(/did not answer in time/);
    }
  });

  it("delete removes the recording and everything derived from it", async () => {
    vi.stubGlobal("fetch", fakeSarvam().fetch);
    const s = await queuedStory();
    await runStory(s.storyId, 60_000);
    const folder = path.join(dir, "stories", s.storyId);
    expect(existsSync(path.join(folder, "question-q1.bin"))).toBe(true);
    await expect(deleteStory(s.storyId, s.recordToken)).rejects.toMatchObject({ code: "unauthorised" });
    await deleteStory(s.storyId, s.ownerToken);
    expect(existsSync(folder)).toBe(false);
    await expect(readStory(s.storyId, s.ownerToken)).rejects.toMatchObject({ code: "unauthorised" });
  });

  it("stops and leaves nothing behind when the story is deleted mid-run", async () => {
    let created: Awaited<ReturnType<typeof queuedStory>> | null = null;
    const fake = fakeSarvam({
      states: ["Running", "Completed"],
      onStatus: async () => {
        if (created) await getStore().remove(created.storyId);
      },
    });
    vi.stubGlobal("fetch", fake.fetch);
    created = await queuedStory();
    expect(await runStory(created.storyId, 60_000)).toBe("gone");
    expect(existsSync(path.join(dir, "stories", created.storyId))).toBe(false);
    expect(fake.count("POST /v2/chat/completions")).toBe(0);
  });

  it("lets only one worker hold a story at a time", async () => {
    vi.stubGlobal("fetch", fakeSarvam().fetch);
    const s = await queuedStory();
    await getStore().update(s.storyId, (r) => ({ ...r, lease: { holder: "someone-else", until: Date.now() + 60_000 } }));
    expect(await runStory(s.storyId, 60_000)).toBe("busy");
    expect((await getStore().get(s.storyId))?.status).toBe("queued");
  });
});

describe("mp3 length", () => {
  it("adds up frames of different bit rates", () => {
    // MPEG-1 Layer III at 44.1 kHz: 144 * kbps * 1000 / 44100 bytes for every 1152 samples.
    const frame = (index: number, kbps: number) => {
      const b = new Uint8Array(Math.floor((144 * kbps * 1000) / 44100));
      b.set([0xff, 0xfb, index << 4, 0]);
      return b;
    };
    const frames = Array.from({ length: 400 }, (_, i) => (i === 0 ? frame(14, 320) : frame(1, 32)));
    const info = inspectAudio(new Uint8Array(Buffer.concat(frames)));
    expect(info?.durationMs).toBeCloseTo((400 * 1152 * 1000) / 44100, 0);
  });
});
