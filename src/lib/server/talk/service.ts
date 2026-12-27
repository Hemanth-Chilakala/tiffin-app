import { randomBytes } from "node:crypto";
import type { Phrase, TalkCreateResponse, TalkInvite, TalkMode, TalkSide, TalkState, TalkTurn, TalkVoiceResponse } from "../../contracts";
import { inspectAudio } from "../audio-info";
import { AMMAMMA } from "../call";
import { DAYS } from "../call-days";
import type { Elder } from "../checks/question";
import { AppError } from "../errors";
import { log } from "../log";
import { withLiveSlot } from "../rate-limit";
import { SarvamError } from "../sarvam";
import type { Blob } from "../story/store";
import { hashToken, matchesHash, newToken } from "../story/tokens";
import { gone, guardTalk, removeTalk, scheduleRemoval, within, type TalkGuard } from "./expiry";
import { talkParts } from "./parts";
import type { Carried, Clip, SpokenClip } from "./ports";
import {
  askedSoFar, asAgain, boundEnvelope, DOC_MAX_BYTES, docBytes, exchanges, expired, hasAudio, isTalkId, stateFor,
  TALK_LIFETIME_MS, TALK_TURNS_MAX, timedOut, TURN_MAX_BYTES, turnFor, TURN_TIMEOUT_MS, type StoredTurn, type TalkRecord,
} from "./record";
import { getTalkStore } from "./store";
import { usableName, wavLength } from "./upload";

export const VOICE_MIN_MS = 5000;
export const VOICE_MAX_MS = 15_500;
export const TURN_MAX_MS = 20_000;
export const TALK_WAITS = {
  /** Her answer in "alone", from the moment the young turn is ready. */
  herMs: 25_000,
  /** How long a finished turn waits for its question before giving up on it. */
  questionMs: 15_000,
  /** A voice check or a line read aloud. */
  enrolMs: 30_000,
};
const KEY = /^[A-Za-z0-9_-]{8,64}$/;

const denied = gone;
const wav = (bytes: Uint8Array): Blob => ({ bytes, mime: "audio/wav" });
const randomName = () => randomBytes(8).toString("hex");

export async function createTalk(input: { mode: TalkMode; young: string; elder?: Elder }): Promise<TalkCreateResponse> {
  const alone = input.mode === "alone";
  const young = usableName(input.young, "any");
  const te = input.elder && usableName(input.elder.te, "telugu");
  const roman = input.elder && usableName(input.elder.roman, "latin");
  const elder = alone ? AMMAMMA : te && roman ? { te, roman } : null;
  if (!young || !elder) throw new AppError("bad_request", "Please give each name as a word or two, the elder's in Telugu and in English letters.");
  const { makeLine } = await talkParts();
  const names = { young, elder };
  const youngToken = newToken();
  const inviteToken = alone ? null : newToken();
  const now = Date.now();
  const record: TalkRecord = {
    id: randomBytes(12).toString("base64url"),
    mode: input.mode,
    young,
    elder,
    day: Math.floor(Math.random() * DAYS.length),
    youngHash: hashToken(youngToken),
    inviteHash: inviteToken ? hashToken(inviteToken) : null,
    elderHash: null,
    joined: { young: false, elder: false },
    lines: { young: makeLine("young", names, input.mode), elder: alone ? null : makeLine("elder", names, input.mode) },
    voices: { young: null, elder: null },
    turns: [],
    rev: 0,
    closed: false,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TALK_LIFETIME_MS).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
  const store = getTalkStore();
  await store.create(record);
  try {
    await scheduleRemoval(record.id, now + TALK_LIFETIME_MS);
  } catch (err) {
    await store.remove(record.id);
    throw err;
  }
  return { talkId: record.id, youngToken, inviteToken };
}

function sideFor(token: string, r: TalkRecord): TalkSide | null {
  // Both are always compared, so the time taken says nothing about which one matched.
  const young = matchesHash(token, r.youngHash);
  const elder = r.elderHash !== null && matchesHash(token, r.elderHash);
  return young ? "young" : elder ? "elder" : null;
}

