import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Firestore } from "@google-cloud/firestore";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Phrase, TalkSide } from "../../src/lib/contracts";
import { publicLimits, takeLimits } from "../../src/lib/server/rate-limit";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { speakAs } from "../../src/lib/server/sarvam/clone";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { removeTalk } from "../../src/lib/server/talk/expiry";
import { setTalkParts, type TalkParts } from "../../src/lib/server/talk/parts";
import type { AnswerAlone, Carried, Carry, CarryInput, CheckVoice, ReadLine } from "../../src/lib/server/talk/ports";
import { boundEnvelope, DOC_MAX_BYTES, docBytes, stateFor, type StoredTurn, type TalkRecord } from "../../src/lib/server/talk/record";
import {
  checkTurn, createTalk, endTalk, joinTalk, lineAudio, putVoice, readInvite, readState, sendTurn, TALK_WAITS, turnAudio,
} from "../../src/lib/server/talk/service";
import { getTalkStore, setTalkStore } from "../../src/lib/server/talk/store";
import { LocalTalkStore } from "../../src/lib/server/talk/store-local";
import { POST as postTurnRoute } from "../../src/app/api/talk/[id]/turns/route";
import { GET as getStateRoute } from "../../src/app/api/talk/[id]/route";
import { POST as postJoinRoute } from "../../src/app/api/talk/[id]/join/route";
import { POST as postCreateRoute } from "../../src/app/api/talk/route";
import { newToken } from "../../src/lib/server/story/tokens";
import { AppError } from "../../src/lib/server/errors";
import { BusyError, SarvamError } from "../../src/lib/server/sarvam";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

// The routes import through the app's "@/" paths.
vi.mock("@/lib/contracts", () => import("../../src/lib/contracts"));
vi.mock("@/lib/server/errors", () => import("../../src/lib/server/errors"));
vi.mock("@/lib/server/http", () => import("../../src/lib/server/http"));
vi.mock("@/lib/server/log", () => import("../../src/lib/server/log"));
vi.mock("@/lib/server/rate-limit", () => import("../../src/lib/server/rate-limit"));
vi.mock("@/lib/server/talk/service", () => import("../../src/lib/server/talk/service"));

const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const free = async () => {};
const question: Phrase = { te: "ఏం వండారు?", roman: "Em vandaaru?", en: "What did you cook?" };
const spoken = () => ({ bytes: silentWav(2), durationMs: 2000, envelope: { fps: 25, values: [0.2, 0.5] } });

function ready(from: TalkSide, extra: Partial<Extract<Carried, { kind: "ready" }>> = {}): Carried {
  const te = { lang: "te-IN" as const, text: "భోజనం చేశారా?", roman: "Bhojanam chesaaraa?" };
  const en = { lang: "en-IN" as const, text: "Have you eaten?", roman: null };
  return {
    kind: "ready",
    heard: from === "young" ? en : te,
    said: from === "young" ? te : en,
    own: false,
    backEn: from === "young" ? "Did you eat?" : null,
    spoken: spoken(),
    question: Promise.resolve(from === "elder" ? question : null),
    ...extra,
  };
}

/** A promise the test settles by hand, to hold a turn in the middle. */
function gate<T>() {
  let open!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (open = resolve));
  return { promise, open };
}

let parts: TalkParts & {
  carry: ReturnType<typeof vi.fn<Carry>>;
  answerAlone: ReturnType<typeof vi.fn<AnswerAlone>>;
  checkVoice: ReturnType<typeof vi.fn<CheckVoice>>;
  readLine: ReturnType<typeof vi.fn<ReadLine>>;
};
let dir: string;

function files(id: string): string[] {
  const folder = path.join(dir, "talks", id);
  return existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".bin")) : [];
}

/** A talk with both voices ready: young and elder tokens. */
async function readyTalk(mode: "together" | "alone" = "together") {
  const created = await createTalk({ mode, young: "Ravi", elder: mode === "together" ? elder : undefined });
  const elderToken = created.inviteToken ? newToken() : null;
  if (elderToken) await joinTalk(created.talkId, created.inviteToken, elderToken);
  await putVoice(created.talkId, created.youngToken, silentWav(8), free);
  if (elderToken) await putVoice(created.talkId, elderToken, silentWav(8), free);
  return { id: created.talkId, young: created.youngToken, elder: elderToken!, invite: created.inviteToken };
}

const record = async (id: string) => (await getTalkStore().get(id))!;
const turnOf = async (id: string, turnId: string) => (await record(id)).turns.find((t) => t.id === turnId)!;

beforeEach(() => {
  dir = useTempData();
  setLedger(new LocalLedger(path.join(dir, "ledger.json")));
  setTalkStore(undefined);
  parts = {
    carry: vi.fn<Carry>(async (input: CarryInput) => ready(input.from)),
    makeLine: (side) => ({ words: { lang: side === "young" ? "en-IN" : "te-IN", text: `line for ${side}`, roman: null }, mustHear: ["mango", "kite"] }),
    checkVoice: vi.fn<CheckVoice>(async () => ({ ok: true })),
    readLine: vi.fn<ReadLine>(async () => silentWav(3)),
    answerAlone: vi.fn<AnswerAlone>(async () => ({
      heard: { lang: "te-IN", text: "పప్పు చేశాను.", roman: "Pappu chesaanu." },
      said: { lang: "en-IN", text: "I made dal.", roman: null },
      spoken: spoken(),
      original: silentWav(2),
      question: Promise.resolve(question),
    })),
    voiceSample: (b) => b,
  };
  setTalkParts(parts);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setTalkParts(undefined);
  setLedger(undefined);
});

