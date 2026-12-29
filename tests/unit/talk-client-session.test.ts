import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TalkState, TalkTurn } from "../../src/lib/contracts";
import { initialPhone, phaseOf, troubleOf } from "../../src/lib/client/talk/machine";
import { talkSession } from "../../src/lib/client/talk/session";
import { savedTalk, saveTalk } from "../../src/lib/client/talk/links";

const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const access = { talkId: "abc", token: "token" };
const base: TalkState = {
  id: "abc", rev: 1, mode: "together", you: "young",
  young: { name: "Kanna", joined: true, voiceReady: true },
  elder: { te: "A", roman: "A", joined: true, voiceReady: true },
  line: null, turns: [], expiresAt: "2030-01-01T00:00:00Z",
};
const incoming: TalkTurn = {
  id: "first", from: "elder", status: "ready", reason: null, heard: null, said: null, own: false,
  backEn: null, question: null, voiceMs: 1000, envelope: { fps: 2, values: [0, 1] },
};

const audio = {
  paused: true, ended: false, currentTime: 0, src: "", onended: null as (() => void) | null,
  play: vi.fn(async () => { audio.paused = false; audio.ended = false; }),
  pause() { audio.paused = true; }, load() {}, removeAttribute() { audio.src = ""; },
};
const track = { stop: vi.fn(), onmute: null as (() => void) | null };
const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
const getUserMedia = vi.fn(async () => stream);
let pcm: (event: { data: Float32Array }) => void;
class Worklet {
  port = { set onmessage(handler: typeof pcm) { pcm = handler; }, close() {} };
  connect() {}
  disconnect() {}
}
class Context {
  state = "running";
  sampleRate = state.line ? 24000 : 16000;
  audioWorklet = { addModule: async () => {} };
  createMediaStreamSource() { return { connect() {} }; }
  async resume() {}
  async close() { this.state = "closed"; }
}

let phone = initialPhone;
let session: ReturnType<typeof talkSession>;
let state = base;
const send = vi.fn<typeof fetch>();
const enrol = vi.fn<typeof fetch>();
const sounds = vi.fn<typeof fetch>();
const remove = vi.fn<typeof fetch>();
const show = (visible: boolean) => {
  Object.assign(document, { hidden: !visible });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  state = base;
  phone = initialPhone;
  const values = new Map<string, string>();
  const storage = { getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { onLine: true, mediaDevices: { getUserMedia } });
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  vi.stubGlobal("MediaRecorder", class {});
  vi.stubGlobal("AudioWorkletNode", Worklet);
  vi.stubGlobal("AudioContext", Context);
  send.mockImplementation(async () => Response.json({ ...incoming, from: "young" }));
  sounds.mockImplementation(async () => new Response("sound"));
  remove.mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") return send(url, init);
    if (init.method === "PUT") return enrol(url, init);
    if (init.method === "DELETE") return remove(url, init);
    if (url.includes("/audio?")) return sounds(url, init);
    return Response.json(state);
  });
  session = talkSession(access, p => { phone = p; });
  await advance();
});

it("warns near 15 seconds, caps a voice sample, and stays on the line after refusal", async () => {
  state = {
    ...base, rev: 2, young: { ...base.young, voiceReady: false },
    line: { lang: "en-IN", text: "The line", roman: null },
  };
  enrol.mockResolvedValueOnce(Response.json({ ok: false, reason: "line_not_heard" }));
  await advance(1500);
  session.startReading();
  await advance();
  expect(phaseOf(phone)).toBe("reading");
  for (let i = 0; i < 14; i++) {
    pcm({ data: new Float32Array(24000).fill(0.1) });
    await advance(1000);
  }
  expect(phone.elapsedMs).toBe(14000);
  expect(enrol).not.toHaveBeenCalled();
  pcm({ data: new Float32Array(30000).fill(0.1) });
  await advance();
  expect(enrol).toHaveBeenCalledOnce();
  const [path, init] = enrol.mock.calls[0]!;
  expect(path).toBe("/api/talk/abc/voice");
  expect((init?.body as Blob).size).toBe(44 + 24000 * 15 * 2);
  expect(phaseOf(phone)).toBe("needs_voice");
  expect(troubleOf(phone)).toBe("line_not_heard");
  expect(send).not.toHaveBeenCalled();
});

