import type { FamilyLanguage, Question, Segment, Story } from "../../contracts";
import { letterReading } from "../roman";
import type { Role } from "./tokens";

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
  /**
   * `file` is new for every upload, so a late upload can never replace a recording that was approved; approval names
   * the one it saw. `by` is whose link uploaded it, missing on older stories. `sample` marks the made-up demo recording.
   */
  audio: { mime: string; bytes: number; durationMs: number; file?: string; by?: Role; sample?: true } | null;
  batch: BatchProgress | null;
  /** Set just before the batch job is requested, so a crash mid-request is never mistaken for "not tried yet". */
  batchRequested: boolean;
  /** Runs that Sarvam turned away because it was busy. The story waits its turn, but not for ever. */
  busyRuns?: number;
  segments: Segment[];
  /** Set once questions are written, even when none passed, so they are never written twice. */
  questionsWritten: boolean;
  questions: StoredQuestion[];
  lease: { holder: string; until: number } | null;
  /** Set once, by the approval that starts processing. Missing on older stories, which means "not_allowed". */
  family?: Story["family"];
  /** SHA-256 of the relatives' link while it is on. The link itself is never stored. */
  familyHash?: string | null;
  /** The story in each language a relative has opened, made once and kept until the story is deleted. */
  familyTexts?: Partial<Record<ReadLanguage, FamilyText>>;
  /** Who is translating into a language right now, so two relatives opening it at once pay only once. */
  familyLeases?: Partial<Record<ReadLanguage, { holder: string; until: number }>>;
  /** Paid work on a language that one request could not finish, so the next request carries on instead of paying again. */
  familyWork?: Partial<Record<ReadLanguage, FamilyWork>>;
}

/** A family translation part done: each stage keeps what came back, keyed like the items. */
export interface FamilyWork {
  /** The English it was made from. If that changed, the work starts again. */
  basis: string;
  first: Record<string, string>;
  checked: Record<string, { text: string; reasons: string[] }>;
  second: Record<string, string>;
  /** Characters already sent to the second translator, which is billed by the character. */
  secondChars: number;
  rechecked: Record<string, { text: string; reasons: string[] }>;
}

export type ReadLanguage = Exclude<FamilyLanguage, "en-IN">;

/** `ok` is false where the translation did not pass its check, or the story itself says "listen". Null means: show the English. */
export interface FamilyText {
  title: string | null;
  lines: Record<string, { text: string; ok: boolean }>;
  questions: Record<string, string | null>;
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
    family: r.family ?? "not_allowed",
    uploadedBy: r.audio?.by === "record" ? "elder" : r.audio?.by === "owner" ? "owner" : null,
    ...(r.audio?.sample ? { sample: true } : {}),
  };
}