function alive(r: TalkRecord | null): TalkRecord {
  if (!r || expired(r)) throw denied();
  return r;
}

/**
 * Finds the talk and whose token this is. A talk past its time, or closed by a removal cut short, is removed now.
 * Turns that timed out are written down as failed here, with a new rev, so no phone waits on them for ever.
 */
export async function openTalk(id: string, token: string | null): Promise<{ record: TalkRecord; side: TalkSide }> {
  if (!isTalkId(id) || !token) throw denied();
  const store = getTalkStore();
  let record = await store.get(id);
  if (!record) throw denied();
  const side = sideFor(token, record);
  if (!side) throw denied();
  if (expired(record)) {
    // Still closed if this fails, so the next look or the task tries again.
    await removeTalk(id).catch(() => log("talk_remove_failed", {}));
    throw denied();
  }
  if (record.turns.some((t) => timedOut(t))) {
    record = alive(
      await store.update(id, (r) => {
        const now = Date.now();
        if (!r.turns.some((t) => timedOut(t, now))) return r;
        return { ...r, turns: r.turns.map((t) => (timedOut(t, now) ? asAgain(t, "failed") : t)), rev: r.rev + 1 };
      }),
    );
  }
  return { record, side };
}

/** The state for this phone, or null when it already has this rev. The young one's first look marks them joined. */
export async function readState(id: string, token: string | null, rev: number | null): Promise<TalkState | null> {
  let { record, side } = await openTalk(id, token);
  if (side === "young" && !record.joined.young) {
    record = alive(await getTalkStore().update(id, (r) => (r.joined.young ? r : { ...r, joined: { ...r.joined, young: true }, rev: r.rev + 1 })));
  }
  if (rev !== null && rev === record.rev) return null;
  return stateFor(record, side);
}

async function findInvite(id: string, token: string | null): Promise<TalkRecord> {
  if (!isTalkId(id) || !token) throw denied();
  const record = await getTalkStore().get(id);
  if (!record?.inviteHash || !matchesHash(token, record.inviteHash)) throw denied();
  return alive(record);
}

const spent = () => new AppError("conflict", "This link has already been used.");

/** What the invite is for, before saying yes. Changes nothing. A spent invite says only that, without the names. */
export async function readInvite(id: string, token: string | null): Promise<TalkInvite> {
  const r = await findInvite(id, token);
  if (r.elderHash !== null) throw spent();
  return { young: r.young, elder: r.elder, open: true };
}

/**
 * Makes `elderToken`, which the elder's phone chose and kept before asking, the elder's own. The first one wins;
 * the same one again is fine, for an answer lost on the way; any other is refused. The invite then opens nothing else.
 */
export async function joinTalk(id: string, token: string | null, elderToken: string): Promise<void> {
  const r = await findInvite(id, token);
  if (matchesHash(elderToken, r.youngHash) || matchesHash(elderToken, r.inviteHash!)) throw new AppError("bad_request", "Something in the request was not as expected.");
  let mine = false;
  alive(
    await getTalkStore().update(id, (current) => {
      mine = current.elderHash === null ? !expired(current) : matchesHash(elderToken, current.elderHash);
      if (current.elderHash !== null || expired(current)) return current;
      return { ...current, elderHash: hashToken(elderToken), joined: { ...current.joined, elder: true }, rev: current.rev + 1 };
    }),
  );
  if (!mine) throw spent();
}

/** Runs paid work under a fresh guard for this talk, closed as soon as the work is done. */
async function guarded<T>(id: string, ms: number, work: () => Promise<T>, also?: AbortSignal): Promise<T> {
  const guard = await guardTalk(id, also);
  guard.deadline(ms);
  try {
    return await guard.run(work);
  } finally {
    guard.close();
  }
}

/**
 * Writes files for a talk, then makes sure it still exists. If a write fails, every one of them is removed again; if
 * the talk was removed meanwhile, it is removed again, files and all, so nothing outlives it.
 */
