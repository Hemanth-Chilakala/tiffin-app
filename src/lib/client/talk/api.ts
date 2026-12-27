import type { z } from "zod";
import { ErrorResponse, TalkCreateRequest, TalkCreateResponse, TalkInvite, TalkJoinRequest, TalkState, TalkTurn, TalkVoiceResponse } from "../../contracts";
import { ApiError, deadline, getAudioBlob, TIME_LIMIT_MS, type RequestKind } from "../api";
import type { Sound } from "./machine";

export type TalkAccess = { talkId: string; token: string };
export type CreateInput = z.input<typeof TalkCreateRequest>;
export type Upload = { clip: "turn"; key: string; audio: Blob } | { clip: "line"; audio: Blob };
const path = (a: TalkAccess) => `/api/talk/${encodeURIComponent(a.talkId)}`;
const auth = (a: TalkAccess) => ({ "x-tiffin-token": a.token });

export function failureCode(error: unknown) {
  return error instanceof ApiError ? error.code : "network";
}

async function request<T>(url: string, signal: AbortSignal, kind: RequestKind, init: RequestInit,
  read: (body: unknown) => T): Promise<T> {
  const limit = deadline(TIME_LIMIT_MS[kind], signal);
  try {
    const res = await fetch(url, { cache: "no-store", ...init, signal: limit.signal });
    if (!res.ok) {
      const parsed = ErrorResponse.safeParse(await res.json().catch(() => null));
      const fallback = [401, 403, 404, 410].includes(res.status) ? "not_found" : "upstream";
      throw new ApiError(parsed.data?.error.code ?? fallback, parsed.data?.error.message ?? res.statusText, res.status);
    }
    const body = res.status === 204 ? undefined : await res.json();
    return read(body);
  } catch (error) {
    if (limit.timedOut()) throw new ApiError("timeout", "Talk timed out.", 0);
    if (signal.aborted) throw new ApiError("cancelled", "Stopped waiting.", 0);
    if (error instanceof ApiError) throw error;
    if (error instanceof TypeError) throw new ApiError("network", "Could not reach Tiffin.", 0);
    throw new ApiError("bad_response", "Unexpected talk response.", 0);
  } finally {
    limit.done();
  }
}

export function createTalk(input: CreateInput, signal: AbortSignal) {
  const parsed = TalkCreateRequest.safeParse(input);
  if (!parsed.success) throw new ApiError("bad_request", "Check the names.", 400);
  return request("/api/talk", signal, "story", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data),
  }, TalkCreateResponse.parse);
}

export function getTalk(a: TalkAccess, rev: number | undefined, signal: AbortSignal) {
  return request(path(a) + (rev === undefined ? "" : `?rev=${rev}`), signal, "status", { headers: auth(a) },
    body => body === undefined ? null : TalkState.parse(body));
}

export function look(a: TalkAccess, signal: AbortSignal) {
  return request(path(a) + "/join", signal, "status", { headers: auth(a) }, TalkInvite.parse);
}

function acknowledged(body: unknown) {
  if (body !== undefined) throw new ApiError("bad_response", "Missing acknowledgement.", 0);
}

export function join(a: TalkAccess, elderToken: string, signal: AbortSignal) {
  return request(path(a) + "/join", signal, "story", {
    method: "POST", headers: { ...auth(a), "content-type": "application/json" },
    body: JSON.stringify(TalkJoinRequest.parse({ elderToken })),
  }, acknowledged);
}

export function endTalk(a: TalkAccess, signal: AbortSignal) {
  return request(path(a), signal, "story", { method: "DELETE", headers: auth(a) }, acknowledged);
}

export function getSound(a: TalkAccess, sound: Sound, signal: AbortSignal) {
  const suffix = sound.kind === "line" ? "/line" : `/turns/${encodeURIComponent(sound.turnId)}/audio?kind=${sound.kind}`;
  return getAudioBlob(path(a) + suffix, a.token, signal);
}

async function upload(a: TalkAccess, item: Upload, signal: AbortSignal): Promise<TalkVoiceResponse | null> {
  if (item.clip === "line") {
    return request(path(a) + "/voice", signal, "live", {
      method: "PUT", headers: { ...auth(a), "content-type": "audio/wav" }, body: item.audio,
    }, TalkVoiceResponse.parse);
  }
  const body = new FormData();
  body.set("audio", item.audio, "turn.wav");
  body.set("key", item.key);
  await request(path(a) + "/turns", signal, "audio", { method: "POST", headers: auth(a), body }, TalkTurn.parse);
  return null;
}

export function retryable(error: unknown) {
  return ["network", "timeout", "bad_response"].includes(failureCode(error));
}

/** A lost response can mean the server already accepted the turn. Always resend the very same key. */
export async function sendClip(a: TalkAccess, item: Upload, signal: AbortSignal) {
  try {
    return await upload(a, item, signal);
  } catch (error) {
    if (item.clip !== "turn" || !retryable(error) || signal.aborted) throw error;
    await new Promise<void>(resolve => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, 1000);
      signal.addEventListener("abort", done);
    });
    if (signal.aborted) throw error;
    return upload(a, item, signal);
  }
}
