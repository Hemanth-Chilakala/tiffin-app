import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asBackground, Pacer } from "../../src/lib/server/sarvam/chat-pace";
import { AmbiguousCallError, BusyError, paidCall, retryDelay, setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { jsonResponse, useTempData } from "./helpers";

function call(overrides: Partial<Parameters<typeof paidCall<{ ok: boolean }>>[0]> = {}) {
  return paidCall({
    kind: "test",
    worstCase: 1,
    path: "/x",
    contentType: "application/json",
    timeoutMs: 1000,
    body: () => "{}",
    parse: (json) => json as { ok: boolean },
    cost: () => 0.25,
    ...overrides,
  });
}

function busy(retryAfter?: string): Response {
  return new Response(JSON.stringify({ error: { code: "rate_limit_exceeded_error" } }), {
    status: 429,
    headers: retryAfter === undefined ? {} : { "retry-after": retryAfter },
  });
}

describe("waiting before a retry", () => {
  it("uses Retry-After in seconds or as a date", () => {
    expect(retryDelay(busy("2"), 1)).toBe(2000);
    expect(retryDelay(busy(new Date(Date.UTC(2026, 0, 1, 0, 0, 3)).toUTCString()), 1, Date.UTC(2026, 0, 1))).toBe(3000);
  });

  it("otherwise doubles with jitter, so callers spread out", () => {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const d = retryDelay(busy(), attempt);
      expect(d).toBeGreaterThanOrEqual(200 * 2 ** (attempt - 1));
      expect(d).toBeLessThanOrEqual(400 * 2 ** (attempt - 1));
    }
    expect(retryDelay(busy("soon"), 1)).toBeLessThanOrEqual(400);
  });
});