async function putLive(id: string, files: [string, Uint8Array][]): Promise<void> {
  const store = getTalkStore();
  const writes = await Promise.allSettled(files.map(([name, bytes]) => store.putFile(id, name, wav(bytes))));
  const failed = writes.find((w) => w.status === "rejected");
  if (failed) {
    await removeFiles(id, files.map(([name]) => name));
    throw failed.reason;
  }
  const r = await store.get(id);
  if (r && !expired(r)) return;
  await removeTalk(id).catch(() => log("talk_remove_failed", {}));
  throw denied();
}

async function removeFiles(id: string, names: string[]): Promise<void> {
  const store = getTalkStore();
  await Promise.allSettled(names.map((name) => store.removeFile(id, name)));
}

/**
 * The line read aloud: the consent and the voice sample in one. Only a clip that passes the check is kept, and only
 * one per person: once a voice is accepted, another is refused. Two sent at once are both checked; one is kept.
 */
export async function putVoice(
  id: string,
  token: string | null,
  bytes: Uint8Array,
  take: () => Promise<void>,
  signal?: AbortSignal,
): Promise<TalkVoiceResponse> {
  const { record, side } = await openTalk(id, token);
  if (record.voices[side]) throw new AppError("conflict", "Your voice is already here.");
  const line = record.lines[side];
  if (!line) throw denied();
  const durationMs = wavLength(bytes, VOICE_MAX_MS);
  if (durationMs < VOICE_MIN_MS) return { ok: false, reason: "too_short" };
  await take();
  const { checkVoice, voiceSample } = await talkParts();
  const started = performance.now();
  const checked = await guarded(id, TALK_WAITS.enrolMs, () => withLiveSlot(() => checkVoice({ bytes, durationMs }, line)), signal);
  log("talk_voice", { side, ok: checked.ok, reason: checked.ok ? null : checked.reason, ms: Math.round(performance.now() - started), audioMs: durationMs });
  if (!checked.ok) return { ok: false, reason: checked.reason };

  const store = getTalkStore();
  const file = `voice-${side}-${randomName()}`;
  // Its silent ends trimmed, unless that would leave less than voice cloning needs.
  const trimmed = (() => {
    try {
      return voiceSample(bytes);
    } catch {
      return bytes;
    }
  })();
  const sample = (inspectAudio(trimmed)?.durationMs ?? 0) >= VOICE_MIN_MS ? trimmed : bytes;
  await putLive(id, [[file, sample]]);
  let kept = false;
  let updated: TalkRecord | null;
  try {
    updated = await store.update(id, (r) => {
      kept = !r.voices[side] && !expired(r);
      if (!kept) return r;
      return { ...r, voices: { ...r.voices, [side]: { file, consentAt: new Date().toISOString(), line: line.words.text, durationMs } }, rev: r.rev + 1 };
    });
  } catch (err) {
    // The change may have been made even so: look before removing the file it would point to.
    const now = await store.get(id).catch(() => null);
    if (now?.voices[side]?.file !== file) await removeFiles(id, [file]);
    throw err;
  }
  if (!updated) {
    await store.remove(id);
    throw denied();
  }
  if (!kept) {
    await removeFiles(id, [file]);
    alive(updated);
    throw new AppError("conflict", "Your voice is already here.");
  }
  return { ok: true, reason: null };
}

/** The consent line read slowly by a made-up voice. Made once per person and kept with the talk. */
export async function lineAudio(id: string, token: string | null, take: () => Promise<void>): Promise<Uint8Array> {
  const { record, side } = await openTalk(id, token);
  const line = record.lines[side];
  if (!line) throw denied();
  const file = `line-${side}`;
  const kept = await getTalkStore().getFile(id, file);
  if (kept) return kept.bytes;
  await take();
  const { readLine } = await talkParts();
  const bytes = await guarded(id, TALK_WAITS.enrolMs, () => withLiveSlot(() => readLine(line)));
  await putLive(id, [[file, bytes]]);
  return bytes;
}

