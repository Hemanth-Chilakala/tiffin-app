import type { z } from "zod";
import type { CreateStoryResponse, Story } from "../../contracts";
import { AppError } from "../errors";
import { checkAudio } from "../http";
import { enqueueStory } from "./queue";
import { isStoryId, toPublic, type StoryRecord } from "./record";
import { getStore, type Blob } from "./store";
import { hashToken, isInvited, newStoryId, newToken, roleFor, type Role } from "./tokens";

export const STORY_MAX_BYTES = 24 * 1024 * 1024;
export const STORY_MAX_MS = 3 * 60 * 1000;

const BEFORE_APPROVAL: Story["status"][] = ["awaiting_audio", "awaiting_approval"];

export async function createStory(inviteCode: string, elder: Story["elder"]): Promise<z.infer<typeof CreateStoryResponse>> {
  if (!isInvited(inviteCode)) throw new AppError("unauthorised", "That invitation code is not valid.");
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
  await store.putFile(id, "audio", { bytes, mime: info.mime });
  const updated = await store.update(id, (r) =>
    BEFORE_APPROVAL.includes(r.status)
      ? { ...r, status: "awaiting_approval", audio: { mime: info.mime, bytes: bytes.byteLength, durationMs: info.durationMs! } }
      : r,
  );
  if (!updated) {
    await store.remove(id);
    throw new AppError("not_found", "This story no longer exists.");
  }
  if (updated.status !== "awaiting_approval") throw new AppError("conflict", "This story has already been approved.");
}

export async function getAudio(id: string, token: string | null): Promise<Blob> {
  await authorise(id, token, ["owner", "record"]);
  const file = await getStore().getFile(id, "audio");
  if (!file) throw new AppError("not_found", "There is no recording yet.");
  return file;
}

/** Processing starts only here. Approving twice is harmless. */
export async function approve(id: string, token: string | null): Promise<void> {
  await authorise(id, token, ["owner", "record"]);
  let changed = false;
  const updated = await getStore().update(id, (r) => {
    changed = r.status === "awaiting_approval";
    return changed ? { ...r, status: "queued" } : r;
  });
  if (!updated) throw new AppError("not_found", "This story no longer exists.");
  if (updated.status === "awaiting_audio") throw new AppError("conflict", "There is no recording to approve yet.");
  if (changed) await enqueueStory(id);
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
