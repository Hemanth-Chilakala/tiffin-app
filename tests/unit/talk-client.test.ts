import { afterEach, describe, expect, it, vi } from "vitest";
import type { TalkState, TalkTurn } from "../../src/lib/contracts";
import { readWav } from "../../scripts/wav";
import { canRecord, goneReason, initialPhone, nextVoice, phaseOf, talkReducer, troubleOf } from "../../src/lib/client/talk/machine";
import { finishClip, wavBlob } from "../../src/lib/client/talk/wav";
import { elderLink, elderToken, forgetTalk, rememberElder, savedTalk, saveTalk, youngLink } from "../../src/lib/client/talk/links";
import { listeningTab } from "../../src/lib/client/talk/playback";

const state: TalkState = {
  id: "abc", rev: 4, mode: "together", you: "young",
  young: { name: "Kanna", joined: true, voiceReady: true },
  elder: { te: "A", roman: "A", joined: true, voiceReady: true },
  line: null, turns: [], expiresAt: "2026-12-27T08:00:00Z",
};
const turn = (id: string, from: TalkTurn["from"], status: TalkTurn["status"] = "ready"): TalkTurn =>
  ({ id, from, status, reason: null, heard: null, said: null, own: false, backEn: null, question: null, voiceMs: null, envelope: null });
const ready = talkReducer(initialPhone, { type: "poll", state });
const heard = new Set<string>();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the phone", () => {
  it("reads only its own line, shows permission first and waits for both voices", () => {
    const missing = { ...state, young: { ...state.young, voiceReady: false }, elder: { ...state.elder, voiceReady: false } };
    const p = { ...ready, state: missing };
    expect(phaseOf(p)).toBe("needs_voice");
    expect(canRecord(p, "turn")).toBe(false);
    const asking = talkReducer(p, { type: "open", clip: "line" });
    expect(phaseOf(asking)).toBe("asking_mic");
    const recording = talkReducer(asking, { type: "clock", elapsedMs: 7000 });
    expect(phaseOf(recording)).toBe("reading");
    const checking = talkReducer(recording, { type: "send", clip: "line" });
    expect(phaseOf(checking)).toBe("checking_voice");
    const again = talkReducer(checking, { type: "sent", trouble: "line_not_heard" });
    expect(troubleOf(again)).toBe("line_not_heard");
    expect(phaseOf(again)).toBe("needs_voice");
    expect(phaseOf({ ...ready, state: { ...missing, young: state.young } })).toBe("waiting_for_them");
    expect(phaseOf({ ...ready, state: { ...missing, young: state.young, mode: "alone" } })).toBe("ready");
  });

  it("keeps newer revisions, recovers on 204, and never revives a closed talk", () => {
    const firstFailure = talkReducer(initialPhone, { type: "offline" });
    expect(troubleOf(firstFailure)).toBe("offline");
    expect(troubleOf(talkReducer(firstFailure, { type: "poll", state }))).toBeNull();
    expect(talkReducer(initialPhone, { type: "gone", reason: "invalid" }).connection).toBe("invalid");
    const lost = talkReducer(ready, { type: "offline" });
    expect(troubleOf(lost)).toBe("offline");
    expect(talkReducer(lost, { type: "poll", state: null })).toEqual(ready);
    expect(talkReducer(ready, { type: "poll", state: { ...state, rev: 2 } })).toEqual(ready);
    expect(goneReason(state, Date.parse(state.expiresAt))).toBe("expired");
    expect(goneReason(state, 0)).toBe("ended");
    expect(goneReason(null, 0)).toBe("invalid");
    const ending = talkReducer(ready, { type: "end" });
    expect(ending.connection).toBe("ok");
    expect(talkReducer(ending, { type: "end_failed" }).connection).toBe("ok");
    for (const reason of ["ended", "expired", "left"] as const) {
      const over = talkReducer(ending, { type: "gone", reason });
      expect(talkReducer(over, { type: "poll", state })).toBe(over);
      expect(talkReducer(over, { type: "offline" })).toBe(over);
      expect(talkReducer(over, { type: "open", clip: "turn" })).toBe(over);
    }
  });

  it("plays ready incoming turns in order, never failed ones, and waits during a hold", () => {
    const turns = [turn("a", "young"), turn("b", "elder", "again"), turn("c", "elder"), turn("d", "elder")];
    const p = { ...ready, state: { ...state, turns } };
    const hold = talkReducer(p, { type: "open", clip: "turn" });
    expect(nextVoice(hold, heard)).toBeNull();
    expect(nextVoice(talkReducer(hold, { type: "clock", elapsedMs: 50 }), heard)).toBeNull();
    const sending = talkReducer(hold, { type: "send", clip: "turn" });
    expect(nextVoice(sending, heard)).toBe("c");
    const playing = talkReducer(sending, { type: "play", sound: { turnId: "c", kind: "voice" } });
    expect(nextVoice(playing, heard)).toBeNull();
    expect(talkReducer(playing, { type: "blocked" }).tapToHear).toBe(true);
    expect(nextVoice(p, new Set(["c"]))).toBe("d");
    expect(nextVoice(p, new Set(["c", "d"]))).toBeNull();
    expect(nextVoice({ ...p, state: { ...p.state, you: "elder" } }, heard)).toBe("a");
  });

  it("holds later answers behind a working turn, including one's own in alone", () => {
    const alone = { ...state, mode: "alone" as const };
    const working = { ...ready, state: { ...alone, turns: [turn("a", "young", "working"), turn("b", "elder")] } };
    expect(nextVoice(working, heard)).toBeNull();
    const waiting = { ...ready, state: { ...alone, turns: [turn("a", "young"), turn("b", "elder", "working")] } };
    expect(phaseOf(waiting)).toBe("waiting_for_them");
    expect(nextVoice(waiting, heard)).toBe("a");
    const done = { ...ready, state: { ...alone, turns: [turn("a", "young"), turn("b", "elder")] } };
    expect(nextVoice(done, new Set(["a"]))).toBe("b");
  });
});

