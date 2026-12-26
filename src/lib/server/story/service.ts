import { randomBytes } from "node:crypto";
import type { z } from "zod";
import type { CreateStoryResponse, Story } from "../../contracts";
import { AppError } from "../errors";
import { checkAudio, readBody } from "../http";
import { enqueueStory } from "./queue";
import { isStoryId, toPublic, type StoryRecord } from "./record";
import { getStore, type Blob } from "./store";
import { hashToken, newStoryId, newToken, roleFor, type Role } from "./tokens";

export const STORY_MAX_BYTES = 24 * 1024 * 1024;
export const STORY_MAX_MS = 3 * 60 * 1000;

/** The object holding the recording. */
export const audioFile = (r: StoryRecord): string => r.audio?.file ?? "audio";

const BEFORE_APPROVAL: Story["status"][] = ["awaiting_audio", "awaiting_approval"];

export async function createStory(elder: Story["elder"]): Promise<z.infer<typeof CreateStoryResponse>> {
  const ownerToken = newToken();
  const recordToken = newToken();
  const now = new Date().toISOString();
  const record: StoryRecord = {
    id: newStoryId(),
    elder,
    titleEn: null,
    status: "awaiting_audio",
    failure: null,
    createdAt: now,
    updatedAt: now,
    ownerHash: hashToken(ownerToken),
    recordHash: hashToken(recordToken),
    audio: null,
    batch: null,
    batchRequested: false,
    segments: [],
    questionsWritten: false,
    questions: [],
    lease: null,
  };
  await getStore().create(record);
  return { storyId: record.id, ownerToken, recordToken };
}

/**
 * Finds the story and the caller's role. The recording token works only until the story is approved.
 * A missing story and a wrong token look the same from outside.
 */
export async function authorise(id: string, token: string | null, allowed: Role[]): Promise<{ record: StoryRecord; role: Role }> {
  const denied = new AppError("unauthorised", "This link is not valid, or it has expired.");
  if (!isStoryId(id)) throw denied;
  const record = await getStore().get(id);
  if (!record) throw denied;
  const role = roleFor(token, record);
  if (!role || !allowed.includes(role)) throw denied;
  if (role === "record" && !BEFORE_APPROVAL.includes(record.status)) throw denied;
  return { record, role };
}

export async function readStory(id: string, token: string | null): Promise<Story> {
  const { record } = await authorise(id, token, ["owner"]);
  return toPublic(record);
}

export async function putAudio(id: string, token: string | null, bytes: Uint8Array): Promise<void> {
  const { record } = await authorise(id, token, ["owner", "record"]);
  if (!BEFORE_APPROVAL.includes(record.status)) throw new AppError("conflict", "This story has already been approved.");
  const { info } = checkAudio(bytes, STORY_MAX_BYTES, STORY_MAX_MS);
  // The duration decides the reservation for transcription, so a file that hides it is refused.
  if (info.durationMs === null) throw new AppError("bad_request", "Tiffin could not read how long this recording is.");
  const store = getStore();
  const name = `audio-${randomBytes(8).toString("hex")}`;
  await store.putFile(id, name, { bytes, mime: info.mime });
  let replaced: string | null = null;
  const updated = await store.update(id, (r) => {
    replaced = null;
    if (!BEFORE_APPROVAL.includes(r.status)) return r;
    replaced = r.audio ? audioFile(r) : null;
    return { ...r, status: "awaiting_approval", audio: { mime: info.mime, bytes: bytes.byteLength, durationMs: info.durationMs!, file: name } };
  });
  if (!updated) {
    await store.remove(id);
    throw new AppError("not_found", "This story no longer exists.");
  }
  if (updated.audio?.file !== name) {
    await store.removeFile(id, name);
    throw new AppError("conflict", "This story has already been approved.");
  }
  if (replaced) await store.removeFile(id, replaced);
}

/** Only the owner can listen. The recording link is for recording, and may have been passed around. */
export async function getAudio(id: string, token: string | null): Promise<Blob> {
  const { record } = await authorise(id, token, ["owner"]);
  const file = await getStore().getFile(id, audioFile(record));
  if (!file) throw new AppError("not_found", "There is no recording yet.");
  return file;
}

/**
 * Processing starts only here. Approving twice is harmless, and only the approval that starts processing decides
 * whether relatives may be given a link: `family` must be exactly true, anything else keeps the story for the owner.
 */
export async function approve(id: string, token: string | null, family = false): Promise<void> {
  await authorise(id, token, ["owner", "record"]);
  let changed = false;
  const updated = await getStore().update(id, (r) => {
    changed = r.status === "awaiting_approval";
    return changed ? { ...r, status: "queued", family: family === true ? "off" : "not_allowed", familyHash: null } : r;
  });
  if (!updated) throw new AppError("not_found", "This story no longer exists.");
  if (updated.status === "awaiting_audio") throw new AppError("conflict", "There is no recording to approve yet.");
  if (!changed) return;
  try {
    await enqueueStory(id);
  } catch (error) {
    // Nothing will pick it up, so the send button must work again.
    await getStore().update(id, (r) => (r.status === "queued" ? { ...r, status: "awaiting_approval" } : r));
    throw error;
  }
}

/** The body of an approval. Only an explicit `"family": true` lets relatives in; no body, any other value or a body that is not JSON mean no. */
export async function familyChoice(request: Request): Promise<boolean> {
  const bytes = await readBody(request, 1024);
  if (bytes.byteLength === 0) return false;
  try {
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof body === "object" && body !== null && (body as { family?: unknown }).family === true;
  } catch {
    return false;
  }
}

export async function deleteStory(id: string, token: string | null): Promise<void> {
  await authorise(id, token, ["owner"]);
  await getStore().remove(id);
}

export async function questionAudio(id: string, questionId: string, token: string | null): Promise<Blob> {
  const { record } = await authorise(id, token, ["owner"]);
  const question = record.questions.find((q) => q.id === questionId);
  if (!question?.hasSlowAudio) throw new AppError("not_found", "There is no audio for this question.");
  const file = await getStore().getFile(id, `question-${question.id}`);
  if (!file) throw new AppError("not_found", "There is no audio for this question.");
  return file;
}
