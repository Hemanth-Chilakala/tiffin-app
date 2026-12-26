import type { z } from "zod";
import {
  CallNextResponse,
  CallSayResponse,
  CallVoiceResponse,
  CreateStoryResponse,
  ErrorResponse,
  FamilyLinkResponse,
  FamilyStory,
  LetterResponse,
  ListenResponse,
  PracticeResponse,
  SayResponse,
  StatusResponse,
  Story,
  type CallLine,
  type ErrorCode,
  type FamilyLanguage,
  type Phrase,
  type Ticketed,
} from "../contracts";

/** `timeout`: no answer within the time limit. `cancelled`: the page stopped waiting. `photo_too_large`: a photo, not a recording. */
export type ApiFailure = ErrorCode | "network" | "bad_response" | "timeout" | "cancelled" | "photo_too_large";

export class ApiError extends Error {
  constructor(
    readonly code: ApiFailure,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const TOKEN_HEADER = "x-tiffin-token";

/**
 * How long each kind of request may take, body included, before the page stops waiting, in ms. A live turn is speech,
 * a language model and checks on the server: 2 to 4 s normally, about 20 s at worst, plus the upload. Reading a page or
 * translating a family page can take far longer, and a three-minute voice note on a phone network needs the most.
 */
export const TIME_LIMIT_MS = {
  status: 10_000,
  live: 25_000,
  voice: 20_000,
  story: 20_000,
  upload: 120_000,
  audio: 60_000,
  letter: 60_000,
  family: 60_000,
} as const;
export type RequestKind = keyof typeof TIME_LIMIT_MS;

/** A signal that fires after `ms`, or when `outer` does. `done()` clears the timer. */
export function deadline(ms: number, outer?: AbortSignal): { signal: AbortSignal; timedOut: () => boolean; done: () => void } {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, ms);
  const onOuter = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", onOuter, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => expired,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onOuter);
    },
  };
}

type Init = Omit<RequestInit, "signal"> & { signal?: AbortSignal };

/** One request, its body read inside the same time limit. Every failure becomes an ApiError. */
async function request<T>(path: string, init: Init, kind: RequestKind, read: (res: Response) => Promise<T>): Promise<T> {
  const limit = deadline(TIME_LIMIT_MS[kind], init.signal);
  try {
    const res = await fetch(path, { cache: "no-store", ...init, signal: limit.signal });
    if (!res.ok) throw await failure(res);
    return await read(res);
  } catch (error) {
    if (limit.timedOut()) throw new ApiError("timeout", "Tiffin took too long to answer.", 0);
    if (init.signal?.aborted) throw new ApiError("cancelled", "Stopped waiting.", 0);
    if (error instanceof ApiError) throw error;
    throw new ApiError("network", "Could not reach Tiffin. Check the connection.", 0);
  } finally {
    limit.done();
  }
}

async function failure(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: fall through to a generic failure.
  }
  const parsed = ErrorResponse.safeParse(body);
  if (parsed.success) return new ApiError(parsed.data.error.code, parsed.data.error.message, res.status);
  return new ApiError(res.status === 404 ? "not_found" : res.status === 413 ? "too_large" : "upstream", `Request failed (${res.status}).`, res.status);
}

