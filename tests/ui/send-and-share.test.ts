import { afterEach, describe, expect, it, vi } from "vitest";
import type { Story } from "../../src/lib/contracts";
import { ApiError, describeFailure, getStatus, readLetter, sayYourWay, TIME_LIMIT_MS } from "../../src/lib/client/api";
import { elderReducer, initialElder, type ElderEvent, type ElderState } from "../../src/lib/client/elder-machine";
import { familyAfter, familyFailed } from "../../src/lib/client/family-control";

const elder = (events: ElderEvent[], start: ElderState = initialElder) => events.reduce(elderReducer, start);
const review = elder([{ type: "start" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: false }]);

describe("the elder sends her recording", () => {
  it("keeps her choice and offers to send it on again when the upload worked but the approval did not", () => {
    const s = elder([{ type: "send", family: false }, { type: "uploaded" }, { type: "send_failed", linkUsed: false }], review);
    expect(s).toMatchObject({ phase: "review", problem: "approve_failed", uploaded: true, family: false });
    const again = elderReducer(s, { type: "retry_send" });
    expect(again).toMatchObject({ phase: "sending", family: false, uploaded: true });
    expect(elderReducer(again, { type: "sent" }).phase).toBe("sent");
  });

  it("asks for the whole send again when the upload itself failed", () => {
    const s = elder([{ type: "send", family: true }, { type: "send_failed", linkUsed: false }], review);
    expect(s.problem).toBe("send_failed");
    expect(elderReducer(s, { type: "retry_send" })).toBe(s);
  });

  it("forgets the upload and the choice when she records again", () => {
    const failed = elder([{ type: "send", family: true }, { type: "uploaded" }, { type: "send_failed", linkUsed: false }], review);
    const s = elder([{ type: "record_again" }, { type: "mic_ready" }, { type: "stop", capped: false, tooShort: false }], failed);
    expect(s).toMatchObject({ phase: "review", uploaded: false, family: null, problem: null });
  });

  it("says the link is used, not retry, when the server refuses the link", () => {
    const s = elder([{ type: "send", family: true }, { type: "uploaded" }, { type: "send_failed", linkUsed: true }], review);
    expect(s.problem).toBe("link_used");
    expect(elderReducer(s, { type: "retry_send" })).toBe(s);
  });
});

describe("the family link control", () => {
  const story = { family: "on" } as Story;

  it("takes the server's yes at once, with no second look needed", () => {
    expect(familyAfter(story, "close").family).toBe("off");
    expect(familyAfter({ ...story, family: "off" }, "open").family).toBe("on");
  });

  it("says when it cannot tell whether the change happened, so the page can offer to check", () => {
    const f = familyFailed("close", new ApiError("timeout", "", 0));
    expect(f).toMatchObject({ state: "failed", uncertain: true });
    expect(familyFailed("close", new ApiError("upstream", "", 503))).toMatchObject({ uncertain: false, message: expect.stringMatching(/still on/) });
  });
});

describe("requests", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A fetch that never answers, and rejects like a browser when its signal fires. */
  const hanging = () =>
    vi.fn((_: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))));

  it("give up after their own time limit", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hanging());
    const result = getStatus().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(TIME_LIMIT_MS.status);
    const error = await result;
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("timeout");
    expect(describeFailure(error).retryable).toBe(true);
  });

  it("give a page and a family page far longer than a live turn", () => {
    expect(TIME_LIMIT_MS.letter).toBe(60_000);
    expect(TIME_LIMIT_MS.family).toBe(60_000);
    expect(TIME_LIMIT_MS.live).toBeLessThan(TIME_LIMIT_MS.letter);
  });

  it("stop when the page stops waiting", async () => {
    vi.stubGlobal("fetch", hanging());
    const abort = new AbortController();
    const result = sayYourWay({ text: "I got a new job" }, { te: "అమ్మమ్మ", roman: "Ammamma" }, abort.signal).catch((e: unknown) => e);
    abort.abort();
    expect(((await result) as ApiError).code).toBe("cancelled");
  });

  it("call a photo that is too large a photo, not a recording", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "too_large", message: "too large" } }, { status: 413 })));
    const error = await readLetter(new Blob(["x"]), { te: "అమ్మమ్మ", roman: "Ammamma" }).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe("photo_too_large");
    expect(describeFailure(error).message).toMatch(/photo/);
    expect(describeFailure(error).message).not.toMatch(/recording/);
  });

  it("are kind and retryable when Tiffin is busy", () => {
    const f = describeFailure(new ApiError("rate_limited", "", 429));
    expect(f).toMatchObject({ retryable: true, unavailable: false });
    expect(f.message).toMatch(/try again/);
  });
});