export async function turnAudio(id: string, token: string | null, turnId: string, kind: "voice" | "original"): Promise<Blob> {
  const { record } = await openTalk(id, token);
  const turn = record.turns.find((t) => t.id === turnId);
  const nothing = () => new AppError("not_found", "There is nothing to play for this turn.");
  if (!turn || !hasAudio(turn)) throw nothing();
  const file = await getTalkStore().getFile(id, turn.files![kind]);
  if (!file) throw nothing();
  return file;
}

export async function endTalk(id: string, token: string | null): Promise<void> {
  await openTalk(id, token);
  await removeTalk(id);
  log("talk_removed", { by: "phone" });
}

/** Why a new turn cannot start now. In "alone" she and the young one take turns, so nothing starts while she thinks. */
function refusal(r: TalkRecord, side: TalkSide): AppError | null {
  const alone = r.mode === "alone";
  if (!r.voices.young || (!alone && !r.voices.elder)) return new AppError("conflict", "Both voices must be ready before talking.");
  const room = alone ? 2 : 1;
  if (r.turns.length + room > TALK_TURNS_MAX || docBytes(r) + room * TURN_MAX_BYTES > DOC_MAX_BYTES) {
    return new AppError("conflict", "This talk has reached its length. Start a new one to go on.");
  }
  if (r.turns.some((t) => t.status === "working" && (alone || t.from === side))) {
    return new AppError("conflict", "The last turn is still on its way. Please wait a moment.");
  }
  return null;
}

export function checkTurn(bytes: Uint8Array, key: unknown): { clip: Clip; key: string } {
  if (typeof key !== "string" || !KEY.test(key)) throw new AppError("bad_request", "Something in the request was not as expected.");
  return { clip: { bytes, durationMs: wavLength(bytes, TURN_MAX_MS + 500) }, key };
}

/**
 * One turn: recorded, carried across, kept. A repeated key is the same turn, found before any limit or paid work.
 * The phone hanging up does not stop it; ending the talk, or its time running out, does, before the next paid call.
 */
export async function sendTurn(id: string, token: string | null, key: string, clip: Clip, take: () => Promise<void>): Promise<TalkTurn> {
  const { record, side } = await openTalk(id, token);
  const same = record.turns.find((t) => t.key === key && t.from === side);
  if (same) return turnFor(same, side);
  const refused = refusal(record, side);
  if (refused) throw refused;
  await take();
  return withLiveSlot(() => runTurn(id, side, key, clip));
}

function working(id: string, key: string, from: TalkSide): StoredTurn {
  return {
    id, key, from, status: "working", reason: null, heard: null, said: null, own: false, backEn: null, question: null,
    voiceMs: null, envelope: null, startedAt: Date.now(), files: null,
  };
}

/** Out of money, paused, or busy: the phone is told so, and the turn is taken back, so trying again later is a new turn. */
function notOurs(err: unknown): boolean {
  if (err instanceof SarvamError) return err.status === 402;
  return err instanceof AppError && (err.code === "budget" || err.code === "paused" || err.code === "rate_limited");
}

