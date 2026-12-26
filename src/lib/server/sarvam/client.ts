import { AsyncLocalStorage } from "node:async_hooks";
import { config } from "../config";
import { AppError } from "../errors";
import { sleep } from "../lock";
import type { Ledger } from "./ledger";
import { FirestoreLedger } from "./ledger-firestore";
import { LocalLedger } from "./ledger-local";

let ledger: Ledger | undefined;

const connection = new AsyncLocalStorage<AbortSignal>();

/** Live requests only. Work already sent can be billed, so let it settle and stop before the next paid step. */
export function whileConnected<T>(request: Request, work: () => Promise<T>): Promise<T> {
  return connection.run(request.signal, work);
}

export function getLedger(): Ledger {
  ledger ??= config().store === "cloud" ? new FirestoreLedger() : new LocalLedger();
  return ledger;
}

/** For tests and scripts that need a ledger in another place. */
export function setLedger(next: Ledger | undefined): void {
  ledger = next;
}

/** Sarvam answered with an error. `status` 402 means the account is out of credit; never retry it. */
export class SarvamError extends Error {
  constructor(
    readonly status: number,
    readonly sarvamCode: string,
  ) {
    super(`Sarvam answered ${status}${sarvamCode ? ` (${sarvamCode})` : ""}`);
    this.name = "SarvamError";
  }
}

/**
 * Sarvam's per-minute limit (429) or its load (503) outlasted every retry, or this instance had no turn in time.
 * Nothing was billed. It reaches the visitor as "busy, try again", never as a failure or half an answer.
 */
export class BusyError extends AppError {
  constructor(readonly sarvamStatus: number) {
    super("rate_limited", "Tiffin is busy right now. Please try again in a moment.", undefined, 10);
    this.name = "BusyError";
  }
}

/** The call may have reached Sarvam and been billed. It is never repeated automatically. */
export class AmbiguousCallError extends Error {
  constructor(readonly kind: string) {
    super(`${kind}: no clear answer from Sarvam; the reservation is kept`);
    this.name = "AmbiguousCallError";
  }
}

export interface PaidCall<T> {
  kind: string;
  worstCase: number;
  path: string;
  /** Built fresh for every attempt, since a request body can be read only once. */
  body: () => BodyInit;
  contentType?: string;
  timeoutMs: number;
  parse: (json: unknown) => T;
  cost: (result: T) => number;
  /** Shared by every call of one kind on this instance: waits its turn before each attempt and hears about each 429. */
  pace?: Pace;
  /** How long this call may spend waiting to try again. Defaults to its own timeout, at most RETRY_BUDGET_MS. */
  retryBudgetMs?: number;
}

export interface Pace {
  turn(deadline: number): Promise<boolean>;
  slowDown(ms: number): void;
}

const RETRYABLE = new Set([429, 503]);
const MAX_ATTEMPTS = 6;
const RETRY_BUDGET_MS = 8000;
/** Network failures that happen before any byte is sent, so Sarvam cannot have billed. */
const NOT_SENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ERR_INVALID_URL"]);

/**
 * Every paid request goes through here: reserve the worst case, call, then settle to the real cost.
 * 429 and 503 are retried under the same reservation, since neither is billed, for as long as the call's retry budget
 * allows; then BusyError.
 */
export async function paidCall<T>(call: PaidCall<T>): Promise<T> {
  return (await callWithReservation(call, true)).result;
}

/**
 * Like paidCall, but leaves the reservation open for work Sarvam bills later, such as a batch job.
 * The caller settles or releases it with the returned id.
 */
export async function paidCallOpen<T>(call: PaidCall<T>): Promise<{ result: T; reservationId: string }> {
  return callWithReservation(call, false);
}

async function callWithReservation<T>(call: PaidCall<T>, settle: boolean): Promise<{ result: T; reservationId: string }> {
  const signal = connection.getStore();
  signal?.throwIfAborted();
  const cfg = config();
  if (!cfg.sarvamKey) throw new AppError("upstream", "The speech service is not set up.");
  const book = getLedger();
  const reservation = await book.reserve(call.kind, call.worstCase);
  const deadline = Date.now() + (call.retryBudgetMs ?? Math.min(call.timeoutMs, RETRY_BUDGET_MS));

  for (let attempt = 1; ; attempt++) {
    if (call.pace && !(await call.pace.turn(deadline))) {
      await book.release(reservation.id);
      throw new BusyError(429);
    }
    if (signal?.aborted) {
      await book.release(reservation.id);
      signal.throwIfAborted();
    }
    let response: Response;
    try {
      const headers: Record<string, string> = { "api-subscription-key": cfg.sarvamKey };
      if (call.contentType) headers["content-type"] = call.contentType;
      response = await fetch(cfg.sarvamBaseUrl + call.path, {
        method: "POST",
        headers,
        body: call.body(),
        signal: AbortSignal.timeout(call.timeoutMs),
      });
    } catch (err) {
      if (NOT_SENT.has(causeCode(err))) {
        await book.release(reservation.id);
        throw new AppError("upstream", "The speech service could not be reached.");
      }
      await book.markAmbiguous(reservation.id);
      throw new AmbiguousCallError(call.kind);
    }

    if (response.ok) {
      let result: T;
      try {
        result = call.parse(await response.json());
      } catch {
        // A 200 means Sarvam did the work and billed it, even if the body is cut off or not what we expected.
        await book.markAmbiguous(reservation.id);
        throw new AmbiguousCallError(call.kind);
      }
      if (settle) await book.settle(reservation.id, call.cost(result));
      return { result, reservationId: reservation.id };
    }

    const code = await errorCode(response);
    if (RETRYABLE.has(response.status)) {
      const delay = retryDelay(response, attempt);
      if (attempt < MAX_ATTEMPTS && Date.now() + delay < deadline) {
        if (call.pace) call.pace.slowDown(delay);
        else await sleep(delay);
        continue;
      }
      await book.release(reservation.id);
      throw new BusyError(response.status);
    }
    await book.release(reservation.id);
    throw new SarvamError(response.status, code);
  }
}

/** Retry-After when Sarvam sends it, in seconds or as a date; otherwise a doubling wait with jitter, so callers spread out. */
export function retryDelay(response: Response, attempt: number, now = Date.now()): number {
  const header = response.headers.get("retry-after")?.trim();
  if (header) {
    const seconds = Number(header);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
    if (Number.isFinite(ms) && ms >= 0) return Math.max(ms, 100);
  }
  const ceiling = 400 * 2 ** (attempt - 1);
  return ceiling / 2 + Math.random() * (ceiling / 2);
}

async function errorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { code?: unknown } };
    return typeof body.error?.code === "string" ? body.error.code : "";
  } catch {
    return "";
  }
}

function causeCode(err: unknown): string {
  const cause = (err as { cause?: { code?: unknown } } | undefined)?.cause;
  return typeof cause?.code === "string" ? cause.code : "";
}
