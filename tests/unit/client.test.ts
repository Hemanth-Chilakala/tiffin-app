import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AmbiguousCallError, paidCall, SarvamError, setLedger } from "../../src/lib/server/sarvam/client";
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
    const fetch = vi.fn(async () => jsonResponse({ error: { code: "rate_limit_exceeded_error" } }, 429));
    vi.stubGlobal("fetch", fetch);
    await expect(call()).rejects.toBeInstanceOf(SarvamError);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect((await ledger.totals()).committed).toBe(10);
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