async function runTurn(id: string, side: TalkSide, key: string, clip: Clip): Promise<TalkTurn> {
  const store = getTalkStore();
  const turnId = randomName();
  let existing: StoredTurn | undefined;
  let refused: AppError | null = null;
  const created = alive(
    await store.update(id, (r) => {
      existing = r.turns.find((t) => t.key === key && t.from === side);
      refused = existing || expired(r) ? null : refusal(r, side);
      if (existing || refused || expired(r)) return r;
      return { ...r, turns: [...r.turns, working(turnId, key, side)], rev: r.rev + 1 };
    }),
  );
  if (existing) return turnFor(existing, side);
  if (refused) throw refused;

  const started = performance.now();
  const outcome = (turn: StoredTurn | undefined, extra: Record<string, string | number | boolean | null> = {}) => {
    log("talk_turn", { side, mode: created.mode, status: turn?.status ?? "gone", reason: turn?.reason ?? null, own: turn?.own ?? false, audioMs: clip.durationMs, ms: Math.round(performance.now() - started), ...extra });
    if (!turn) throw denied();
    return turnFor(turn, side);
  };

  let guard: TalkGuard;
  try {
    guard = await guardTalk(id);
  } catch (err) {
    await settle(id, turnId, (t) => asAgain(t, "failed")).catch(() => null);
    throw err;
  }
  const alone = created.mode === "alone" && side === "young";
  const herId = randomName();
  let view: TalkTurn;
  let next: TalkRecord | null = null;
  try {
    guard.deadline(TURN_TIMEOUT_MS);
    const { carry } = await talkParts();
    let carried: Carried;
    try {
      const sample = await store.getFile(id, created.voices[side]!.file);
      if (!sample) throw new Error("voice sample missing");
      carried = await guard.run(() =>
        carry({ from: side, audio: clip, voice: sample.bytes, elder: created.elder, recent: exchanges(created), asked: askedSoFar(created) }),
      );
    } catch (err) {
      if (notOurs(err)) {
        await dropTurn(id, turnId);
        log("talk_turn", { side, mode: created.mode, status: "taken_back", ms: Math.round(performance.now() - started) });
        throw err;
      }
      const settled = await settle(id, turnId, (t) => asAgain(t, "failed"));
      return outcome(settled.turn, { error: err instanceof Error ? err.name : "unknown" });
    }
    if (carried.kind === "again") {
      const { reason, heard } = carried;
      return outcome((await settle(id, turnId, (t) => asAgain(t, reason, heard))).turn);
    }

    const { said, heard, own, backEn, spoken } = carried;
    if (side === "young") void carried.question.catch(() => null);
    const done = await settleReady(id, turnId, clip.bytes, spoken, (t) => ({ ...t, heard, said, own, backEn }), (r) =>
      // Her turn is held in the same change, so the page can say she is thinking and nothing else can start.
      alone ? { ...r, turns: [...r.turns, working(herId, `her-${herId}`, "elder")] } : r,
    );
    view = outcome(done.turn, { readyMs: Math.round(performance.now() - started) });
    if (done.turn?.status !== "ready") return view;
    // The question is still being written under this guard, so ending the talk stops it too.
    if (side === "elder") await addQuestion(id, turnId, carried.question);
    next = done.record;
  } finally {
    // Whatever is still running under it, a question given up on included, starts nothing more.
    guard.close();
  }
  if (alone && next) await herTurn(id, herId, next);
  return view;
}

async function dropTurn(id: string, turnId: string): Promise<void> {
  await getTalkStore()
    .update(id, (r) => (r.turns.some((t) => t.id === turnId && t.status === "working") ? { ...r, turns: r.turns.filter((t) => t.id !== turnId), rev: r.rev + 1 } : r))
    .catch(() => log("talk_drop_failed", {}));
}

/**
 * Settles a working turn. A turn that was settled already (it timed out) is left alone, and one found timed out
 * now is written as failed instead: a late result never overwrites what the phones were shown. Nor is a change made
 * that would pass the size a talk may have.
 */
async function settle(
  id: string,
  turnId: string,
  change: (t: StoredTurn) => StoredTurn,
  also: (r: TalkRecord) => TalkRecord = (r) => r,
): Promise<{ record: TalkRecord | null; turn: StoredTurn | undefined; applied: boolean }> {
  let applied = false;
  const record = await getTalkStore().update(id, (r) => {
    applied = false;
    const now = Date.now();
    const turn = r.turns.find((t) => t.id === turnId);
    if (!turn || turn.status !== "working" || expired(r, now)) return r;
    const put = (t: StoredTurn) => ({ ...r, turns: r.turns.map((x) => (x.id === turnId ? t : x)), rev: r.rev + 1 });
    if (timedOut(turn, now)) return put(asAgain(turn, "failed"));
    const changed = also(put(change(turn)));
    if (docBytes(changed) > DOC_MAX_BYTES) return put(asAgain(turn, "failed"));
    applied = true;
    return changed;
  });
  if (!record || expired(record)) {
    await removeTalk(id).catch(() => log("talk_remove_failed", {}));
    return { record: null, turn: undefined, applied: false };
  }
  return { record, turn: record.turns.find((t) => t.id === turnId), applied };
}