afterEach(() => {
  session.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("drops a hold released while permission was pending, including a late stream", async () => {
  const pending = Promise.withResolvers<typeof stream>();
  getUserMedia.mockReturnValueOnce(pending.promise);
  session.press();
  expect(phaseOf(phone)).toBe("asking_mic");
  session.release();
  pending.resolve(stream);
  await advance();
  expect(phaseOf(phone)).toBe("ready");
  expect(track.stop).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it("discards speech on lock, mute, cancellation or an accidental tap", async () => {
  for (const action of ["lock", "mute", "cancel", "tap"]) {
    session.press();
    await advance();
    expect(phaseOf(phone)).toBe("recording");
    pcm({ data: new Float32Array(action === "tap" ? 100 : 16000).fill(0.2) });
    if (action === "lock") show(false);
    if (action === "mute") track.onmute?.();
    if (action === "cancel") session.cancel();
    session.release();
    show(true);
    await advance();
    expect(phaseOf(phone)).toBe("ready");
  }
  expect(troubleOf(phone)).toBe("too_short");
  expect(track.stop).toHaveBeenCalledTimes(4);
  expect(send).not.toHaveBeenCalled();
});

it("queues speech during a hold, releases the mic before playback and retries a blocked play in place", async () => {
  session.press();
  await advance();
  pcm({ data: new Float32Array(32000).fill(0.2) });
  state = { ...base, rev: 2, turns: [incoming, { ...incoming, id: "second" }] };
  await advance(1500);
  expect(sounds).not.toHaveBeenCalled();
  audio.play.mockRejectedValueOnce(new DOMException("needs gesture", "NotAllowedError"));
  session.release();
  await advance();
  expect(track.stop.mock.invocationCallOrder[0]).toBeLessThan(sounds.mock.invocationCallOrder[0]!);
  expect(phone.tapToHear).toBe(true);
  session.resume();
  await advance();
  expect(sounds).toHaveBeenCalledOnce();
  expect(phone.tapToHear).toBe(false);
  expect(phone.playing).toEqual({ kind: "voice", turnId: "first" });
  audio.currentTime = 0.25;
  expect(session.voiceLevel()).toBeCloseTo(0.5);
  audio.ended = true;
  audio.onended?.();
  await advance();
  expect(phone.playing).toEqual({ kind: "voice", turnId: "second" });
  session.press();
  await advance();
  expect(audio.paused).toBe(true);
  expect(phaseOf(phone)).toBe("recording");
  session.cancel();
  session.dispose();
  session = talkSession(access, p => { phone = p; });
  await advance();
  expect(sounds).toHaveBeenCalledTimes(2);
});

it("ignores stale sound downloads and rejects replay for failed turns", async () => {
  const delayed = Promise.withResolvers<Response>();
  sounds.mockReturnValueOnce(delayed.promise);
  state = { ...base, rev: 2, turns: [incoming, { ...incoming, id: "failed", status: "again" }] };
  await advance(1500);
  session.replay("failed", "original");
  expect(sounds).toHaveBeenCalledOnce();
  session.press();
  await advance();
  delayed.resolve(new Response("late"));
  await advance();
  expect(audio.paused).toBe(true);
  expect(phaseOf(phone)).toBe("recording");
});

it("keeps polling and playing while the POST is still on the wire", async () => {
  send.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  }));
  session.press();
  await advance();
  pcm({ data: new Float32Array(16000).fill(0.2) });
  session.release();
  await advance();
  expect(phaseOf(phone)).toBe("sending");
  const key = String((send.mock.calls[0]?.[1]?.body as FormData).get("key"));
  state = { ...base, rev: 2, mode: "alone", turns: [{ ...incoming, from: "young", key }, { ...incoming, id: "partner", status: "working" }] };
  await advance(1500);
  expect(send.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
  expect(phone.sending).toBeNull();
  expect(phone.playing).toEqual({ kind: "voice", turnId: "first" });
  audio.ended = true;
  audio.onended?.();
  expect(phaseOf(phone)).toBe("waiting_for_them");
});

it("caps a turn and resends the same key after two lost responses", async () => {
  send.mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(new TypeError());
  session.press();
  await advance();
  pcm({ data: new Float32Array(321000).fill(0.2) });
  await advance(1000);
  expect(phone.canRetry).toBe(true);
  session.retry();
  await advance();
  expect(send).toHaveBeenCalledTimes(3);
  const forms = send.mock.calls.map(([, init]) => init?.body as FormData);
  expect(new Set(forms.map(body => body.get("key"))).size).toBe(1);
  expect((forms[0]?.get("audio") as File).size).toBe(44 + 320000 * 2);
  expect(phone.canRetry).toBe(false);
});

it("does not claim deletion after a failed DELETE, and clears the saved talk on success", async () => {
  saveTalk({ talkId: access.talkId, youngToken: access.token, inviteToken: null });
  remove.mockRejectedValueOnce(new TypeError("offline"));
  session.end();
  await advance();
  expect(phone.connection).toBe("ok");
  expect(phone.trouble).toBe("end_failed");
  expect(savedTalk()).not.toBeNull();
  session.end();
  await advance();
  expect(phone.connection).toBe("ended");
  expect(savedTalk()).toBeNull();
});

it("waits for a successful DELETE before announcing the end, even across poll intervals", async () => {
  const pending = Promise.withResolvers<Response>();
  remove.mockReturnValueOnce(pending.promise);
  session.end();
  state = { ...base, rev: 2, turns: [incoming] };
  await advance(5000);
  expect(phone.connection).toBe("ok");
  expect(sounds).not.toHaveBeenCalled();
  pending.resolve(new Response(null, { status: 204 }));
  await advance();
  expect(phone.connection).toBe("ended");
});

it("retries a dropped voice before playing later turns", async () => {
  sounds.mockRejectedValueOnce(new TypeError("dropped"));
  state = { ...base, rev: 2, turns: [incoming, { ...incoming, id: "second" }] };
  await advance(1500);
  expect(phone.trouble).toBe("play_failed");
  expect(sounds).toHaveBeenCalledOnce();
  await advance(1500);
  expect(phone.playing).toEqual({ kind: "voice", turnId: "first" });
  expect(phone.trouble).toBeNull();
  expect(sounds).toHaveBeenCalledTimes(2);
});

it("drops the result when locking between release and finishing the WAV", async () => {
  session.press();
  await advance();
  pcm({ data: new Float32Array(16000).fill(0.1) });
  session.release();
  show(false);
  await advance();
  expect(send).not.toHaveBeenCalled();
  expect(phaseOf(phone)).toBe("ready");
});

it("in a practice talk, a press while her answer is still coming leaves the playing clip alone; once she has answered it records", async () => {
  state = { ...base, rev: 2, mode: "alone", turns: [{ ...incoming, from: "young" }, { ...incoming, id: "later", status: "working" }] };
  await advance(1500);
  expect(phone.playing).toEqual({ kind: "voice", turnId: "first" });
  session.press();
  await advance();
  expect(phone.playing).toEqual({ kind: "voice", turnId: "first" });
  expect(audio.paused).toBe(false);
  expect(phone.recording).toBeNull();
  expect(getUserMedia).not.toHaveBeenCalled();
  state = { ...state, rev: 3, turns: [state.turns[0]!, { ...incoming, id: "later" }] };
  await advance(1500);
  session.press();
  await advance();
  expect(audio.paused).toBe(true);
  expect(phaseOf(phone)).toBe("recording");
  session.cancel();
});

it("plays an interrupted turn on return and skips it once it finishes", async () => {
  state = { ...base, rev: 2, turns: [incoming] };
  await advance(1500);
  expect(phone.playing).toBeTruthy();
  show(false);
  expect(phone.playing).toBeNull();
  show(true);
  await advance();
  expect(phone.playing).toEqual({ turnId: incoming.id, kind: "voice" });
  expect(sounds).toHaveBeenCalledTimes(2);
  audio.ended = true;
  audio.onended?.();
  show(false);
  show(true);
  await advance();
  expect(sounds).toHaveBeenCalledTimes(2);
});

it.each(["timer", "wake"])("expires offline on %s, discarding the recording and text", async via => {
  state = { ...base, rev: 2, expiresAt: new Date(Date.now() + 2500).toISOString() };
  await advance(1500);
  session.press();
  await advance();
  Object.assign(navigator, { onLine: false });
  if (via === "timer") await advance(1200);
  else {
    vi.setSystemTime(Date.now() + 2000);
    window.dispatchEvent(new Event("pageshow"));
  }
  expect(phone.connection).toBe("expired");
  expect(phone.state).toBeNull();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it.each(["again", "ready"] as const)("clears retry only when this exact turn is %s", async status => {
  send.mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(new TypeError());
  session.press();
  await advance();
  pcm({ data: new Float32Array(16000).fill(0.1) });
  session.release();
  await advance(1100);
  const key = String((send.mock.calls[0]?.[1]?.body as FormData).get("key"));
  expect(phone.canRetry).toBe(true);
  state = { ...base, rev: 2, turns: [{ ...incoming, from: "young", key: "another-tab" }] };
  await advance(1500);
  expect(phone.canRetry).toBe(true);
  state = { ...state, rev: 3, turns: [...state.turns, { ...incoming, id: "my-turn", from: "young", key, status }] };
  await advance(1500);
  expect(phone.canRetry).toBe(false);
  expect(phone.trouble).toBeNull();
  session.retry();
  expect(send).toHaveBeenCalledTimes(2);
});

it("can retry a failed voice upload with exactly the original WAV", async () => {
  state = { ...base, rev: 2, young: { ...base.young, voiceReady: false }, line: { lang: "en-IN", text: "Read", roman: null } };
  enrol.mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(Response.json({ ok: true, reason: null }));
  await advance(1500);
  session.startReading();
  await advance();
  pcm({ data: new Float32Array(24000 * 6).fill(0.1) });
  session.stopReading();
  await advance();
  expect(phone.canRetry).toBe(true);
  session.retry();
  await advance();
  expect(enrol).toHaveBeenCalledTimes(2);
  expect(enrol.mock.calls[0]?.[1]?.body).toBe(enrol.mock.calls[1]?.[1]?.body);
  expect(phone.canRetry).toBe(false);
});
