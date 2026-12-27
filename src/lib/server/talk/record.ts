import type { Phrase, TalkMode, TalkSide, TalkState, TalkTurn, TalkWords } from "../../contracts";
import type { Elder } from "../checks/question";
import type { ConsentLine, Exchange } from "./ports";

export const TALK_TURNS_MAX = 60;
export const TALK_LIFETIME_MS = 2 * 60 * 60 * 1000;
/** A turn still working after this reads as failed, and is written so on the next read. */
export const TURN_TIMEOUT_MS = 45_000;

/** A turn as kept. `files` exist only while it is ready: a turn that is not carried across keeps no audio at all. */
export interface StoredTurn {
  id: string;
  /** Made up by the phone, so sending again after a lost answer is the same turn. */
  key: string;
  from: TalkSide;
  status: TalkTurn["status"];
  reason: TalkTurn["reason"];
  heard: TalkWords | null;
  said: TalkWords | null;
  own: boolean;
  backEn: string | null;
  question: Phrase | null;
  voiceMs: number | null;
  envelope: TalkTurn["envelope"];
  startedAt: number;
  files: { voice: string; original: string } | null;
}

/** The accepted sample, with the consent it carries: when it was given and the line that was read. */
export interface VoiceSample {
  file: string;
  consentAt: string;
  line: string;
  durationMs: number;
}

/** What the server keeps about a talk. Only `stateFor` decides what each phone sees. */
export interface TalkRecord {
  id: string;
  mode: TalkMode;
  young: string;
  elder: Elder;
  /** Her day in "alone", as in the practice call. */
  day: number;
  /** SHA-256 of each token; the tokens themselves are never stored. `elderHash` is set once, when the invite is traded. */
  youngHash: string;
  inviteHash: string | null;
  elderHash: string | null;
  joined: Record<TalkSide, boolean>;
  lines: { young: ConsentLine; elder: ConsentLine | null };
  voices: Record<TalkSide, VoiceSample | null>;
  turns: StoredTurn[];
  /** Goes up with every change, so a phone that already has this one gets 204. */
  rev: number;
  /** Set just before the talk is removed, so a removal cut short is finished by whoever comes next. */
  closed: boolean;
  createdAt: string;
  expiresAt: string;
  updatedAt: string;
}

/** Twenty seconds at 25 a second. A longer voice keeps its whole length at fewer values a second. */
export const ENVELOPE_MAX_VALUES = 500;
/**
 * A talk is one Firestore document, which may hold at most 1 MiB. This leaves room for the field names and the
 * write itself; a change that would pass it is not made (see `docBytes`).
 */
export const DOC_MAX_BYTES = 900_000;
/** The most one finished turn can add: a 20 s turn's words in both languages and its envelope, generously. */
export const TURN_MAX_BYTES = 40_000;

/** Loudness for the mouth to follow: at most ENVELOPE_MAX_VALUES values, each the loudest of those it stands for, in hundredths. */
export function boundEnvelope(e: { fps: number; values: number[] }): { fps: number; values: number[] } {
  const step = Math.max(1, Math.ceil(e.values.length / ENVELOPE_MAX_VALUES));
  const values: number[] = [];
  for (let i = 0; i < e.values.length; i += step) {
    const loudest = Math.max(...e.values.slice(i, i + step).map((x) => (Number.isFinite(x) ? x : 0)));
    values.push(Math.round(Math.min(1, Math.max(0, loudest)) * 100) / 100);
  }
  return { fps: e.fps / step, values };
}

/**
 * The size Firestore counts for a document: each string its UTF-8 bytes plus one, each number eight, each true,
 * false or null one, each field name its bytes plus one, and 32 for the document. Never less than what it stores.
 */