describe("the chat pacer", () => {
  const options = { backgroundPerMinute: 2, gapMs: 50, carefulMs: 300 };

  it("starts a call at once when nothing has gone wrong", async () => {
    const pace = new Pacer(options);
    const started = Date.now();
    for (let i = 0; i < 10; i++) expect(await pace.turn(Date.now() + 1000)).toBe(true);
    // With the gap of 50 ms it would be 450 or more. A busy PC alone took 22.
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("keeps background work under its share of the minute, but never live work", async () => {
    const pace = new Pacer(options);
    expect(await pace.turn(Date.now() + 100, false)).toBe(true);
    expect(await pace.turn(Date.now() + 100, false)).toBe(true);
    expect(await pace.turn(Date.now() + 100, false)).toBe(false);
    expect(await pace.turn(Date.now() + 100, true)).toBe(true);
  });

  it("spaces calls out after a 429 and gives up at the deadline", async () => {
    const pace = new Pacer(options);
    pace.slowDown(40);
    const started = Date.now();
    const turns = await Promise.all([0, 1, 2].map(() => pace.turn(Date.now() + 2000, true).then(() => Date.now() - started)));
    expect(turns[0]).toBeGreaterThanOrEqual(35);
    expect(turns[2]! - turns[0]!).toBeGreaterThanOrEqual(90);
    pace.slowDown(1000);
    expect(await pace.turn(Date.now() + 50, true)).toBe(false);
  });
});

describe("paid calls", () => {
  let ledger: LocalLedger;
  beforeEach(() => {
    const dir = useTempData();
    ledger = new LocalLedger(path.join(dir, "ledger.json"));
    setLedger(ledger);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("settles to the real cost on success", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true })));
    await expect(call()).resolves.toEqual({ ok: true });
    expect(await ledger.totals()).toEqual({ committed: 10.25, settled: 10.25, open: 0 });
  });

  it("refuses before calling when the worst case does not fit", async () => {
    process.env.SPEND_CAP_CREDITS = "10.5";
    const fetch = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toMatchObject({ code: "budget" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses before calling when the kill switch is on", async () => {
    process.env.SPEND_KILL_SWITCH = "true";
    const fetch = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toMatchObject({ code: "paused" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("retries 429 and 503 a bounded number of times, then releases", async () => {
    const fetch = vi.fn(async () => busy("0"));
    vi.stubGlobal("fetch", fetch);
    // Busy, as the visitor will see it: "rate_limited", never a failure of the service.
    await expect(call({ retryBudgetMs: 5000 })).rejects.toMatchObject({ code: "rate_limited", status: 429, sarvamStatus: 429 });
    expect(fetch).toHaveBeenCalledTimes(6);
    expect((await ledger.totals()).committed).toBe(10);
  });

  it("stops retrying when the call's retry budget would run out", async () => {
    const fetch = vi.fn(async () => busy());
    vi.stubGlobal("fetch", fetch);
    const started = Date.now();
    await expect(call({ timeoutMs: 700 })).rejects.toBeInstanceOf(BusyError);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect((await ledger.totals()).open).toBe(0);
  });

  it("gives up at once when Retry-After is longer than the budget, without spending", async () => {
    const fetch = vi.fn(async () => busy("30"));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await ledger.totals()).toEqual({ committed: 10, settled: 10, open: 0 });
  });

  it("settles once, at the real cost, when a retry gets through", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(busy("0")).mockResolvedValueOnce(busy("0")).mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(await ledger.totals()).toEqual({ committed: 10.25, settled: 10.25, open: 0 });
    expect((await ledger.entries()).filter((e) => e.kind === "test")).toHaveLength(1);
  });

  it("holds the other calls on a pacer after a 429, then lets the live one through first", async () => {
    const pace = new Pacer({ backgroundPerMinute: 40, gapMs: 30, carefulMs: 1000 });
    const order: string[] = [];
    let first = true;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const who = String(init.body);
      if (first) {
        first = false;
        // Long enough for both to have joined the queue, even on a busy machine.
        return busy("0.6");
      }
      order.push(who);
      return jsonResponse({ ok: true });
    }));
    const a = call({ pace, body: () => "a" });
    await new Promise((r) => setTimeout(r, 50));
    // Both arrive during the hold, the background one first: it still goes after every live call.
    const b = asBackground(() => call({ pace, body: () => "background" }));
    const c = call({ pace, body: () => "live" });
    await Promise.all([a, b, c]);
    expect(order).toEqual(["a", "live", "background"]);
  });

  it("answers busy, without calling, when the pacer has no turn before the deadline", async () => {
    const pace = new Pacer({ backgroundPerMinute: 40, gapMs: 0, carefulMs: 0 });
    pace.slowDown(5000);
    const fetch = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(call({ pace, timeoutMs: 200 })).rejects.toMatchObject({ status: 429 });
    expect(fetch).not.toHaveBeenCalled();
    expect((await ledger.totals()).open).toBe(0);
  });

  it("recovers when a retry succeeds", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("treats 402 as final: one attempt, reservation released", async () => {
    const fetch = vi.fn(async () => jsonResponse({ error: { code: "insufficient_quota_error" } }, 402));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toMatchObject({ status: 402, sarvamCode: "insufficient_quota_error" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await ledger.totals()).open).toBe(0);
  });

  it("does not retry other errors", async () => {
    const fetch = vi.fn(async () => jsonResponse({}, 500));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toMatchObject({ status: 500 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the reservation and does not repeat a call that timed out", async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason))),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(call({ timeoutMs: 50 })).rejects.toBeInstanceOf(AmbiguousCallError);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await ledger.totals()).toEqual({ committed: 11, settled: 10, open: 1 });
    expect((await ledger.entries()).at(-1)?.status).toBe("ambiguous");
  });

  it("keeps the reservation when the connection drops mid-answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
    }));
    await expect(call()).rejects.toBeInstanceOf(AmbiguousCallError);
    expect((await ledger.totals()).open).toBe(1);
  });

  it("keeps the reservation when a 200 body is cut off", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"ok": tr', { status: 200 })));
    await expect(call()).rejects.toBeInstanceOf(AmbiguousCallError);
    expect((await ledger.totals()).open).toBe(1);
  });

  it("releases when the request was never sent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    }));
    await expect(call()).rejects.toMatchObject({ code: "upstream" });
    expect((await ledger.totals()).open).toBe(0);
  });
});