const json =
  <T>(schema: z.ZodType<T>) =>
  async (res: Response): Promise<T> => {
    let body: unknown;
    try {
      body = await res.json();
    } catch (error) {
      // A body cut off by the time limit or a dropped connection is not a bad answer.
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError("bad_response", "Tiffin sent back something unexpected.", res.status);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError("bad_response", "Tiffin sent back something unexpected.", res.status);
    return parsed.data;
  };

const nothing = async () => undefined;
const auth = (token: string) => ({ [TOKEN_HEADER]: token });
const post = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const story = (id: string) => `/api/stories/${encodeURIComponent(id)}`;

export async function getStatus(): Promise<z.infer<typeof StatusResponse>> {
  return request("/api/status", {}, "status", json(StatusResponse));
}

export async function listen(input: {
  audio: Blob;
  elder: Story["elder"];
  recent: string[];
  /** Questions already asked in this call, in Telugu. */
  asked?: string[];
  signal?: AbortSignal;
}): Promise<ListenResponse> {
  const form = new FormData();
  form.append("audio", input.audio, fileName(input.audio, "turn"));
  form.append("elder", JSON.stringify(input.elder));
  form.append("recent", JSON.stringify(input.recent.slice(-4)));
  form.append("asked", JSON.stringify((input.asked ?? []).slice(-12)));
  return request("/api/listen", { method: "POST", body: form, signal: input.signal }, "live", json(ListenResponse));
}

export async function practice(
  input: ({ audio: Blob; target: Phrase } | { audio: Blob; demoQuestionId: string }) & { signal?: AbortSignal },
): Promise<PracticeResponse> {
  const form = new FormData();
  form.append("audio", input.audio, fileName(input.audio, "practice"));
  if ("target" in input) form.append("target", JSON.stringify(input.target));
  else form.append("demoQuestionId", input.demoQuestionId);
  return request("/api/practice", { method: "POST", body: form, signal: input.signal }, "live", json(PracticeResponse));
}

export async function callSay(input: {
  audio?: Blob;
  say?: Ticketed;
  history: CallLine[];
  suggested: string | null;
  last: boolean;
  signal?: AbortSignal;
}): Promise<CallSayResponse> {
  const form = new FormData();
  if (input.audio) form.append("audio", input.audio, fileName(input.audio, "turn"));
  if (input.say) form.append("say", JSON.stringify(input.say));
  form.append("history", JSON.stringify(input.history));
  form.append("suggested", JSON.stringify(input.suggested));
  form.append("last", JSON.stringify(input.last));
  return request("/api/call/say", { method: "POST", body: form, signal: input.signal }, "live", json(CallSayResponse));
}

export async function callNext(line: Ticketed, recent: string[], asked: string[], signal?: AbortSignal): Promise<CallNextResponse> {
  return request("/api/call/next", { ...post({ line, recent: recent.slice(-4), asked: asked.slice(-12) }), signal }, "live", json(CallNextResponse));
}

export async function callVoice(line: Ticketed, voice: "her" | "slow", signal?: AbortSignal): Promise<CallVoiceResponse> {
  return request("/api/call/voice", { ...post({ line, voice }), signal }, "voice", json(CallVoiceResponse));
}

export async function getSample(path: string, signal: AbortSignal): Promise<Blob> {
  return request(path, { signal, cache: "default" }, "story", (res) => res.blob());
}

export async function createStory(input: { elder: Story["elder"] }, signal?: AbortSignal) {
  return request("/api/stories", { ...post(input), signal }, "story", json(CreateStoryResponse));
}

export async function getStory(id: string, token: string, signal?: AbortSignal): Promise<Story> {
  return request(story(id), { headers: auth(token), signal }, "story", json(Story));
}

export async function deleteStory(id: string, token: string): Promise<void> {
  return request(story(id), { method: "DELETE", headers: auth(token) }, "story", nothing);
}

export async function putAudio(id: string, token: string, audio: Blob, signal?: AbortSignal): Promise<void> {
  const init = { method: "PUT", headers: { ...auth(token), "content-type": audio.type || "application/octet-stream" }, body: audio };
  return request(`${story(id)}/audio`, { ...init, signal }, "upload", nothing);
}

/** Resolves while the elder's recording link still works. */
export async function checkRecordLink(id: string, token: string): Promise<void> {
  return request(`${story(id)}/record`, { headers: auth(token) }, "status", nothing);
}

/** `family`: whoever told the story said the rest of the family may hear it too. */
export async function approve(id: string, token: string, family: boolean, signal?: AbortSignal): Promise<void> {
  const init = post({ family });
  return request(`${story(id)}/approve`, { ...init, signal, headers: { ...init.headers, ...auth(token) } }, "story", nothing);
}

/** A new link for relatives. Any earlier one stops working. */
export async function openFamily(id: string, token: string): Promise<string> {
  return (await request(`${story(id)}/family`, { method: "POST", headers: auth(token) }, "story", json(FamilyLinkResponse))).familyToken;
}

export async function closeFamily(id: string, token: string): Promise<void> {
  return request(`${story(id)}/family`, { method: "DELETE", headers: auth(token) }, "story", nothing);
}

export async function getFamilyStory(id: string, token: string, lang: FamilyLanguage, signal?: AbortSignal): Promise<FamilyStory> {
  return request(`/api/family/${encodeURIComponent(id)}?lang=${lang}`, { headers: auth(token), signal }, "family", json(FamilyStory));
}

/** The grandchild's own words, typed or spoken, in Telugu they can say. */
export async function sayYourWay(input: { text: string } | { audio: Blob }, elder: Story["elder"], signal?: AbortSignal): Promise<SayResponse> {
  const form = new FormData();
  if ("text" in input) form.append("text", input.text);
  else form.append("audio", input.audio, fileName(input.audio, "own"));
  form.append("elder", JSON.stringify(elder));
  return request("/api/say", { method: "POST", body: form, signal }, "live", json(SayResponse));
}

export async function readLetter(image: Blob, elder: Story["elder"], signal?: AbortSignal): Promise<LetterResponse> {
  const form = new FormData();
  form.append("image", image, "page.jpg");
  form.append("elder", JSON.stringify(elder));
  try {
    return await request("/api/letter", { method: "POST", body: form, signal }, "letter", json(LetterResponse));
  } catch (error) {
    // The server says "too large" for any upload; here it can only be the photo.
    if (error instanceof ApiError && error.code === "too_large") throw new ApiError("photo_too_large", error.message, error.status);
    throw error;
  }
}

/** Audio behind a token cannot go in an <audio src>, so it is fetched and played from a local object URL. */
export async function getAudioBlob(path: string, token: string, signal?: AbortSignal): Promise<Blob> {
  return request(path, { headers: auth(token), signal }, "audio", (res) => res.blob());
}

export const storyAudioPath = (id: string) => `${story(id)}/audio`;
export const questionAudioPath = (id: string, questionId: string) => `${story(id)}/questions/${encodeURIComponent(questionId)}/audio`;

/** Plain words for a failure, for the person holding the phone. */
export function describeFailure(error: unknown): { message: string; retryable: boolean; unavailable: boolean } {
  const code: ApiFailure = error instanceof ApiError ? error.code : "network";
  switch (code) {
    case "budget":
      return { message: "Live help has used its budget for now. The rest of Tiffin still works.", retryable: false, unavailable: true };
    case "paused":
      return { message: "Live help is paused for a while. Please try later.", retryable: false, unavailable: true };
    case "rate_limited":
      // The server knows whether it is a matter of seconds, an hour or a day, and says so.
      return { message: error instanceof ApiError && error.message ? error.message : "Tiffin is busy right now. Please try again in a moment.", retryable: true, unavailable: false };
    case "too_long":
    case "too_large":
      return { message: "That recording was too long to send.", retryable: false, unavailable: false };
    case "photo_too_large":
      return { message: "That photo is too large to send. Try a smaller one, or a screenshot of the page.", retryable: false, unavailable: false };
    case "unauthorised":
      return { message: "This link no longer works. It may have been used already or deleted.", retryable: false, unavailable: false };
    case "not_found":
      return { message: "Tiffin could not find this. It may have been deleted.", retryable: false, unavailable: false };
    case "timeout":
      return { message: "Tiffin took too long to answer. Try again.", retryable: true, unavailable: false };
    case "network":
    case "cancelled":
      return { message: "Could not reach Tiffin. Check the connection and try again.", retryable: true, unavailable: false };
    default:
      return { message: "Something went wrong on our side. Try again.", retryable: true, unavailable: false };
  }
}

function fileName(blob: Blob, base: string): string {
  const type = blob.type;
  const ext = type.includes("webm") ? "webm" : type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "bin";
  return `${base}.${ext}`;
}
