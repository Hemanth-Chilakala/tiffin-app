import type { Question, Segment, Story } from "../../contracts";
import { letterReading } from "../roman";

/** What the server keeps about a story. Only `toPublic` decides what leaves the server. */
export interface StoryRecord {
  id: string;
  elder: Story["elder"];
  titleEn: string | null;
  status: Story["status"];
  failure: string | null;
  createdAt: string;
  updatedAt: string;
  /** SHA-256 of each token. The tokens themselves are never stored. */
  ownerHash: string;
  recordHash: string;
  /** `file` is new for every upload, so a late upload can never replace a recording that was approved. */
  audio: { mime: string; bytes: number; durationMs: number; file?: string } | null;
  batch: BatchProgress | null;
  /** Set just before the batch job is requested, so a crash mid-request is never mistaken for "not tried yet". */
  batchRequested: boolean;
  segments: Segment[];
  /** Set once questions are written, even when none passed, so they are never written twice. */
  questionsWritten: boolean;
  questions: StoredQuestion[];
  lease: { holder: string; until: number } | null;
}

export interface BatchProgress {
  jobId: string;
  reservationId: string;
  uploaded: boolean;
  /** Set before asking Sarvam to start: from then on the job may be billed. */
  startRequested: boolean;
  started: boolean;
}

export type StoredQuestion = Omit<Question, "slowAudioUrl"> & { hasSlowAudio: boolean };

const ID = /^[A-Za-z0-9_-]{8,40}$/;

/** Ids reach file paths and object names, so only plain ids are accepted. */
export function isStoryId(id: string): boolean {
  return ID.test(id);
}

export function toPublic(r: StoryRecord): Story {
  return {
    id: r.id,
    elder: r.elder,
    titleEn: r.titleEn,
    status: r.status,
    failure: r.failure,
    audioUrl: r.audio ? `/api/stories/${r.id}/audio` : null,
    durationMs: r.audio ? Math.max(1, Math.round(r.audio.durationMs)) : null,
    segments: r.segments.map((s) => ({ ...s, roman: letterReading(s.te, r.elder) })),
    questions: r.questions.map(({ hasSlowAudio, ...q }) => ({
      ...q,
      slowAudioUrl: hasSlowAudio ? `/api/stories/${r.id}/questions/${q.id}/audio` : null,
    })),
    createdAt: r.createdAt,
  };
}