describe("tokens and joining", () => {
  it("keeps only hashes, and an unknown talk, a wrong token and no token all look the same", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const text = JSON.stringify(await record(t.talkId));
    expect(text).not.toContain(t.youngToken);
    expect(text).not.toContain(t.inviteToken);
    const errors = await Promise.all([
      readState(t.talkId, "wrong", null).catch((e) => e),
      readState(t.talkId, null, null).catch((e) => e),
      readState("unknownTalk123", t.youngToken, null).catch((e) => e),
      readState("../../etc", t.youngToken, null).catch((e) => e),
    ]);
    for (const e of errors) expect({ code: e.code, message: e.message }).toEqual({ code: errors[0].code, message: errors[0].message });
    expect(errors[0].code).toBe("not_found");
  });

  it("lets the invite be looked at without changing anything, traded once, and then open nothing", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const before = await record(t.talkId);
    expect(await readInvite(t.talkId, t.inviteToken)).toEqual({ young: "Ravi", elder, open: true });
    expect((await record(t.talkId)).rev).toBe(before.rev);
    // The invite is not a token for anything else, and the young token is not an invite.
    await expect(readState(t.talkId, t.inviteToken, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(joinTalk(t.talkId, t.youngToken, newToken())).rejects.toMatchObject({ code: "not_found" });
    // Nobody can make the young one's token, or the invite itself, the elder's.
    await expect(joinTalk(t.talkId, t.inviteToken, t.youngToken)).rejects.toMatchObject({ code: "bad_request" });
    await expect(joinTalk(t.talkId, t.inviteToken, t.inviteToken!)).rejects.toMatchObject({ code: "bad_request" });

    const [mine, theirs] = [newToken(), newToken()];
    const [a, b] = await Promise.allSettled([joinTalk(t.talkId, t.inviteToken, mine), joinTalk(t.talkId, t.inviteToken, theirs)]);
    expect([a, b].filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect([a, b].find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
    const elderToken = a.status === "fulfilled" ? mine : theirs;
    const other = elderToken === mine ? theirs : mine;

    // A lost answer: the same phone asks again with its own token and is let in again. Any other is refused.
    await expect(joinTalk(t.talkId, t.inviteToken, elderToken)).resolves.toBeUndefined();
    await expect(joinTalk(t.talkId, t.inviteToken, other)).rejects.toMatchObject({ code: "conflict" });
    await expect(readState(t.talkId, other, null)).rejects.toMatchObject({ code: "not_found" });
    // A spent invite says only that, without the names.
    const looked = await readInvite(t.talkId, t.inviteToken).catch((e: Error & { code: string }) => e);
    expect(looked).toMatchObject({ code: "conflict" });
    expect(JSON.stringify({ message: (looked as Error).message })).not.toMatch(/Ravi|అమ్మమ్మ|Ammamma/);
    const state = (await readState(t.talkId, elderToken, null))!;
    expect(state).toMatchObject({ you: "elder", elder: { joined: true, voiceReady: false }, line: { text: "line for elder" } });
    expect(JSON.stringify(await record(t.talkId))).not.toContain(elderToken);
  });

  it("answers POST /join with 204, the same token twice, and conflict for another", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const ctx = { params: Promise.resolve({ id: t.talkId }) };
    const join = (elderToken: string, body?: string) =>
      postJoinRoute(new Request(`http://x/api/talk/${t.talkId}/join`, { method: "POST", headers: { "x-tiffin-token": t.inviteToken! }, body: body ?? JSON.stringify({ elderToken }) }), ctx);
    const token = newToken();
    expect((await join(token)).status).toBe(204);
    expect((await join(token)).status).toBe(204);
    expect((await join(newToken())).status).toBe(409);
    expect((await join("", "not json")).status).toBe(400);
    expect((await join("short")).status).toBe(400);
  });

  it("marks the young one joined on their first look, and answers nothing new with null", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const first = (await readState(t.talkId, t.youngToken, null))!;
    expect(first.young.joined).toBe(true);
    expect(await readState(t.talkId, t.youngToken, first.rev)).toBeNull();
    expect((await readState(t.talkId, t.youngToken, first.rev - 1))!.rev).toBe(first.rev);
  });

  it("answers the poll with 204 and no-store, and the state with no-store", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const ctx = { params: Promise.resolve({ id: t.talkId }) };
    const get = (rev?: number) => getStateRoute(new Request(`http://x/api/talk/${t.talkId}${rev === undefined ? "" : `?rev=${rev}`}`, { headers: { "x-tiffin-token": t.youngToken } }), ctx);
    const full = await get();
    expect(full.status).toBe(200);
    expect(full.headers.get("cache-control")).toBe("no-store");
    const { rev } = await full.json();
    const same = await get(rev);
    expect(same.status).toBe(204);
    expect(same.headers.get("cache-control")).toBe("no-store");
  });

  it("has no invite in alone, where she is the made-up Ammamma and always there", async () => {
    const t = await createTalk({ mode: "alone", young: "Ravi" });
    expect(t.inviteToken).toBeNull();
    const state = (await readState(t.talkId, t.youngToken, null))!;
    expect(state.elder).toMatchObject({ te: "అమ్మమ్మ", roman: "Ammamma", joined: true, voiceReady: true });
    expect((await record(t.talkId)).lines.elder).toBeNull();
  });
});