export function docBytes(value: unknown): number {
  const of = (v: unknown): number => {
    if (v === null || v === undefined || typeof v === "boolean") return 1;
    if (typeof v === "number") return 8;
    if (typeof v === "string") return Buffer.byteLength(v, "utf8") + 1;
    if (Array.isArray(v)) return v.reduce((n: number, x) => n + of(x), 0);
    return Object.entries(v as object).reduce((n, [k, x]) => n + Buffer.byteLength(k, "utf8") + 1 + of(x), 0);
  };
  return of(value) + 32 + 64;
}

const ID = /^[A-Za-z0-9_-]{8,40}$/;

/** Ids reach file paths and object names, so only plain ids are accepted. */
export function isTalkId(id: string): boolean {
  return ID.test(id);
}

export function expired(r: TalkRecord, now = Date.now()): boolean {
  return r.closed || Date.parse(r.expiresAt) <= now;
}

export function timedOut(t: StoredTurn, now = Date.now()): boolean {
  return t.status === "working" && now - t.startedAt > TURN_TIMEOUT_MS;
}

/** A turn that was not carried across, keeping what the speaker may see and no audio. */
export function asAgain(t: StoredTurn, reason: NonNullable<TalkTurn["reason"]>, heard: TalkWords | null = null): StoredTurn {
  return { ...t, status: "again", reason, heard, said: null, own: false, backEn: null, question: null, voiceMs: null, envelope: null, files: null };
}

/** Whether this side may hear a voice note for its own and the other's turns. Only ready turns have any. */
export function hasAudio(t: StoredTurn): boolean {
  return t.status === "ready" && t.files !== null;
}

/**
 * Each phone's view, from the record alone. The speaker of a turn that was not carried across sees why and what was
 * heard; the listener sees only that it is coming again. `backEn` is for the young speaker, the question for the young one.
 */
export function stateFor(r: TalkRecord, you: TalkSide): TalkState {
  const alone = r.mode === "alone";
  return {
    id: r.id,
    rev: r.rev,
    mode: r.mode,
    you,
    young: { name: r.young, joined: r.joined.young, voiceReady: r.voices.young !== null },
    // The made-up Ammamma is always there and needs no sample.
    elder: { te: r.elder.te, roman: r.elder.roman, joined: alone || r.joined.elder, voiceReady: alone || r.voices.elder !== null },
    line: r.voices[you] ? null : (r.lines[you]?.words ?? null),
    turns: r.turns.map((t) => turnFor(t, you)),
    expiresAt: r.expiresAt,
  };
}

export function turnFor(t: StoredTurn, you: TalkSide): TalkTurn {
  const mine = t.from === you;
  const blank: TalkTurn = {
    id: t.id, from: t.from, status: t.status, reason: null, heard: null, said: null, own: false,
    backEn: null, question: null, voiceMs: null, envelope: null,
    // The speaker's phone knows its own recording by it; the listener never sees it.
    ...(mine ? { key: t.key } : {}),
  };
  if (t.status === "working") return blank;
  if (t.status === "again") return mine ? { ...blank, reason: t.reason, heard: t.heard } : blank;
  return {
    ...blank,
    heard: t.heard,
    said: t.said,
    own: t.own,
    backEn: mine ? t.backEn : null,
    question: you === "young" ? t.question : null,
    voiceMs: t.voiceMs,
    envelope: t.envelope,
  };
}

/** The finished turns in both languages, oldest first, for context. An `own` turn whose meaning was not certain is left out. */
export function exchanges(r: TalkRecord, limit = 6): Exchange[] {
  const out: Exchange[] = [];
  for (const t of r.turns) {
    if (t.status !== "ready" || !t.heard || !t.said) continue;
    const te = [t.heard, t.said].find((w) => w.lang === "te-IN");
    const en = [t.heard, t.said].find((w) => w.lang === "en-IN");
    if (te && en) out.push({ from: t.from, te: te.text, en: en.text });
  }
  return out.slice(-limit);
}

/** Questions already offered in this talk, in Telugu. */
export function askedSoFar(r: TalkRecord): string[] {
  return r.turns.flatMap((t) => (t.question ? [t.question.te] : []));
}
