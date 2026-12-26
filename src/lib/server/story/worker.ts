import { randomUUID } from "node:crypto";
import { AppError } from "../errors";
import { log } from "../log";
import { sleep } from "../lock";
import {
  abandonBatch, AmbiguousCallError, asBackground, batchStatus, BusyError, createBatchJob, finishBatch, SarvamError, speak, startBatchJob, uploadBatchAudio,
} from "../sarvam";
import { checkSegments, isChecked, translateSegments, writeQuestions } from "./language";
import type { Segment } from "../../contracts";
import type { StoredQuestion, StoryRecord } from "./record";
import { buildSegments } from "./segments";
import { getStore, putDerivedFile, type StoryStore } from "./store";

export type RunResult = "done" | "pending" | "busy" | "gone";

const LEASE_MS = 5 * 60 * 1000;
const POLL_MS = 4000;
/**
 * Runs are 15 seconds apart, so a story waits out at least 15 minutes of a busy service. After that it is finished with
 * what there is (see `makeDo`), or called failed if it has no transcript yet.
 */
export const MAX_BUSY_RUNS = 60;

/**
 * Moves a story forward one saved step at a time until it is ready, failed, or out of time.
 * Every step stores its result before the next paid call, and each line's check is stored as it finishes, so running it
 * again after a crash or a busy turn-away repeats no finished check. Questions are written in one go: a run turned away
 * while writing them writes them again.
 */
export async function runStory(id: string, budgetMs: number, s: StoryStore = getStore()): Promise<RunResult> {
  const holder = randomUUID();
  const deadline = Date.now() + budgetMs;
  const leased = await s.update(id, (r) => {
    if (r.lease && r.lease.until > Date.now() && r.lease.holder !== holder) return r;
    return { ...r, lease: { holder, until: Date.now() + LEASE_MS } };
  });
  if (!leased) return "gone";
  if (leased.lease?.holder !== holder) return "busy";

  try {
    for (;;) {
      const r = await s.get(id);
      if (!r) return "gone";
      if (r.status === "ready" || r.status === "failed") return "done";
      if (Date.now() > deadline) return "pending";
      // Someone may be on a call right now: story work gives way to them.
      const makeDo = (r.busyRuns ?? 0) >= MAX_BUSY_RUNS;
      const outcome = await asBackground(() => step(r, s, deadline, makeDo)).catch(async (err: unknown) => {
        if (!(err instanceof BusyError) || (r.busyRuns ?? 0) >= MAX_BUSY_RUNS) throw err;
        return (await s.update(id, (x) => ({ ...x, busyRuns: (x.busyRuns ?? 0) + 1 }))) ? ("pending" as const) : ("gone" as const);
      });
      if (outcome === "gone") return "gone";
      if (outcome === "pending") return "pending";
    }
  } catch (err) {
    await fail(s, id, err);
    return "done";
  } finally {
    await s.update(id, (r) => (r.lease?.holder === holder ? { ...r, lease: null } : r));
  }
}

type StepOutcome = "next" | "pending" | "gone";

/** `makeDo`: Sarvam has turned this story away too often, so whatever it still turns away is done without. */
async function step(r: StoryRecord, s: StoryStore, deadline: number, makeDo: boolean): Promise<StepOutcome> {
  switch (r.status) {
    case "queued":
      return advance(s, r.id, (x) => ({ ...x, status: "transcribing" }));
    case "transcribing":
      return transcribe(r, s, deadline);
    case "translating":
      return translate(r, s, makeDo);
    case "checking":
      return check(r, s, makeDo);
    default:
      throw new Error(`a story cannot be processed in status ${r.status}`);
  }
}

async function advance(s: StoryStore, id: string, fn: (r: StoryRecord) => StoryRecord): Promise<StepOutcome> {
  return (await s.update(id, fn)) ? "next" : "gone";
}

async function transcribe(r: StoryRecord, s: StoryStore, deadline: number): Promise<StepOutcome> {
  if (!r.audio) throw new AppError("bad_request", "There is no recording to process.");
  let batch = r.batch;
  if (!batch) {
    if (r.batchRequested) {
      // An earlier attempt may have created a job that Sarvam is billing. It is not repeated automatically.
      throw new StoryFailure("The transcription did not finish. Please delete this story and record it again.");
    }
    if (!(await s.update(r.id, (x) => ({ ...x, batchRequested: true })))) return "gone";
    const job = await createBatchJob(r.audio.durationMs).catch(async (err: unknown) => {
      // Refused while busy, so no job exists and the next run may ask again.
      if (err instanceof BusyError) await s.update(r.id, (x) => ({ ...x, batchRequested: false }));
      throw err;
    });
    batch = { jobId: job.jobId, reservationId: job.reservationId, uploaded: false, startRequested: false, started: false };
    const saved = batch;
    if (!(await s.update(r.id, (x) => ({ ...x, batch: saved })))) return "gone";
  }
  const job = { jobId: batch.jobId, reservationId: batch.reservationId };

  if (!batch.uploaded) {
    const audio = await s.getFile(r.id, r.audio?.file ?? "audio");
    if (!audio) throw new AppError("not_found", "The recording is missing.");
    await uploadBatchAudio(batch.jobId, audio.bytes, audio.mime);
    if (!(await s.update(r.id, (x) => (x.batch ? { ...x, batch: { ...x.batch, uploaded: true } } : x)))) return "gone";
  }
  if (!batch.started) {
    if (!(await s.update(r.id, (x) => (x.batch ? { ...x, batch: { ...x.batch, startRequested: true } } : x)))) return "gone";
    try {
      await startBatchJob(batch.jobId);
    } catch (err) {
      // Started by an earlier run that crashed before saving it: the job is already past "Accepted".
      const status = await batchStatus(batch.jobId);
      if (status.job_state === "Accepted") throw err;
    }
    if (!(await s.update(r.id, (x) => (x.batch ? { ...x, batch: { ...x.batch, started: true } } : x)))) return "gone";
  }

  for (;;) {
    const status = await batchStatus(batch.jobId);
    if (status.job_state === "Completed") break;
    if (status.job_state === "Failed") {
      await abandonBatch(job);
      throw new StoryFailure("The speech service could not transcribe this recording.");
    }
    if (Date.now() + POLL_MS > deadline) return "pending";
    if (!(await s.get(r.id))) return "gone";
    await sleep(POLL_MS);
  }

  const transcript = await finishBatch(job, r.audio.durationMs);
  const segments = buildSegments(transcript.words);
  if (segments.length === 0) throw new StoryFailure("We could not hear any speech in this recording.");
  return advance(s, r.id, (x) => ({
    ...x,
    status: "translating",
    segments: segments.map((g) => ({ ...g, en: "", support: { status: "listen" as const, reasons: [] } })),
  }));
}