describe("the voice line", () => {
  it("refuses what is not a WAV, too long, and too short without a paid check", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    await expect(putVoice(t.talkId, t.youngToken, new TextEncoder().encode("not a recording at all"), free)).rejects.toMatchObject({ code: "bad_request" });
    await expect(putVoice(t.talkId, t.youngToken, silentWav(16), free)).rejects.toMatchObject({ code: "too_long" });
    expect(await putVoice(t.talkId, t.youngToken, silentWav(4), free)).toEqual({ ok: false, reason: "too_short" });
    expect(parts.checkVoice).not.toHaveBeenCalled();
  });

  it("keeps nothing of a refused clip, and keeps an accepted one with its consent", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    parts.checkVoice.mockResolvedValueOnce({ ok: false, reason: "line_not_heard" });
    expect(await putVoice(t.talkId, t.youngToken, silentWav(8), free)).toEqual({ ok: false, reason: "line_not_heard" });
    expect(files(t.talkId)).toEqual([]);
    expect(await putVoice(t.talkId, t.youngToken, silentWav(8), free)).toEqual({ ok: true, reason: null });
    const voice = (await record(t.talkId)).voices.young!;
    expect(voice).toMatchObject({ line: "line for young", durationMs: 8000 });
    expect(Date.parse(voice.consentAt)).toBeGreaterThan(0);
    expect((await readState(t.talkId, t.youngToken, null))!.line).toBeNull();
    await expect(putVoice(t.talkId, t.youngToken, silentWav(8), free)).rejects.toMatchObject({ code: "conflict" });
  });

  it("keeps exactly one of two clips accepted at the same time, and deletes the other", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const results = await Promise.allSettled([
      putVoice(t.talkId, t.youngToken, silentWav(8), free),
      putVoice(t.talkId, t.youngToken, silentWav(9), free),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
    expect(files(t.talkId)).toEqual([`${(await record(t.talkId)).voices.young!.file}.bin`]);
  });

  it("never gives anyone the other person's sample, and reads the line aloud once", async () => {
    const t = await readyTalk();
    const r = await record(t.id);
    // No route takes a file name: turn audio is looked up by turn, and the line by side.
    await expect(turnAudio(t.id, t.young, r.voices.elder!.file, "voice")).rejects.toMatchObject({ code: "not_found" });
    await lineAudio(t.id, t.young, free);
    await lineAudio(t.id, t.young, async () => { throw new Error("no second paid reading"); });
    expect(parts.readLine).toHaveBeenCalledTimes(1);
  });
});