/**
 * Keeps the audio, then marks the turn ready. If a write fails or the change is refused, the audio goes again: only
 * ready turns keep any. A change whose outcome is unclear is looked up before anything it points to is removed.
 */
async function settleReady(
  id: string,
  turnId: string,
  original: Uint8Array,
  spoken: SpokenClip,
  fill: (t: StoredTurn) => StoredTurn,
  also?: (r: TalkRecord) => TalkRecord,
): Promise<{ record: TalkRecord | null; turn: StoredTurn | undefined }> {
  const store = getTalkStore();
  const files = { voice: `turn-${turnId}-voice`, original: `turn-${turnId}-original` };
  const names = [files.voice, files.original];
  const started = performance.now();
  const writes = await Promise.allSettled([store.putFile(id, files.voice, wav(spoken.bytes)), store.putFile(id, files.original, wav(original))]);
  const failed = writes.find((w) => w.status === "rejected");
  if (failed) {
    await removeFiles(id, names);
    await settle(id, turnId, (t) => asAgain(t, "failed")).catch(() => null);
    throw failed.reason;
  }
  const filesMs = Math.round(performance.now() - started);
  const envelope = boundEnvelope(spoken.envelope);
  let settled: Awaited<ReturnType<typeof settle>>;
  try {
    settled = await settle(
      id,
      turnId,
      (t) => ({ ...fill(t), status: "ready", reason: null, voiceMs: Math.max(1, spoken.durationMs), envelope, files }),
      (r) => (also && r.turns.find((t) => t.id === turnId)?.status === "ready" ? also(r) : r),
    );
  } catch (err) {
    const now = await store.get(id).catch(() => null);
    const turn = now?.turns.find((t) => t.id === turnId);
    if (!(turn?.status === "ready" && turn.files?.voice === files.voice)) await removeFiles(id, names);
    throw err;
  }
  log("talk_kept", { filesMs, totalMs: Math.round(performance.now() - started) });
  if (!settled.applied && settled.record) await removeFiles(id, names);
  return settled;
}

async function addQuestion(id: string, turnId: string, question: Promise<Phrase | null>): Promise<void> {
  const q = await within(question, TALK_WAITS.questionMs, null);
  log("talk_question", { offered: q !== null });
  if (!q) return;
  await getTalkStore().update(id, (r) => {
    const turn = r.turns.find((t) => t.id === turnId);
    if (!turn || turn.status !== "ready" || turn.question || expired(r)) return r;
    const next = { ...r, turns: r.turns.map((t) => (t.id === turnId ? { ...t, question: q } : t)), rev: r.rev + 1 };
    return docBytes(next) > DOC_MAX_BYTES ? r : next;
  });
}

/** "alone": the made-up Ammamma answers what was just said, within her deadline, or her turn is failed. Never invented here. */
async function herTurn(id: string, herId: string, record: TalkRecord): Promise<void> {
  const { answerAlone } = await talkParts();
  const started = performance.now();
  let guard: TalkGuard;
  try {
    guard = await guardTalk(id);
  } catch {
    await settle(id, herId, (t) => asAgain(t, "failed")).catch(() => null);
    return;
  }
  try {
    guard.deadline(TALK_WAITS.herMs);
    const answer = await within(guard.run(() => answerAlone(exchanges(record), askedSoFar(record), record.day)), TALK_WAITS.herMs, null);
    const done = answer
      ? await settleReady(id, herId, answer.original, answer.spoken, (t) => ({ ...t, heard: answer.heard, said: answer.said, own: false, backEn: null }))
      : await settle(id, herId, (t) => asAgain(t, "failed"));
    log("talk_her_turn", { status: done.turn?.status ?? "gone", ms: Math.round(performance.now() - started) });
    if (answer && done.turn?.status === "ready") await addQuestion(id, herId, answer.question);
  } catch {
    await settle(id, herId, (t) => asAgain(t, "failed")).catch(() => null);
  } finally {
    guard.close();
  }
}