describe("WAV", () => {
  it("clips signed samples and writes mono 16-bit PCM", async () => {
    const blob = wavBlob(Float32Array.of(-2, -0.5, 0, 0.5, 2), 24000);
    expect(blob.type).toBe("audio/wav");
    expect(readWav(new Uint8Array(await blob.arrayBuffer()))).toEqual({
      sampleRate: 24000, samples: Int16Array.of(-32768, -16384, 0, 16384, 32767),
    });
  });
  it.each([["line", 24000, 5, 15], ["turn", 16000, 0.6, 20]] as const)("enforces the %s range and rejects silence", async (kind, rate, min, max) => {
    expect(await finishClip(kind, new Float32Array(min * rate - 1).fill(1), rate)).toBe("too_short");
    expect(await finishClip(kind, new Float32Array(min * rate), rate)).toBe("silent");
    expect(await finishClip(kind, new Float32Array(min * rate).fill(0.1), rate)).toBeInstanceOf(Blob);
    const blob = await finishClip(kind, new Float32Array((max + 1) * rate).fill(0.1), rate) as Blob;
    const wav = readWav(new Uint8Array(await blob.arrayBuffer()));
    expect(wav.sampleRate).toBe(rate);
    expect(wav.samples).toHaveLength(max * rate);
  });
});

function store() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
}

it("keeps invitations separate from phone tokens, forgets ended talks and expires old links", () => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", store());
  vi.stubGlobal("sessionStorage", store());
  const created = { talkId: "abc", youngToken: "young", inviteToken: "invite" };
  expect(youngLink("", created)).toBe("/talk/abc#young");
  expect(elderLink("", created)).toBe("/talk/abc/join#invite");
  expect(elderLink("", { ...created, inviteToken: null })).toBeNull();
  saveTalk(created);
  rememberElder("abc", "claimed");
  expect(elderToken("abc")).toBe("claimed");
  expect(elderToken("other")).toBeNull();
  forgetTalk("other");
  expect(savedTalk()).toEqual(created);
  forgetTalk("abc");
  expect(savedTalk()).toBeNull();
  saveTalk(created);
  vi.advanceTimersByTime(7200001);
  expect(savedTalk()).toBeNull();
  expect(elderToken("abc")).toBeNull();
});

it("remembers heard IDs after reload and only lets the latest tab play", () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", store());
  const first = listeningTab(state, vi.fn());
  first.mark("one");
  const second = listeningTab(state, vi.fn());
  expect(first.owns()).toBe(false);
  expect(second.owns()).toBe(true);
  expect(second.heard.has("one")).toBe(true);
  const delayed = listeningTab(state, vi.fn(), 1);
  expect(delayed.owns()).toBe(false);
  expect(second.owns()).toBe(true);
  delayed.close(false);
  first.close(false);
  second.close(true);
  const reopened = listeningTab(state, vi.fn());
  expect(reopened.heard.size).toBe(0);
  reopened.close(true);
});

it("keeps the invitation for this visit when storage is unavailable", () => {
  vi.stubGlobal("sessionStorage", undefined);
  const created = { talkId: "abc", youngToken: "young", inviteToken: "invite" };
  saveTalk(created);
  expect(savedTalk()).toEqual(created);
  forgetTalk("abc");
  expect(savedTalk()).toBeNull();
});

it("takes the speaker back on focus and reads what the newer tab finished", () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("localStorage", store());
  const stop = vi.fn();
  const older = listeningTab(state, stop, 1);
  const newer = listeningTab(state, vi.fn(), 2);
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "tiffin.talk.abc.young.tab" }));
  expect(stop).toHaveBeenCalledOnce();
  expect(older.owns()).toBe(false);
  newer.mark("two");
  newer.close(false);
  window.dispatchEvent(new Event("focus"));
  expect(older.owns()).toBe(true);
  expect(older.heard.has("two")).toBe(true);
  older.close(true);
});