describe("turns", () => {
  it("waits for both voices", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    await putVoice(t.talkId, t.youngToken, silentWav(8), free);
    await expect(sendTurn(t.talkId, t.youngToken, "key-00001", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "conflict" });
    expect(parts.carry).not.toHaveBeenCalled();
  });

  it("shows each side only its part: backEn to the speaker, the question to the young one", async () => {
    const t = await readyTalk();
    const young = await sendTurn(t.id, t.young, "key-young-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(young).toMatchObject({ status: "ready", backEn: "Did you eat?", said: { lang: "te-IN" } });
    const elderView = (await readState(t.id, t.elder, null))!.turns[0]!;
    expect(elderView).toMatchObject({ status: "ready", backEn: null, said: { lang: "te-IN" }, voiceMs: 2000 });

    const fromElder = await sendTurn(t.id, t.elder, "key-elder-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(fromElder).toMatchObject({ status: "ready", question: null });
    const forYoung = (await readState(t.id, t.young, null))!.turns[1]!;
    expect(forYoung.question).toEqual(question);
    // Context for the next turn: both finished turns, in both languages.
    await sendTurn(t.id, t.young, "key-young-2", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(parts.carry.mock.calls[2]![0].recent).toEqual([
      { from: "young", te: "భోజనం చేశారా?", en: "Have you eaten?" },
      { from: "elder", te: "భోజనం చేశారా?", en: "Have you eaten?" },
    ]);
    expect(parts.carry.mock.calls[2]![0].asked).toEqual([question.te]);
    // Both hear a ready turn, and the elder's own words.
    expect((await turnAudio(t.id, t.young, fromElder.id, "original")).mime).toBe("audio/wav");
    expect((await turnAudio(t.id, t.elder, fromElder.id, "voice")).mime).toBe("audio/wav");
  });

  it("leaves an own turn whose meaning is not certain out of the context", async () => {
    const t = await readyTalk();
    parts.carry.mockResolvedValueOnce(ready("young", { own: true, heard: { lang: "te-IN", text: "తిన్నారా?", roman: "Tinnaaraa?" }, said: null, backEn: null }));
    const own = await sendTurn(t.id, t.young, "key-own-01", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(own).toMatchObject({ status: "ready", own: true, said: null });
    await sendTurn(t.id, t.elder, "key-elder-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(parts.carry.mock.calls[1]![0].recent).toEqual([]);
  });

  it("tells the speaker of an again turn why, the listener only that it is coming again, and keeps no audio of it", async () => {
    const t = await readyTalk();
    parts.carry.mockResolvedValueOnce({ kind: "again", reason: "not_sure", heard: { lang: "te-IN", text: "ఏదో", roman: "Edo" } });
    const turn = await sendTurn(t.id, t.elder, "key-again-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(turn).toMatchObject({ status: "again", reason: "not_sure", heard: { text: "ఏదో" } });
    const listener = (await readState(t.id, t.young, null))!.turns[0]!;
    expect(listener).toMatchObject({ status: "again", reason: null, heard: null, said: null, question: null });
    for (const token of [t.young, t.elder]) {
      for (const kind of ["voice", "original"] as const) await expect(turnAudio(t.id, token, turn.id, kind)).rejects.toMatchObject({ code: "not_found" });
    }
    expect(files(t.id).filter((f) => f.startsWith("turn-"))).toEqual([]);
  });

  it("marks a turn failed when carrying it throws", async () => {
    const t = await readyTalk();
    parts.carry.mockRejectedValueOnce(new Error("boom"));
    expect(await sendTurn(t.id, t.young, "key-fail-01", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "again", reason: "failed" });
  });

  it("tells the phone about the budget, a pause or a busy service as such, and gives the turn back", async () => {
    const t = await readyTalk();
    const refusals = [
      new AppError("budget", "Tiffin has used its budget for now."),
      new AppError("paused", "Paused."),
      new BusyError(429),
      new SarvamError(402, "insufficient_credits"),
    ];
    for (const [i, err] of refusals.entries()) {
      parts.carry.mockRejectedValueOnce(err);
      const code = err instanceof SarvamError ? "SarvamError" : (err as AppError).code;
      await expect(sendTurn(t.id, t.young, `key-refused-${i}`, { bytes: silentWav(3), durationMs: 3000 }, free).catch((e) => e.code ?? e.name)).resolves.toBe(code);
    }
    expect((await record(t.id)).turns).toEqual([]);
    // The same key later is a new turn, not the refusal again.
    expect(await sendTurn(t.id, t.young, "key-refused-0", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "ready" });
  });

  it("returns the same turn for a repeated key, before limits and without paying twice", async () => {
    const t = await readyTalk();
    const first = await sendTurn(t.id, t.young, "key-same-01", { bytes: silentWav(3), durationMs: 3000 }, free);
    const full = async () => { throw new Error("limits must not be reached"); };
    const again = await sendTurn(t.id, t.young, "key-same-01", { bytes: silentWav(3), durationMs: 3000 }, full);
    expect(again).toEqual(first);
    expect(parts.carry).toHaveBeenCalledTimes(1);
  });

  it("returns the working turn for a key repeated while it is still working, and refuses a second turn from that side", async () => {
    const t = await readyTalk();
    const hold = gate<Carried>();
    parts.carry.mockReturnValueOnce(hold.promise);
    const running = sendTurn(t.id, t.young, "key-slow-01", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(1));
    expect(await sendTurn(t.id, t.young, "key-slow-01", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "working" });
    await expect(sendTurn(t.id, t.young, "key-slow-02", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "conflict" });
    // The other side may speak meanwhile.
    expect(await sendTurn(t.id, t.elder, "key-elder-1", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "ready" });
    hold.open(ready("young"));
    expect(await running).toMatchObject({ status: "ready" });
    expect(parts.carry).toHaveBeenCalledTimes(2);
  });

  it("stops at 60 turns", async () => {
    const t = await readyTalk();
    const done: StoredTurn = { ...(await record(t.id)).turns[0]!, ...{
      id: "x", key: "k", from: "young", status: "again", reason: "failed", heard: null, said: null, own: false, backEn: null,
      question: null, voiceMs: null, envelope: null, startedAt: 0, files: null,
    } };
    await getTalkStore().update(t.id, (r) => ({ ...r, turns: Array.from({ length: 60 }, (_, i) => ({ ...done, id: `t${i}`, key: `k${i}` })) }));
    await expect(sendTurn(t.id, t.young, "key-late-01", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "conflict" });
  });

  it("keeps the turn when the phone hangs up, and its paid calls still go out", async () => {
    const t = await readyTalk();
    const hold = gate<void>();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ audio_b64: Buffer.from(silentWav(1)).toString("base64") })));
    parts.carry.mockImplementationOnce(async (input) => {
      await hold.promise;
      // A paid call after the hang-up: it must not be stopped.
      await speakAs(input.voice, "Have you eaten?", "en-IN");
      return ready("young");
    });
    const phone = new AbortController();
    const form = new FormData();
    form.set("audio", new Blob([silentWav(3) as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "turn.wav");
    form.set("key", "key-hangup-1");
    const request = new Request(`http://x/api/talk/${t.id}/turns`, { method: "POST", body: form, headers: { "x-tiffin-token": t.young }, signal: phone.signal });
    const response = postTurnRoute(request, { params: Promise.resolve({ id: t.id }) });
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(1));
    phone.abort();
    hold.open();
    expect((await response).status).toBe(200);
    const turn = (await record(t.id)).turns[0]!;
    expect(turn.status).toBe("ready");
    expect(files(t.id)).toContain(`${turn.files!.voice}.bin`);
  });

  it("writes a timed-out turn as failed with a new rev on the next read, and never lets the late result in", async () => {
    const t = await readyTalk();
    const hold = gate<Carried>();
    parts.carry.mockReturnValueOnce(hold.promise);
    const running = sendTurn(t.id, t.elder, "key-late-01", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(1));
    const seen = (await readState(t.id, t.young, null))!;
    expect(seen.turns[0]!.status).toBe("working");
    await getTalkStore().update(t.id, (r) => ({ ...r, turns: r.turns.map((x) => ({ ...x, startedAt: x.startedAt - 46_000 })) }));
    // The poll with the rev it already has must still see the change.
    const next = (await readState(t.id, t.young, seen.rev))!;
    expect(next.rev).toBeGreaterThan(seen.rev);
    expect(next.turns[0]).toMatchObject({ status: "again", reason: null });
    hold.open(ready("elder"));
    expect(await running).toMatchObject({ status: "again", reason: "failed" });
    expect((await record(t.id)).turns[0]!.status).toBe("again");
    expect(files(t.id).filter((f) => f.startsWith("turn-"))).toEqual([]);
  });
});

describe("late results", () => {
  it("writes a turn that finishes after its time as failed even when nobody looked meanwhile", async () => {
    const t = await readyTalk();
    const hold = gate<Carried>();
    parts.carry.mockReturnValueOnce(hold.promise);
    const running = sendTurn(t.id, t.young, "key-late-02", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(1));
    await getTalkStore().update(t.id, (r) => ({ ...r, turns: r.turns.map((x) => ({ ...x, startedAt: x.startedAt - 46_000 })) }));
    hold.open(ready("young"));
    expect(await running).toMatchObject({ status: "again", reason: "failed" });
    expect(files(t.id).filter((f) => f.startsWith("turn-"))).toEqual([]);
  });
});

describe("ending and expiry", () => {
  it("removes every file and the record, for both sides", async () => {
    const t = await readyTalk();
    await sendTurn(t.id, t.young, "key-end-001", { bytes: silentWav(3), durationMs: 3000 }, free);
    await lineAudio(t.id, t.elder, free);
    expect(files(t.id).length).toBeGreaterThan(3);
    await endTalk(t.id, t.elder);
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
    await expect(readState(t.id, t.young, null)).rejects.toMatchObject({ code: "not_found" });
  });

  it("leaves nothing behind when the talk is ended mid-turn, and starts no further paid call", async () => {
    const t = await readyTalk();
    const hold = gate<void>();
    const fetch = vi.fn(async () => jsonResponse({ audio_b64: Buffer.from(silentWav(1)).toString("base64") }));
    vi.stubGlobal("fetch", fetch);
    let refused: unknown = null;
    parts.carry.mockImplementationOnce(async (input) => {
      await hold.promise;
      refused = await speakAs(input.voice, "Have you eaten?", "en-IN").then(() => null, (e: unknown) => e);
      return ready("young");
    });
    const running = sendTurn(t.id, t.young, "key-mid-001", { bytes: silentWav(3), durationMs: 3000 }, free);
    // Wait for the work itself to be under way, not for time.
    await vi.waitFor(() => expect(parts.carry).toHaveBeenCalled());
    await endTalk(t.id, t.elder);
    hold.open();
    await expect(running).rejects.toMatchObject({ code: "not_found" });
    expect(refused).toBeInstanceOf(Error);
    expect(fetch).not.toHaveBeenCalled();
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
  });

  it("answers an expired talk with not_found even before the task comes, and removes it then", async () => {
    const t = await readyTalk();
    await getTalkStore().update(t.id, (r) => ({ ...r, expiresAt: new Date(Date.now() - 1000).toISOString() }));
    await expect(readState(t.id, t.young, null)).rejects.toMatchObject({ code: "not_found" });
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
  });

  it("removes a talk that expires while a turn is being carried, files and all", async () => {
    const t = await readyTalk();
    const hold = gate<Carried>();
    parts.carry.mockReturnValueOnce(hold.promise);
    const running = sendTurn(t.id, t.young, "key-exp-001", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(1));
    await getTalkStore().update(t.id, (r) => ({ ...r, expiresAt: new Date(Date.now() - 1).toISOString() }));
    hold.open(ready("young"));
    await expect(running).rejects.toMatchObject({ code: "not_found" });
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
  });

  it("finishes a removal that was cut short: the talk is closed first, and the next look removes it", async () => {
    const t = await readyTalk();
    const store = getTalkStore();
    vi.spyOn(store, "remove").mockRejectedValueOnce(new Error("bucket unavailable"));
    await expect(removeTalk(t.id)).rejects.toThrow("bucket unavailable");
    expect((await record(t.id)).closed).toBe(true);
    await expect(readState(t.id, t.young, null)).rejects.toMatchObject({ code: "not_found" });
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
    vi.restoreAllMocks();
  });

  it("does not make a talk when its removal cannot be scheduled", async () => {
    process.env.STORE = "cloud";
    setTalkStore(new LocalTalkStore());
    await expect(createTalk({ mode: "together", young: "Ravi", elder })).rejects.toThrow("Cloud Tasks is not configured");
    expect(existsSync(path.join(dir, "talks")) ? readdirSync(path.join(dir, "talks")) : []).toEqual([]);
    process.env.STORE = "local";
    setTalkStore(undefined);
  });
});

describe("alone", () => {
  it("shows the young turn ready with hers working in the same change, then her answer", async () => {
    const t = await readyTalk("alone");
    const hold = gate<Awaited<ReturnType<AnswerAlone>>>();
    parts.answerAlone.mockReturnValueOnce(hold.promise);
    const running = sendTurn(t.id, t.young, "key-alone-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns).toHaveLength(2));
    const mid = (await readState(t.id, t.young, null))!;
    expect(mid.turns.map((x) => [x.from, x.status])).toEqual([["young", "ready"], ["elder", "working"]]);
    // Nothing new from the young one until she has answered.
    await expect(sendTurn(t.id, t.young, "key-alone-2", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "conflict" });
    hold.open({
      heard: { lang: "te-IN", text: "పప్పు చేశాను.", roman: "Pappu chesaanu." },
      said: { lang: "en-IN", text: "I made dal.", roman: null },
      spoken: spoken(),
      original: silentWav(2),
      question: Promise.resolve(question),
    });
    expect(await running).toMatchObject({ from: "young", status: "ready" });
    const after = (await readState(t.id, t.young, null))!;
    expect(after.turns[1]).toMatchObject({ from: "elder", status: "ready", said: { text: "I made dal." }, question });
    expect(parts.answerAlone.mock.calls[0]![0]).toEqual([{ from: "young", te: "భోజనం చేశారా?", en: "Have you eaten?" }]);
    expect((await turnAudio(t.id, t.young, after.turns[1]!.id, "original")).mime).toBe("audio/wav");
  });

  it("fails her turn, never inventing one, when she has no answer", async () => {
    const t = await readyTalk("alone");
    parts.answerAlone.mockResolvedValueOnce(null);
    await sendTurn(t.id, t.young, "key-alone-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    const r = await record(t.id);
    expect(r.turns.map((x) => [x.from, x.status, x.reason])).toEqual([["young", "ready", null], ["elder", "again", "failed"]]);
    expect(stateFor(r, "young").turns[1]).toMatchObject({ status: "again", heard: null, said: null });
  });

  it("gives up on her answer at her deadline (25 s), and fails her turn", async () => {
    expect(TALK_WAITS.herMs).toBe(25_000);
    const t = await readyTalk("alone");
    TALK_WAITS.herMs = 200;
    try {
      parts.answerAlone.mockReturnValueOnce(new Promise(() => {}));
      await sendTurn(t.id, t.young, "key-alone-1", { bytes: silentWav(3), durationMs: 3000 }, free);
      expect((await record(t.id)).turns[1]).toMatchObject({ status: "again", reason: "failed" });
    } finally {
      TALK_WAITS.herMs = 25_000;
    }
  });
});

describe("limits", () => {
  it("counts turns per visitor and refuses past the limit, while a repeated key still gets its turn", async () => {
    process.env.LIMIT_TALK_TURNS_PER_VISITOR_HOUR = "2";
    const t = await readyTalk();
    const request = new Request("http://x/", { headers: { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` } });
    const take = () => takeLimits(publicLimits("talk_turn", request));
    await sendTurn(t.id, t.young, "key-lim-001", { bytes: silentWav(3), durationMs: 3000 }, take);
    await sendTurn(t.id, t.elder, "key-lim-002", { bytes: silentWav(3), durationMs: 3000 }, take);
    await expect(sendTurn(t.id, t.young, "key-lim-003", { bytes: silentWav(3), durationMs: 3000 }, take)).rejects.toMatchObject({ code: "rate_limited" });
    expect(await sendTurn(t.id, t.young, "key-lim-001", { bytes: silentWav(3), durationMs: 3000 }, take)).toMatchObject({ status: "ready" });
    delete process.env.LIMIT_TALK_TURNS_PER_VISITOR_HOUR;
  });

  it("has separate, generous limits for talks, turns, voices and lines", () => {
    const request = new Request("http://x/");
    expect(publicLimits("talk", request).map((l) => l.max)).toEqual([40, 300]);
    expect(publicLimits("talk_turn", request).map((l) => l.max)).toEqual([400, 4000]);
    expect(publicLimits("talk_voice", request)[0]!.key).toMatch(/^talk_voice:v:/);
    expect(publicLimits("talk_line", request)[0]!.key).toMatch(/^talk_line:v:/);
  });
});

describe("nothing paid once a talk has ended or its time is up", () => {
  const paid = () => {
    const fetch = vi.fn(async () => jsonResponse({ audio_b64: Buffer.from(silentWav(1)).toString("base64") }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("stops a question still being written when the talk ends after the turn is ready", async () => {
    const t = await readyTalk();
    const hold = gate<void>();
    const fetch = paid();
    parts.carry.mockImplementationOnce(async (input) =>
      ready("elder", { question: hold.promise.then(async () => { await speakAs(input.voice, "Example", "en-IN"); return question; }).catch(() => null) }),
    );
    const pending = sendTurn(t.id, t.elder, "key-q-0001", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(async () => expect((await record(t.id)).turns[0]?.status).toEqual("ready"));
    await endTalk(t.id, t.young);
    hold.open();
    await pending.catch(() => null);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops a question given up on after its wait", async () => {
    const t = await readyTalk();
    const hold = gate<void>();
    const fetch = paid();
    let late: Promise<unknown> = Promise.resolve();
    parts.carry.mockImplementationOnce(async (input) => {
      const q = hold.promise.then(() => speakAs(input.voice, "Example", "en-IN")).then(() => question, () => null);
      late = q;
      return ready("elder", { question: q });
    });
    TALK_WAITS.questionMs = 50;
    try {
      expect(await sendTurn(t.id, t.elder, "key-q-0002", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "ready" });
    } finally {
      TALK_WAITS.questionMs = 15_000;
    }
    hold.open();
    await late;
    expect(fetch).not.toHaveBeenCalled();
    expect((await record(t.id)).turns[0]!.question).toBeNull();
  });

  it("starts nothing when the talk ends while the sample is being read, before the first paid call", async () => {
    const t = await readyTalk();
    const store = getTalkStore();
    const getFile = store.getFile.bind(store);
    vi.spyOn(store, "getFile").mockImplementation(async (id, name) => {
      if (name.startsWith("voice-")) await endTalk(t.id, t.elder);
      return getFile(id, name);
    });
    await expect(sendTurn(t.id, t.young, "key-race-01", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "not_found" });
    expect(parts.carry).not.toHaveBeenCalled();
    expect(existsSync(path.join(dir, "talks", t.id))).toBe(false);
    vi.restoreAllMocks();
  });

  it("starts no paid call once the talk's time is up, even before anything has removed it", async () => {
    const t = await readyTalk();
    const fetch = paid();
    const hold = gate<void>();
    let refused: unknown = null;
    const until = Date.now() + 300;
    await getTalkStore().update(t.id, (r) => ({ ...r, expiresAt: new Date(until).toISOString() }));
    parts.carry.mockImplementationOnce(async (input) => {
      await hold.promise;
      refused = await speakAs(input.voice, "Have you eaten?", "en-IN").then(() => null, (e: unknown) => e);
      return ready("young");
    });
    const running = sendTurn(t.id, t.young, "key-time-01", { bytes: silentWav(3), durationMs: 3000 }, free);
    await vi.waitFor(() => expect(parts.carry).toHaveBeenCalled());
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(until + 20), { timeout: 2000 });
    hold.open();
    await expect(running).rejects.toMatchObject({ code: "not_found" });
    expect(refused).toBeInstanceOf(Error);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps no sample when the talk ends during the voice check", async () => {
    const t = await createTalk({ mode: "alone", young: "Kanna" });
    const hold = gate<void>();
    parts.checkVoice.mockImplementationOnce(async () => { await hold.promise; return { ok: true }; });
    const pending = putVoice(t.talkId, t.youngToken, silentWav(8), free);
    await vi.waitFor(() => expect(parts.checkVoice).toHaveBeenCalled());
    await endTalk(t.talkId, t.youngToken);
    hold.open();
    await expect(pending).rejects.toMatchObject({ code: "not_found" });
    expect(files(t.talkId)).toEqual([]);
  });
});

describe("writes that fail half-way", () => {
  it("removes the original when the voice write fails, and fails the turn", async () => {
    const t = await readyTalk();
    const store = getTalkStore();
    const put = store.putFile.bind(store);
    const saved = gate<void>();
    vi.spyOn(store, "putFile").mockImplementation(async (id, name, data) => {
      if (name.endsWith("voice")) { await saved.promise; throw new Error("write failed"); }
      await put(id, name, data);
      saved.open();
    });
    await expect(sendTurn(t.id, t.young, "key-part-01", { bytes: silentWav(2), durationMs: 2000 }, free)).rejects.toThrow("write failed");
    vi.restoreAllMocks();
    expect(files(t.id).filter((f) => f.startsWith("turn-"))).toEqual([]);
    expect((await record(t.id)).turns[0]).toMatchObject({ status: "again", reason: "failed", files: null });
  });

  it("keeps the files of a turn whose change was made although its answer was lost", async () => {
    const t = await readyTalk();
    const store = getTalkStore();
    const update = store.update.bind(store);
    let lost = false;
    vi.spyOn(store, "update").mockImplementation(async (id, fn) => {
      const r = await update(id, fn);
      if (!lost && r?.turns.some((x) => x.status === "ready")) { lost = true; throw new Error("deadline exceeded"); }
      return r;
    });
    await expect(sendTurn(t.id, t.young, "key-part-02", { bytes: silentWav(2), durationMs: 2000 }, free)).rejects.toThrow("deadline exceeded");
    vi.restoreAllMocks();
    const turn = (await record(t.id)).turns[0]!;
    expect(turn.status).toBe("ready");
    expect(files(t.id)).toEqual(expect.arrayContaining([`${turn.files!.voice}.bin`, `${turn.files!.original}.bin`]));
  });

  it("removes a sample whose write failed, and keeps no voice", async () => {
    const t = await createTalk({ mode: "alone", young: "Ravi" });
    const store = getTalkStore();
    const put = store.putFile.bind(store);
    vi.spyOn(store, "putFile").mockImplementation(async (id, name, data) => {
      await put(id, name, data);
      throw new Error("answer lost");
    });
    await expect(putVoice(t.talkId, t.youngToken, silentWav(8), free)).rejects.toThrow("answer lost");
    vi.restoreAllMocks();
    expect(files(t.talkId)).toEqual([]);
    expect((await record(t.talkId)).voices.young).toBeNull();
  });

  it("removes a line whose write failed", async () => {
    const t = await createTalk({ mode: "alone", young: "Ravi" });
    const store = getTalkStore();
    const put = store.putFile.bind(store);
    vi.spyOn(store, "putFile").mockImplementation(async (id, name, data) => {
      await put(id, name, data);
      throw new Error("answer lost");
    });
    await expect(lineAudio(t.talkId, t.youngToken, free)).rejects.toThrow("answer lost");
    vi.restoreAllMocks();
    expect(files(t.talkId)).toEqual([]);
  });

  it("sweeps local talks past their time, closed, or without a record, and keeps the rest", async () => {
    const old = await createTalk({ mode: "alone", young: "Ravi" });
    const shut = await createTalk({ mode: "alone", young: "Ravi" });
    const live = await createTalk({ mode: "alone", young: "Ravi" });
    await lineAudio(old.talkId, old.youngToken, free);
    await getTalkStore().update(old.talkId, (r) => ({ ...r, expiresAt: new Date(Date.now() - 1).toISOString() }));
    await getTalkStore().update(shut.talkId, (r) => ({ ...r, closed: true }));
    const orphan = path.join(dir, "talks", "orphanTalk01");
    mkdirSync(orphan, { recursive: true });
    writeFileSync(path.join(orphan, "voice-young-x.bin"), "x");
    expect(await new LocalTalkStore().sweep()).toBe(3);
    expect(readdirSync(path.join(dir, "talks"))).toEqual([live.talkId]);
  });
});

describe("what comes in", () => {
  const create = (body: string, headers: Record<string, string> = {}) =>
    postCreateRoute(new Request("http://test/api/talk", { method: "POST", body, headers }));

  it("caps the body whatever the headers say", async () => {
    expect((await create(JSON.stringify({ mode: "alone", young: "A", extra: "X".repeat(9000) }))).status).toBe(413);
    expect((await create("{", { "content-length": "1" })).status).toBe(400);
  });

  it("takes only usable names, trimmed, each in its own script", async () => {
    const make = (young: string, e?: { te: string; roman: string }) => create(JSON.stringify({ mode: e ? "together" : "alone", young, ...(e ? { elder: e } : {}) }));
    expect((await make("A", { te: "", roman: "" })).status).toBe(400);
    expect((await make("Ravi", { te: "Ammamma", roman: "Ammamma" })).status).toBe(400);
    expect((await make("Ravi", { te: "అమ్మమ్మ", roman: "అమ్మమ్మ" })).status).toBe(400);
    expect((await make("Ravi", { te: "అ".repeat(41), roman: "Ammamma" })).status).toBe(400);
    expect((await make("   ")).status).toBe(400);
    expect((await make("12345")).status).toBe(400);
    const ok = await make("  Ravi   Kumar ", { te: " అమ్మమ్మ ", roman: " Ammamma " });
    expect(ok.status).toBe(201);
    const r = await record((await ok.json()).talkId);
    expect([r.young, r.elder.te, r.elder.roman]).toEqual(["Ravi Kumar", "అమ్మమ్మ", "Ammamma"]);
  });

  it("measures a WAV by its frames, and refuses one whose header disagrees with itself", () => {
    expect(checkTurn(silentWav(3), "abcdefgh").clip.durationMs).toBe(3000);
    const lying = silentWav(30);
    const v = new DataView(lying.buffer, lying.byteOffset);
    v.setUint32(28, v.getUint32(28, true) * 2, true);
    expect(() => checkTurn(lying, "abcdefgh")).toThrow();
    const stereoClaim = silentWav(3);
    new DataView(stereoClaim.buffer, stereoClaim.byteOffset).setUint16(22, 2, true);
    expect(() => checkTurn(stereoClaim, "abcdefgh")).toThrow();
    expect(() => checkTurn(silentWav(21), "abcdefgh")).toThrow(expect.objectContaining({ code: "too_long" }));
  });

  it("answers a broken multipart body with 400", async () => {
    const t = await readyTalk();
    const res = await postTurnRoute(
      new Request(`http://x/api/talk/${t.id}/turns`, { method: "POST", body: "--x\r\nnonsense", headers: { "x-tiffin-token": t.young, "content-type": "multipart/form-data; boundary=x" } }),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(res.status).toBe(400);
  });

  it("gives the turn's key to its speaker only", async () => {
    const t = await readyTalk();
    expect(await sendTurn(t.id, t.young, "key-mine-01", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ key: "key-mine-01" });
    expect((await readState(t.id, t.young, null))!.turns[0]!.key).toBe("key-mine-01");
    expect((await readState(t.id, t.elder, null))!.turns[0]).not.toHaveProperty("key");
  });
});

describe("a talk fits one Firestore document", () => {
  it("keeps long voices to 500 envelope values in hundredths, keeping their peaks and whole length", () => {
    const values = Array.from({ length: 60 * 25 }, (_, i) => (i === 700 ? 1 : 0.123456));
    const e = boundEnvelope({ fps: 25, values });
    expect(e.values).toHaveLength(500);
    expect(e.values.length / e.fps).toBeCloseTo(60);
    expect(e.values).toContain(1);
    expect(new Set(e.values)).toEqual(new Set([0.12, 1]));
    expect(boundEnvelope({ fps: 25, values: [0.5, 0.25] })).toEqual({ fps: 25, values: [0.5, 0.25] });
  });

  it("stays under 1 MiB on the wire with 60 long turns, as Firestore encodes it", async () => {
    const t = await readyTalk();
    const r = await record(t.id);
    const db = new Firestore({ projectId: "test" }) as unknown as { _serializer: { encodeFields(o: object): unknown } };
    const Doc = createRequire(import.meta.url)("../../node_modules/@google-cloud/firestore/build/protos/firestore_v1_proto_api.js").google.firestore.v1.Document;
    r.turns = Array.from({ length: 60 }, (_, i) => ({
      id: String(i).padStart(16, "0"), key: "a".repeat(32), from: "young", status: "ready", reason: null,
      heard: { text: "a".repeat(300), lang: "en-IN", roman: null }, said: { text: "అ".repeat(400), lang: "te-IN", roman: "a".repeat(450) },
      own: false, backEn: "x".repeat(300), question: null, voiceMs: 60_000,
      envelope: boundEnvelope({ fps: 25, values: Array(60 * 25).fill(0.45) }), startedAt: Date.now(), files: { voice: "v".repeat(27), original: "o".repeat(30) },
    }));
    const wire = Doc.encode({ fields: db._serializer.encodeFields(r) }).finish().length;
    expect(wire).toBeLessThan(1_048_576);
    expect(docBytes(r)).toBeLessThan(DOC_MAX_BYTES);
  });

  it("refuses a new turn, and never writes one, that would pass the size a talk may have", async () => {
    const t = await readyTalk();
    const big: StoredTurn = {
      id: "big", key: "big", from: "young", status: "ready", reason: null, heard: { lang: "en-IN", text: "a".repeat(100_000), roman: null },
      said: null, own: true, backEn: null, question: null, voiceMs: 1, envelope: null, startedAt: 0, files: null,
    };
    await getTalkStore().update(t.id, (r) => ({ ...r, turns: Array.from({ length: 9 }, (_, i) => ({ ...big, id: `b${i}`, key: `b${i}` })) }));
    await expect(sendTurn(t.id, t.young, "key-size-01", { bytes: silentWav(3), durationMs: 3000 }, free)).rejects.toMatchObject({ code: "conflict" });
    // Just under the line for starting, a turn whose words would pass it is written as failed instead.
    await getTalkStore().update(t.id, (r) => ({ ...r, turns: r.turns.slice(0, 8) }));
    parts.carry.mockResolvedValueOnce(ready("young", { heard: { lang: "en-IN", text: "b".repeat(120_000), roman: null } }));
    expect(await sendTurn(t.id, t.young, "key-size-02", { bytes: silentWav(3), durationMs: 3000 }, free)).toMatchObject({ status: "again", reason: "failed" });
    expect(docBytes(await record(t.id))).toBeLessThan(DOC_MAX_BYTES);
  });
});

describe("local store", () => {
  it("never brings back a talk removed while a change to it was being written, nor writes files into it", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const store = new LocalTalkStore();
    const get = store.get.bind(store);
    let removing: Promise<void> | null = null;
    let reads = 0;
    vi.spyOn(store, "get").mockImplementation(async (id) => {
      const r = await get(id);
      if (++reads === 2) {
        removing = store.remove(id);
        await new Promise((done) => setTimeout(done, 80));
      }
      return r;
    });
    await store.update(t.talkId, (r: TalkRecord) => ({ ...r, young: "late" }));
    await removing;
    expect(await get(t.talkId)).toBeNull();
    await store.putFile(t.talkId, "late", { bytes: new Uint8Array([1]), mime: "audio/wav" });
    expect(await store.getFile(t.talkId, "late")).toBeNull();
    vi.restoreAllMocks();
  });
});
