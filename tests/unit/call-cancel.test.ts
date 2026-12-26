import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { CALL_OPENING } from "../../src/content/call";
import { useCall } from "../../src/lib/client/hooks/use-call";
import * as capture from "../../src/lib/client/capture";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { jsonResponse, useTempData } from "./helpers";

vi.mock("@/lib/contracts", () => import("../../src/lib/contracts"));
vi.mock("@/lib/server/call", () => import("../../src/lib/server/call"));
vi.mock("@/lib/server/errors", () => import("../../src/lib/server/errors"));
vi.mock("@/lib/server/http", () => import("../../src/lib/server/http"));
vi.mock("@/lib/server/log", () => import("../../src/lib/server/log"));
vi.mock("@/lib/server/rate-limit", () => import("../../src/lib/server/rate-limit"));
vi.mock("../../src/lib/client/call-machine", async (original) => {
  const m = await original<typeof import("../../src/lib/client/call-machine")>();
  const { CALL_OPENING } = await import("../../src/content/call");
  return { ...m, initialCall: { ...m.initialCall, phase: "you", suggestion: CALL_OPENING.suggestion } };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setLedger(undefined);
});

it("ignores late mic permission after a different turn starts", async () => {
  let allow!: (s: MediaStream) => void;
  vi.spyOn(capture, "openMic").mockReturnValue(new Promise((resolve) => { allow = resolve; }));
  const start = vi.spyOn(capture, "startClip");
  const stop = vi.fn();
  vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
  const call = handlers();
  call.press();
  call.sayForMe();
  allow({ getTracks: () => [{ stop }] } as unknown as MediaStream);
  await vi.waitFor(() => expect(stop).toHaveBeenCalled());
  call.hangUp();
  expect(start).not.toHaveBeenCalled();
});

/** Capture handlers from one render to exercise two presses before the next render. */
function handlers() {
  let call!: ReturnType<typeof useCall>;
  function Page() {
    call = useCall();
    return null;
  }
  renderToString(createElement(Page));
  return call;
}

it("a second press cannot start a second paid turn", () => {
  const fetch = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetch);
  const call = handlers();
  call.sayForMe();
  call.sayForMe();
  call.hangUp();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("two quick slow-reading presses use one request and hang-up cancels it", () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    signals.push(init.signal!);
    return new Promise<Response>(() => {});
  });
  const call = handlers();
  call.hearSlowly();
  call.hearSlowly();
  call.hangUp();
  expect(signals).toHaveLength(1);
  expect(signals[0]!.aborted).toBe(true);
});

it("hanging up also cancels her voice and the follow-up", async () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    if (url.endsWith("/say")) return Promise.resolve(jsonResponse({
      heardTe: "తిన్నాను", heardRoman: "Tinnaanu", reply: { te: "పప్పు చేశాను.", roman: "Pappu chesaanu.", ticket: "" },
    }));
    signals.push(init.signal!);
    return new Promise<Response>(() => {});
  });
  const call = handlers();
  call.sayForMe();
  await vi.waitFor(() => expect(signals).toHaveLength(2));
  call.hangUp();
  expect(signals.every((s) => s.aborted)).toBe(true);
});

it("settles an answer already sent, but never pays for a retry after hang-up", async () => {
  const { POST } = await import("../../src/app/api/call/say/route");
  const ledger = new LocalLedger(`${useTempData()}/ledger.json`);
  setLedger(ledger);
  const controller = new AbortController();
  const fetch = vi.fn(async () => {
    controller.abort();
    return jsonResponse({ choices: [{ message: { content: JSON.stringify({ te: "హాయ్ గ్రాండ్మా!" }) }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
  });
  vi.stubGlobal("fetch", fetch);
  const form = new FormData();
  form.set("say", JSON.stringify(CALL_OPENING.suggestion));
  await POST(new Request("http://localhost/api/call/say", { method: "POST", body: form, signal: controller.signal }));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect((await ledger.totals()).open).toBe(0);
});
