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

export type ApiFailure = ErrorCode | "network" | "bad_response";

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

async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("network", "Could not reach Tiffin. Check the connection.", 0);
  }
  if (res.ok) return res;
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: fall through to a generic failure.
  }
  const parsed = ErrorResponse.safeParse(body);
  if (parsed.success) throw new ApiError(parsed.data.error.code, parsed.data.error.message, res.status);
  throw new ApiError(res.status === 404 ? "not_found" : "upstream", `Request failed (${res.status}).`, res.status);
}

async function json<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiError("bad_response", "Tiffin sent back something unexpected.", res.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError("bad_response", "Tiffin sent back something unexpected.", res.status);
  return parsed.data;
}

const auth = (token: string) => ({ [TOKEN_HEADER]: token });

export async function getStatus(): Promise<z.infer<typeof StatusResponse>> {
  return json(await send("/api/status", {}), StatusResponse);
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
  return json(await send("/api/listen", { method: "POST", body: form, signal: input.signal }), ListenResponse);
}

export async function practice(input: { audio: Blob; target: Phrase } | { audio: Blob; demoQuestionId: string }): Promise<PracticeResponse> {
  const form = new FormData();
  form.append("audio", input.audio, fileName(input.audio, "practice"));
  if ("target" in input) form.append("target", JSON.stringify(input.target));
  else form.append("demoQuestionId", input.demoQuestionId);
  return json(await send("/api/practice", { method: "POST", body: form }), PracticeResponse);
}

export async function callSay(input: {
  audio?: Blob;
  say?: Ticketed;
  history: CallLine[];
  suggested: string | null;
  last: boolean;
}): Promise<CallSayResponse> {
  const form = new FormData();
  if (input.audio) form.append("audio", input.audio, fileName(input.audio, "turn"));
  if (input.say) form.append("say", JSON.stringify(input.say));
  form.append("history", JSON.stringify(input.history));
  form.append("suggested", JSON.stringify(input.suggested));
  form.append("last", JSON.stringify(input.last));
  return json(await send("/api/call/say", { method: "POST", body: form }), CallSayResponse);
}

const post = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function callNext(line: Ticketed, recent: string[], asked: string[]): Promise<CallNextResponse> {
  return json(await send("/api/call/next", post({ line, recent: recent.slice(-4), asked: asked.slice(-12) })), CallNextResponse);
}

export async function callVoice(line: Ticketed, voice: "her" | "slow"): Promise<CallVoiceResponse> {
  return json(await send("/api/call/voice", post({ line, voice })), CallVoiceResponse);
}

export async function createStory(input: { elder: Story["elder"] }) {
  const res = await send("/api/stories", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return json(res, CreateStoryResponse);
}

export async function getStory(id: string, token: string): Promise<Story> {
  return json(await send(`/api/stories/${encodeURIComponent(id)}`, { headers: auth(token) }), Story);
}

export async function deleteStory(id: string, token: string): Promise<void> {
  await send(`/api/stories/${encodeURIComponent(id)}`, { method: "DELETE", headers: auth(token) });
}

export async function putAudio(id: string, token: string, audio: Blob): Promise<void> {
  await send(`/api/stories/${encodeURIComponent(id)}/audio`, {
    method: "PUT",
    headers: { ...auth(token), "content-type": audio.type || "application/octet-stream" },
    body: audio,
  });
}

/** `family`: whoever told the story said the rest of the family may hear it too. */
export async function approve(id: string, token: string, family: boolean): Promise<void> {
  const init = post({ family });
  await send(`/api/stories/${encodeURIComponent(id)}/approve`, { ...init, headers: { ...init.headers, ...auth(token) } });
}

/** A new link for relatives. Any earlier one stops working. */
export async function openFamily(id: string, token: string): Promise<string> {
  return (await json(await send(`/api/stories/${encodeURIComponent(id)}/family`, { method: "POST", headers: auth(token) }), FamilyLinkResponse)).familyToken;
}

export async function closeFamily(id: string, token: string): Promise<void> {
  await send(`/api/stories/${encodeURIComponent(id)}/family`, { method: "DELETE", headers: auth(token) });
}

export async function getFamilyStory(id: string, token: string, lang: FamilyLanguage): Promise<FamilyStory> {
  return json(await send(`/api/family/${encodeURIComponent(id)}?lang=${lang}`, { headers: auth(token) }), FamilyStory);
}

/** The grandchild's own words, typed or spoken, in Telugu they can say. */
export async function sayYourWay(input: { text: string } | { audio: Blob }, elder: Story["elder"]): Promise<SayResponse> {
  const form = new FormData();
  if ("text" in input) form.append("text", input.text);
  else form.append("audio", input.audio, fileName(input.audio, "own"));
  form.append("elder", JSON.stringify(elder));
  return json(await send("/api/say", { method: "POST", body: form }), SayResponse);
}

export async function readLetter(image: Blob, elder: Story["elder"]): Promise<LetterResponse> {
  const form = new FormData();
  form.append("image", image, "page.jpg");
  form.append("elder", JSON.stringify(elder));
  return json(await send("/api/letter", { method: "POST", body: form }), LetterResponse);
}

/** Audio behind a token cannot go in an <audio src>, so it is fetched and played from a local object URL. */
export async function getAudioBlob(path: string, token: string): Promise<Blob> {
  return (await send(path, { headers: auth(token) })).blob();
}

export const storyAudioPath = (id: string) => `/api/stories/${encodeURIComponent(id)}/audio`;
export const questionAudioPath = (id: string, questionId: string) =>
  `/api/stories/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}/audio`;

/** Plain words for a failure, for the person holding the phone. */
export function describeFailure(error: unknown): { message: string; retryable: boolean; unavailable: boolean } {
  const code: ApiFailure = error instanceof ApiError ? error.code : "network";
  switch (code) {
    case "budget":
      return { message: "Live help has used its budget for now. The rest of Tiffin still works.", retryable: false, unavailable: true };
    case "paused":
      return { message: "Live help is paused for a while. Please try later.", retryable: false, unavailable: true };
    case "rate_limited":
      return { message: "That was a lot of tries in a short time. Wait a minute and try again.", retryable: true, unavailable: true };
    case "too_long":
    case "too_large":
      return { message: "That recording was too long to send.", retryable: false, unavailable: false };
    case "unauthorised":
      return { message: "This link no longer works. It may have been used already or deleted.", retryable: false, unavailable: false };
    case "not_found":
      return { message: "Tiffin could not find this. It may have been deleted.", retryable: false, unavailable: false };
    case "network":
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
