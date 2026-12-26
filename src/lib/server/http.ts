import { ZodError } from "zod";
import type { ErrorCode } from "../contracts";
import { inspectAudio, type AudioInfo } from "./audio-info";
import { AppError } from "./errors";
import { log } from "./log";
import { AmbiguousCallError, SarvamError } from "./sarvam";
export { whileConnected } from "./sarvam/client";

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export function errorBody(code: ErrorCode, message: string, status: number, retryAfterS?: number): Response {
  const res = json({ error: { code, message } }, status);
  if (retryAfterS !== undefined) res.headers.set("retry-after", String(Math.max(1, Math.ceil(retryAfterS))));
  return res;
}

/** Turns any failure into an ErrorResponse. Only codes reach the log, never the content of the request. */
export function toErrorResponse(err: unknown, route: string): Response {
  if (err instanceof AppError) {
    log("request_refused", { route, code: err.code });
    return errorBody(err.code, err.message, err.status, err.retryAfterS);
  }
  if (err instanceof ZodError || err instanceof SyntaxError) {
    log("request_refused", { route, code: "bad_request" });
    return errorBody("bad_request", "Something in the request was not as expected.", 400);
  }
  if (err instanceof SarvamError) {
    log("sarvam_error", { route, status: err.status, sarvamCode: err.sarvamCode });
    if (err.status === 402) return errorBody("budget", "Tiffin has used its budget for now.", 503);
    if (err.status === 400) return errorBody("bad_request", "The speech service could not read this recording.", 400);
    return errorBody("upstream", "The speech service is having trouble. Please try again.", 502);
  }
  if (err instanceof AmbiguousCallError) {
    log("sarvam_ambiguous", { route, kind: err.kind });
    return errorBody("upstream", "The speech service took too long. Please try again.", 504);
  }
  log("request_failed", { route, error: err instanceof Error ? err.name : "unknown" });
  return errorBody("upstream", "Something went wrong on our side. Please try again.", 500);
}

export interface AudioUpload {
  bytes: Uint8Array;
  info: AudioInfo;
}

/** Refuses a body that says it is too big before reading it. */
export function checkContentLength(request: Request, maxBytes: number): void {
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) throw new AppError("too_large", "That recording is too large.");
}

/** Validates an uploaded recording by its own bytes: size, a known audio format, and duration when the file states it. */
export function checkAudio(bytes: Uint8Array, maxBytes: number, maxMs: number): AudioUpload {
  if (bytes.byteLength === 0) throw new AppError("bad_request", "The recording is empty.");
  if (bytes.byteLength > maxBytes) throw new AppError("too_large", "That recording is too large.");
  const info = inspectAudio(bytes);
  if (!info) throw new AppError("bad_request", "That does not look like a recording Tiffin can read.");
  // A little slack: recorders stop a few frames after the limit.
  if (info.durationMs !== null && info.durationMs > maxMs + 500) {
    throw new AppError("too_long", `Recordings can be at most ${Math.round(maxMs / 1000)} seconds.`);
  }
  return { bytes, info };
}

export async function audioFromForm(form: FormData, maxBytes: number, maxMs: number): Promise<AudioUpload> {
  const file = form.get("audio");
  if (!(file instanceof Blob)) throw new AppError("bad_request", "No recording was sent.");
  if (file.size > maxBytes) throw new AppError("too_large", "That recording is too large.");
  if (file.type && !/^(audio|video)\//.test(file.type)) throw new AppError("bad_request", "That does not look like a recording.");
  return checkAudio(new Uint8Array(await file.arrayBuffer()), maxBytes, maxMs);
}

export function jsonField(form: FormData, name: string): unknown {
  const value = form.get(name);
  if (typeof value !== "string") return undefined;
  return JSON.parse(value);
}

/** Reads a raw body, stopping as soon as it passes `maxBytes`, whatever the headers claim. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  checkContentLength(request, maxBytes);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError("too_large", "That recording is too large.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export function tokenOf(request: Request): string | null {
  return request.headers.get("x-tiffin-token");
}

export function audioResponse(bytes: Uint8Array, mime: string): Response {
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: { "content-type": mime, "content-length": String(bytes.byteLength), "cache-control": "private, no-store" },
  });
}
