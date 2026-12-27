import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../src/lib/client/api";
import { createTalk, join, look, sendClip, type Upload } from "../../src/lib/client/talk/api";
import { pollTalk } from "../../src/lib/client/talk/poll";
import { beginClaim, joinFailure, openInvite } from "../../src/lib/client/talk/use-join";
import { elderClaim, elderToken, rememberElder } from "../../src/lib/client/talk/links";

const access = { talkId: "room", token: "secret" };
const state = {
  id: "room", rev: 3, mode: "together", you: "young",
  young: { name: "Kanna", joined: true, voiceReady: true },
  elder: { te: "A", roman: "A", joined: true, voiceReady: true },
  line: null, turns: [], expiresAt: "2026-12-27T08:00:00Z",
};
const turn = {
  id: "turn", from: "young", status: "working", reason: null, heard: null, said: null, own: false,
  backEn: null, question: null, voiceMs: null, envelope: null,
};
const audio = new Blob(["wav"], { type: "audio/wav" });
const item: Upload = { clip: "turn", key: "phone-key", audio };
const hidden = Object.assign(new EventTarget(), { hidden: false });
const network = { onLine: true };
const fetcher = vi.fn<typeof fetch>();
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const empty = () => new Response(null, { status: 204 });
const error = (code: string, status: number) => Response.json({ error: { code, message: "refused" } }, { status });

beforeEach(() => {
  vi.useFakeTimers();
  network.onLine = true;
  hidden.hidden = false;
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", network);
  vi.stubGlobal("document", hidden);
  vi.stubGlobal("fetch", fetcher.mockReset());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("polls rev, ignores older results, slows while hidden and immediately checks on return", async () => {
  fetcher.mockResolvedValueOnce(Response.json(state)).mockResolvedValueOnce(Response.json({ ...state, rev: 1 }))
    .mockImplementation(async () => empty());
  const update = vi.fn();
  const poll = pollTalk(access, { update, offline: vi.fn(), gone: vi.fn() });
  await advance(1499);
  expect(update).toHaveBeenCalledExactlyOnceWith(state);
  await advance(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenCalledTimes(1);
  hidden.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await advance(11999);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await advance(1);
  expect(fetcher.mock.calls[2]?.[0]).toBe("/api/talk/room?rev=3");
  expect(update).toHaveBeenLastCalledWith(null);
  hidden.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  await advance(0);
  expect(fetcher).toHaveBeenCalledTimes(4);
  poll.stop();
  await advance(30000);
  expect(fetcher).toHaveBeenCalledTimes(4);
});

it("backs off after failed polls, wakes immediately online, and stops on deletion", async () => {
  fetcher.mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(error("not_found", 404));
  const offline = vi.fn(), gone = vi.fn();
  pollTalk(access, { offline, gone, update: vi.fn() });
  await advance(2999);
  expect(offline).toHaveBeenCalledTimes(1);
  await advance(6000);
  expect(offline).toHaveBeenCalledTimes(2);
  network.onLine = false;
  window.dispatchEvent(new Event("offline"));
  expect(offline).toHaveBeenCalledTimes(3);
  expect(fetcher).toHaveBeenCalledTimes(2);
  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  await advance(0);
  expect(gone).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event("online"));
  await advance(60000);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("retries a lost turn once using the identical key and audio", async () => {
  fetcher.mockRejectedValueOnce(new TypeError("dropped")).mockResolvedValueOnce(Response.json(turn));
  const sent = sendClip(access, item, new AbortController().signal);
  await advance(999);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await advance(1);
  await expect(sent).resolves.toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [path, init] of fetcher.mock.calls) {
    expect(path).toBe("/api/talk/room/turns");
    expect(init?.headers).toEqual({ "x-tiffin-token": "secret" });
    const form = init?.body as FormData;
    expect(form.get("key")).toBe("phone-key");
    expect(await (form.get("audio") as File).text()).toBe("wav");
  }
});

it("does not repeat a refusal, a consent upload, or a cancelled retry", async () => {
  fetcher.mockResolvedValueOnce(error("conflict", 409)).mockRejectedValue(new TypeError("lost"));
  const controller = new AbortController();
  await expect(sendClip(access, item, controller.signal)).rejects.toMatchObject({ code: "conflict" });
  await expect(sendClip(access, { clip: "line", audio }, controller.signal)).rejects.toMatchObject({ code: "network" });
  const result = expect(sendClip(access, item, controller.signal)).rejects.toMatchObject({ code: "network" });
  await advance(100);
  controller.abort();
  await advance(2000);
  await result;
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("allows a 35 second turn response", async () => {
  fetcher.mockImplementation((_path, init) => new Promise((resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("deadline")));
    setTimeout(() => resolve(Response.json(turn)), 35000);
  }));
  const result = sendClip(access, item, new AbortController().signal);
  await advance(35000);
  await expect(result).resolves.toBeNull();
  expect(fetcher).toHaveBeenCalledOnce();
});

it("opens the invitation without consuming it, then exchanges it on POST", async () => {
  const signal = new AbortController().signal;
  const created = { talkId: "room", youngToken: "young", inviteToken: "secret" };
  const names = { young: "Kanna", elder: { te: "A", roman: "A" }, open: true };
  fetcher.mockResolvedValueOnce(Response.json(created)).mockResolvedValueOnce(Response.json(names))
    .mockResolvedValueOnce(empty());
  await expect(createTalk({ mode: "together", ...names }, signal)).resolves.toEqual(created);
  await expect(look(access, signal)).resolves.toEqual(names);
  await expect(join(access, "a".repeat(43), signal)).resolves.toBeUndefined();
  expect(fetcher.mock.calls.slice(1).map(([url, init]) => [url, init?.method ?? "GET", init?.headers])).toEqual([
    ["/api/talk/room/join", "GET", { "x-tiffin-token": "secret" }],
    ["/api/talk/room/join", "POST", { "x-tiffin-token": "secret", "content-type": "application/json" }],
  ]);
  expect(joinFailure(new ApiError("not_found", "", 404))).toBe("closed");
  expect(joinFailure(new ApiError("unauthorised", "", 403))).toBe("broken");
  expect(joinFailure(new ApiError("conflict", "", 409))).toBe("used");
  expect(joinFailure(new TypeError())).toBe("offline");
});

it.each([true, false])("recovers a lost join response with the same pre-saved token, storage available %s", async available => {
  const signal = new AbortController().signal;
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", available ? {
    getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } : undefined);
  const id = "lost";
  const token = beginClaim(id);
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(elderClaim(id)).toMatchObject({ token, pending: true });
  expect(elderToken(id)).toBeNull();
  fetcher.mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(empty());
  await expect(openInvite(id, "invite", signal)).resolves.toMatchObject({ status: "offline", token: null });
  expect(beginClaim(id)).toBe(token);
  await expect(openInvite(id, "invite", signal)).resolves.toMatchObject({ status: "joined", token });
  await expect(openInvite(id, "invite", signal)).resolves.toMatchObject({ status: "joined", token });
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [, init] of fetcher.mock.calls) {
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ elderToken: token });
  }
  rememberElder(id, null);
});