async function translate(r: StoryRecord, s: StoryStore, makeDo: boolean): Promise<StepOutcome> {
  const { en, title } = await translateSegments(r.segments, r.elder).catch((err: unknown) => {
    // Their voice and their words are kept; with no English, every line is marked as one to listen to.
    if (makeDo && err instanceof BusyError) return { en: {} as Record<string, string>, title: "" };
    throw err;
  });
  return advance(s, r.id, (x) => ({
    ...x,
    status: "checking",
    titleEn: title || null,
    segments: x.segments.map((g) => ({ ...g, en: (en[g.id] ?? "").trim() })),
  }));
}

async function check(r: StoryRecord, s: StoryStore, makeDo: boolean): Promise<StepOutcome> {
  let current = r;
  // Each check is saved as it finishes, and checks are saved before questions are written, so neither is paid twice.
  if (!current.segments.every(isChecked)) {
    let gone = false;
    const save = async (g: Segment) => {
      const saved = await s.update(r.id, (x) => ({
        ...x,
        // Only onto the same line with the same English, and never over a check already saved.
        segments: x.segments.map((y) => (y.id === g.id && y.te === g.te && y.en === g.en && !isChecked(y) ? { ...y, support: g.support } : y)),
      }));
      if (!saved) gone = true;
    };
    await checkSegments(current.segments, current.elder, { onChecked: save, makeDo });
    const saved = gone ? null : await s.get(r.id);
    if (!saved) return "gone";
    current = saved;
  }
  if (!current.questionsWritten) {
    const drafts = await writeQuestions(current.segments, current.elder, makeDo);
    const questions: StoredQuestion[] = drafts.map((q) => ({ ...q, answer: null, hasSlowAudio: false }));
    const saved = await s.update(r.id, (x) => ({ ...x, questionsWritten: true, questions }));
    if (!saved) return "gone";
    current = saved;
  }
  for (const q of current.questions.filter((x) => !x.hasSlowAudio)) {
    let audio: Uint8Array;
    try {
      audio = await speak(q.te);
    } catch (err) {
      // Busy: the story waits for its slow readings, unless it has waited too long already.
      if (err instanceof BusyError && !makeDo) throw err;
      // The story is finished without it; the page then simply does not offer the slow reading.
      log("story_slow_voice_failed", { error: err instanceof Error ? err.name : "unknown" });
      continue;
    }
    if (!(await putDerivedFile(s, r.id, `question-${q.id}`, { bytes: audio, mime: "audio/wav" }))) return "gone";
    const saved = await s.update(r.id, (x) => ({
      ...x,
      questions: x.questions.map((y) => (y.id === q.id ? { ...y, hasSlowAudio: true } : y)),
    }));
    if (!saved) return "gone";
  }
  return advance(s, r.id, (x) => ({ ...x, status: "ready" }));
}

/** A failure whose message is written for the family. */
export class StoryFailure extends Error {}

async function fail(s: StoryStore, id: string, err: unknown): Promise<void> {
  let message = "Something went wrong while preparing this story.";
  if (err instanceof StoryFailure) message = err.message;
  else if (err instanceof AppError && (err.code === "budget" || err.code === "paused")) message = err.message;
  else if (err instanceof SarvamError && err.status === 402) message = "Tiffin has used its budget for now.";
  else if (err instanceof AmbiguousCallError) message = "The speech service did not answer in time. Please delete this story and record it again.";
  log("story_failed", {
    error: err instanceof Error ? err.name : "unknown",
    code: err instanceof AppError ? err.code : err instanceof SarvamError ? err.sarvamCode : undefined,
    status: err instanceof SarvamError ? err.status : undefined,
  });
  const failed = await s.update(id, (r) => ({ ...r, status: "failed", failure: message }));
  // A job that was never asked to start cannot have been billed, so its reservation is released.
  if (failed?.batch && !failed.batch.startRequested) await abandonBatch(failed.batch);
}
