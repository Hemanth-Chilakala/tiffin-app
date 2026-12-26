import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { FamilyLanguage, FamilyStory } from "../../contracts";
import { unmatchedNames } from "../checks/meaning";
import { AppError } from "../errors";
import { log } from "../log";
import { sleep } from "../lock";
import { withLiveSlot } from "../rate-limit";
import { chatJson, decide, probability, translate, type PrismAnswers, type PrismQuestion } from "../sarvam";
import { ChatFormatError } from "../sarvam/chat";
import { asBackground } from "../sarvam/chat-pace";
import { BusyError } from "../sarvam/client";
import { englishNumbers } from "../text/numbers";
import { asTeluguLetters, canSayInScript, roughReading, shareInScript, sound, writeTelugu } from "../text/scripts";
import { roughRoman } from "../text/telugu";
import { audioFile, authorise } from "./service";
import { isStoryId, type FamilyText, type FamilyWork, type ReadLanguage, type StoryRecord } from "./record";
import { getStore, type Blob } from "./store";
import { hashToken, matchesHash, newToken } from "./tokens";

type Elder = StoryRecord["elder"];

const denied = () => new AppError("unauthorised", "This link is not valid, or it has expired.");

/** A link that is on, with this hash, for a story that is ready. Anything else looks the same from outside. */
function shared(r: StoryRecord | null, hash: string): r is StoryRecord {
  return !!r && r.family === "on" && r.familyHash === hash && r.status === "ready" && !!r.audio;
}

async function authoriseFamily(id: string, token: string | null): Promise<StoryRecord> {
  if (!token || !isStoryId(id)) throw denied();
  const record = await getStore().get(id);
  if (!record?.familyHash || !matchesHash(token, record.familyHash) || !shared(record, record.familyHash)) throw denied();
  return record;
}

/** A new link for relatives; only its hash is kept, so any earlier link stops working. */
export async function openFamilyLink(id: string, ownerToken: string | null): Promise<{ familyToken: string }> {
  const { record } = await authorise(id, ownerToken, ["owner"]);
  if ((record.family ?? "not_allowed") === "not_allowed") {
    throw new AppError("conflict", `Only ${record.elder.roman} can let the family hear this story, when sending it. This one was kept just for you.`);
  }
  if (record.status !== "ready") throw new AppError("conflict", "This story is still being prepared. You can share it once it is ready.");
  const familyToken = newToken();
  const familyHash = hashToken(familyToken);
  const updated = await getStore().update(id, (r) =>
    r.family === "off" || r.family === "on" ? { ...r, family: "on", familyHash } : r);
  if (!updated) throw new AppError("not_found", "This story no longer exists.");
  if (updated.familyHash !== familyHash) throw new AppError("conflict", "This story cannot be shared.");
  return { familyToken };
}

/** The link stops working at once. Translations already made are kept for the next link; deleting the story removes them. */
export async function closeFamilyLink(id: string, ownerToken: string | null): Promise<void> {
  await authorise(id, ownerToken, ["owner"]);
  const updated = await getStore().update(id, (r) => (r.family === "on" ? { ...r, family: "off", familyHash: null } : r));
  if (!updated) throw new AppError("not_found", "This story no longer exists.");
}

export async function familyAudio(id: string, token: string | null): Promise<Blob> {
  const record = await authoriseFamily(id, token);
  const file = await getStore().getFile(id, audioFile(record));
  if (!file) throw denied();
  return file;
}

/**
 * The story for one relative in their language. English costs nothing. Another language is translated once, checked
 * line by line, and stored; `beforeSpending` (the rate limit) runs only when this request is the one that will pay.
 */
export async function readFamilyStory(
  id: string, token: string | null, lang: FamilyLanguage, beforeSpending: () => Promise<void>,
): Promise<FamilyStory> {
  const record = await authoriseFamily(id, token);
  if (lang === "en-IN") return familyStory(record, lang, null);
  const text = await textFor(record, lang, record.familyHash!, beforeSpending);
  return familyStory(text.record, lang, text.text);
}

const LEASE_MS = 60_000;
const WAIT_MS = 20_000;
const POLL_MS = 400;
/** One request's whole time for one language: no paid stage starts after it, and no call runs past it. */
const REQUEST_MS = 60_000;

const notReady = () => new AppError("upstream", "The story is not ready in this language yet. Please try again in a moment.");

/** Like the story worker: whoever takes the lease translates; anyone else waits for the stored result. */
async function textFor(
  start: StoryRecord, lang: ReadLanguage, hash: string, beforeSpending: () => Promise<void>,
): Promise<{ record: StoryRecord; text: FamilyText }> {
  const s = getStore();
  const stored = start.familyTexts?.[lang];
  if (stored) return { record: start, text: stored };

  const holder = randomUUID();
  const ours = (r: StoryRecord | null): r is StoryRecord => shared(r, hash) && r.familyLeases?.[lang]?.holder === holder;
  const leased = await s.update(start.id, (r) => {
    const lease = r.familyLeases?.[lang];
    if (!shared(r, hash) || r.familyTexts?.[lang] || (lease && lease.until > Date.now())) return r;
    return { ...r, familyLeases: { ...r.familyLeases, [lang]: { holder, until: Date.now() + LEASE_MS } } };
  });
  if (!shared(leased, hash)) throw denied();
  const ready = leased.familyTexts?.[lang];
  if (ready) return { record: leased, text: ready };
  if (!ours(leased)) return waitFor(start.id, lang, hash);

  const deadline = Date.now() + REQUEST_MS;
  const run: Run = {
    left: () => deadline - Date.now(),
    // Before every paid stage: the link still works, the lease is still ours (and lasts a while longer), time is left.
    check: async () => {
      if (Date.now() >= deadline) throw notReady();
      const r = await s.update(start.id, (x) =>
        ours(x) ? { ...x, familyLeases: { ...x.familyLeases, [lang]: { holder, until: Date.now() + LEASE_MS } } } : x);
      if (!shared(r, hash)) throw denied();
      if (!ours(r)) throw notReady();
    },
  };
  // What an earlier request paid for is carried on from, and what this one gets back is kept if it has to stop.
  const keep: Keep = {
    saved: leased.familyWork?.[lang],
    save: async (work) => {
      await s.update(start.id, (x) => (ours(x) ? { ...x, familyWork: { ...x.familyWork, [lang]: work } } : x));
    },
  };
  try {
    const text = await withLiveSlot(async () => {
      await beforeSpending();
      // A relative waits on this, but less closely than someone in the middle of a call: live turns go first.
      return asBackground(() => translateStory(leased, lang, undefined, run, keep)).catch((err: unknown) => {
        // The account's per-minute limit, shared with the live site: nothing failed, it is only too soon.
        if (err instanceof BusyError) throw new AppError("rate_limited", "Many families are reading right now. Please try again in a minute.");
        throw err;
      });
    });
    let wrote = false;
    const saved = await s.update(start.id, (r) => {
      wrote = ours(r);
      if (!wrote) return r;
      const work = { ...r.familyWork };
      delete work[lang];
      return { ...r, familyTexts: { ...r.familyTexts, [lang]: text }, familyWork: work };
    });
    // Turned off, replaced or deleted while it ran: nothing is shown, and nothing was stored.
    if (!shared(saved, hash)) throw denied();
    // The lease ran out and someone else took it: theirs is the one kept.
    if (!wrote) {
      const theirs = saved.familyTexts?.[lang];
      if (theirs) return { record: saved, text: theirs };
      throw notReady();
    }
    return { record: saved, text };
  } finally {
    await s.update(start.id, (r) => {
      if (r.familyLeases?.[lang]?.holder !== holder) return r;
      const rest = { ...r.familyLeases };
      delete rest[lang];
      return { ...r, familyLeases: rest };
    });
  }
}

async function waitFor(id: string, lang: ReadLanguage, hash: string): Promise<{ record: StoryRecord; text: FamilyText }> {
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await sleep(POLL_MS);
    const r = await getStore().get(id);
    if (!shared(r, hash)) throw denied();
    const text = r.familyTexts?.[lang];
    if (text) return { record: r, text };
    // The one translating gave up; a later request may try again.
    if (!r.familyLeases?.[lang]) break;
  }
  throw notReady();
}

function familyStory(r: StoryRecord, lang: FamilyLanguage, text: FamilyText | null): FamilyStory {
  return {
    id: r.id,
    elder: r.elder,
    lang,
    title: text ? (text.title ?? r.titleEn) : r.titleEn,
    audioUrl: `/api/family/${r.id}/audio`,
    durationMs: Math.max(1, Math.round(r.audio!.durationMs)),
    lines: r.segments.map((s) => {
      const line = text?.lines[s.id];
      const ok = text ? !!line?.ok : s.support.status === "ok";
      return { id: s.id, startMs: s.startMs, endMs: s.endMs, text: text ? (line?.text ?? "") : s.en, support: ok ? "ok" : "listen" };
    }),
    questions: r.questions.map((q) => ({
      id: q.id,
      say: lang !== "en-IN" && canSayInScript(lang) ? writeTelugu(q.te, lang) : q.roman,
      text: text?.questions[q.id] ?? q.en,
    })),
    ...(r.audio?.sample ? { sample: true } : {}),
  };
}

// ---- Translation and its checks ----

type Model = "mayura:v1" | "sarvam-translate:v1";
/** The second try for a line that failed. Sarvam Translate turned "my brother Ravi" into "my sister" in all 9 languages. */
const SECOND: Model = "mayura:v1";
/** Mayura takes at most 1000 characters; a chunk stays below that with its numbers. */
const CHUNK_CHARS = 900;
/** The writer sees the whole story every time, but writes this many lines per call, so long stories run in parallel. */
const LINES_PER_WRITE = 8;
type ChatModel = "sarvam-105b" | "sarvam-105b-conversations";
/**
 * On the dev story in 9 languages, sarvam-105b answered with "...", empty strings or the English itself in 5 languages;
 * the conversations model wrote every item, and more naturally than Mayura.
 */
export const WRITER_MODEL: ChatModel = "sarvam-105b-conversations";

const LANGUAGE_NAME: Record<ReadLanguage, string> = {
  "hi-IN": "HINDI", "mr-IN": "MARATHI", "kn-IN": "KANNADA", "ta-IN": "TAMIL", "ml-IN": "MALAYALAM",
  "bn-IN": "BENGALI", "gu-IN": "GUJARATI", "pa-IN": "PUNJABI", "od-IN": "ODIA",
};

const LANGUAGE_WORD: Record<ReadLanguage, string> = {
  "hi-IN": "Hindi", "mr-IN": "Marathi", "kn-IN": "Kannada", "ta-IN": "Tamil", "ml-IN": "Malayalam",
  "bn-IN": "Bengali", "gu-IN": "Gujarati", "pa-IN": "Punjabi", "od-IN": "Odia",
};

/** The "you" a grandchild says to a grandparent. */
const RESPECTFUL_YOU: Record<ReadLanguage, string> = {
  "hi-IN": "आप", "mr-IN": "तुम्ही", "kn-IN": "ನೀವು", "ta-IN": "நீங்கள்", "ml-IN": "നിങ്ങൾ", "bn-IN": "আপনি", "gu-IN": "તમે", "pa-IN": "ਤੁਸੀਂ", "od-IN": "ଆପଣ",
};

/** The "you" for a child or a friend, which a grandparent should not hear. Kannada ನಿನ್ನೆ is "yesterday". */
const INFORMAL_YOU: Record<ReadLanguage, RegExp> = {
  "hi-IN": /^(तुम|तुम्हारा|तुम्हारी|तुम्हारे|तुम्हें|तुमको|तुमने|तुमसे|तू|तेरा|तेरी|तेरे|तुझे|तुझको)$/u,
  "mr-IN": /^(तू|तुझा|तुझी|तुझे|तुला|तुझ्या|तुझ्याकडे|तुझ्याकडून|तुझं)$/u,
  "kn-IN": /^(ನೀನು|ನೀ$|ನಿನಗೆ|ನಿನ್ನ(?!ೆ))/u,
  "ta-IN": /^(நீ|உனக்கு|உன்|உன்னை|உன்னுடைய|உன்னோட|உன்கிட்ட)$/u,
  "ml-IN": /^(നീ|നിന്റെ|നിനക്ക്|നിന്നെ|നിന്നോട്)$/u,
  "bn-IN": /^(তুমি|তোমার|তোমাকে|তোমায়|তুই|তোর|তোকে)$/u,
  "gu-IN": /^(તું|તારો|તારી|તારું|તારા|તને|તારે|તારાથી)$/u,
  "pa-IN": /^(ਤੂੰ|ਤੂ|ਤੇਰਾ|ਤੇਰੀ|ਤੇਰੇ|ਤੈਨੂੰ|ਤੈਥੋਂ)$/u,
  "od-IN": /^(ତୁ|ତୁମେ|ତୁମର|ତୁମକୁ|ତୁମ|ତୋର|ତୋତେ)$/u,
};

export interface Item {
  key: string;
  kind: "line" | "title" | "question";
  en: string;
  /** A line the story itself marks "listen": translated so there is something to read, never shown as fine. */
  doubtful: boolean;
}

export interface Attempt {
  text: string;
  reasons: string[];
}

const FEMALE = new Set(["అమ్మమ్మ", "నానమ్మ", "నాయనమ్మ", "నాన్నమ్మ", "బామ్మ", "అమ్మ", "అవ్వ", "అత్తయ్య", "అత్త", "పిన్ని", "పెద్దమ్మ", "అక్క", "వదిన"]);
const MALE = new Set(["తాతయ్య", "తాత", "నాన్న", "మావయ్య", "మామయ్య", "బాబాయ్", "బాబాయి", "పెదనాన్న", "చిన్నాన్న", "అన్నయ్య", "అన్న"]);

/** Known only from the family's own word for them; nothing is guessed. */
export function elderGender(elder: Elder): "woman" | "man" | null {
  const word = elder.te.trim().replace(/\s*గారు$/u, "").replace(/ా$/u, "");
  return FEMALE.has(word) ? "woman" : MALE.has(word) ? "man" : null;
}

/** For the evaluation scripts: each attempt and why it failed. Never stored, sent or logged. */
export type FamilyTrace = { key: string; en: string; first: Attempt; second?: Attempt }[];

/** What one request may still do: `check` runs before every paid stage and throws when the work must stop. */
export interface Run {
  check: () => Promise<void>;
  /** Milliseconds left, so no call is given longer than the request has. */
  left: () => number;
}

const UNBOUNDED: Run = { check: async () => {}, left: () => Infinity };

/** Where a translation keeps its paid work between requests: `saved` is carried on from, `save` is called after each stage and when it stops. */
export interface Keep {
  saved?: FamilyWork;
  save: (work: FamilyWork) => Promise<void>;
}

/** A check that could not be asked twice: the item cannot be shown as fine, and another translation would not help. */
const UNCHECKED = "unchecked";

/** Every line, the title and the questions, from the English that already passed the story's checks, never the Telugu. */
export async function translateStory(
  r: StoryRecord, lang: ReadLanguage, trace?: FamilyTrace, run: Run = UNBOUNDED, keep?: Keep,
): Promise<FamilyText> {
  const started = performance.now();
  const items: Item[] = [
    ...r.segments.filter((s) => s.en.trim()).map((s) => ({ key: `line:${s.id}`, kind: "line" as const, en: s.en.trim(), doubtful: s.support.status !== "ok" })),
    ...(r.titleEn?.trim() ? [{ key: "title", kind: "title" as const, en: r.titleEn.trim(), doubtful: false }] : []),
    ...r.questions.map((q) => ({ key: `question:${q.id}`, kind: "question" as const, en: q.en.trim(), doubtful: false })),
  ];
  const basis = createHash("sha256").update(JSON.stringify(items)).digest("base64url");
  const work: FamilyWork = keep?.saved?.basis === basis
    ? structuredClone(keep.saved)
    : { basis, first: {}, checked: {}, second: {}, secondChars: 0, rechecked: {} };
  const save = async () => keep?.save(work);
  let checked: Map<string, Attempt>, failed: Item[], rechecked: Map<string, Attempt>;
  try {
    await run.check();
    const first = await writeAll(items, lang, r.elder, WRITER_MODEL, run, work.first);
    await save();
    checked = await checkAll(items, first, lang, r.elder, run, work.checked);
    await save();
    failed = items.filter((item) => !item.doubtful && checked.get(item.key)!.reasons.some((x) => x !== UNCHECKED));
    if (failed.length) await run.check();
    const second = failed.length ? await translateAll(failed, lang, SECOND, r.elder, run, work) : new Map<string, string>();
    await save();
    // Only what the second translator wrote is checked again; anything past its budget keeps the first attempt.
    rechecked = await checkAll(failed.filter((item) => second.has(item.key)), second, lang, r.elder, run, work.rechecked);
  } catch (err) {
    // Out of time, busy or failed: whatever already came back is kept for the next request.
    await save().catch(() => {});
    throw err;
  }

  const best = new Map<string, Attempt & { ok: boolean }>();
  for (const item of items) {
    const a = checked.get(item.key)!;
    const b = rechecked.get(item.key);
    trace?.push({ key: item.key, en: item.en, first: a, ...(b ? { second: b } : {}) });
    if (item.doubtful) best.set(item.key, { ...a, ok: false });
    else if (a.reasons.length === 0) best.set(item.key, { ...a, ok: true });
    else if (b && b.reasons.length === 0) best.set(item.key, { ...b, ok: true });
    else best.set(item.key, { ...(b && b.reasons.length < a.reasons.length ? b : a), ok: false });
  }

  const out: FamilyText = { title: null, lines: {}, questions: {} };
  for (const s of r.segments) {
    const a = best.get(`line:${s.id}`);
    // A reply that is empty or not in the reader's script is no reading at all.
    const usable = a && !a.reasons.includes("script") && !a.reasons.includes("empty");
    out.lines[s.id] = { text: usable ? a.text : "", ok: !!a?.ok };
  }
  const title = best.get("title");
  out.title = title?.ok ? title.text : null;
  for (const q of r.questions) {
    const a = best.get(`question:${q.id}`);
    out.questions[q.id] = a?.ok ? a.text : null;
  }
  log("family_translated", {
    lang,
    ms: Math.round(performance.now() - started),
    items: items.length,
    retried: failed.length,
    passed: [...best.values()].filter((a) => a.ok).length,
  });
  return out;
}

export function writerPrompt(lang: ReadLanguage, elder: Elder): string {
  const L = LANGUAGE_WORD[lang];
  const name = elder.roman;
  const gender = elderGender(elder);
  const who = gender
    ? `In the story, "I" is ${name}, a ${gender}: use the ${L} forms for a ${gender} wherever the language shows it.`
    : `In the story, "I" is ${name}. Whether ${name} is a man or a woman is not known: where ${L} must show it, either is fine.`;
  return `${name}, an elder of a family, told a story in Telugu. It is in English below, numbered, with its title and the questions a grandchild will ask ${name}. A relative who reads ${L} will read your ${L} while listening to ${name}'s own voice.
${who} Questions are said by a grandchild to ${name}.
Write each numbered item you are asked for in ${L}:
- Spoken, warm, plain ${L}, the words a ${L}-speaking family uses at home. Not bookish, not word for word.
- The everyday word for each thing as it is used here: the chain of a bicycle is the word for a bicycle chain, not a series or a necklace.
- Keep every fact, person, relation, number, name, place, time and every "not". Keep whose each thing is: "my" is always the teller's, so where someone else is doing something, "my wedding" is the teller's wedding, never the ${L} word for "their own". Add nothing, leave nothing out. Say an English idiom or expression the way ${L} says the same meaning, not word for word ("second-hand" is how ${L} says "used before by someone else").
- One text per item, for that item only: never move words between items.
- In questions, "you" is ${name}: always the respectful ${RESPECTFUL_YOU[lang]} and its verb forms, never a familiar "you".
- Wherever the English says ${name}, write exactly ${familyWord(elder, lang)}, the family's own word, never another word for a grandparent or relative. Only there: "my mother", "my grandmother" and every other relative keep their own ${L} words.
- ${L} script only; names in ${L} letters.
Reply in JSON with one key per item you are asked for: t followed by its number.`;
}

/** The writer likes to begin a question with "Ammamma," where the English does not. One extra word failed 4 good questions in 27. */
export function withoutExtraName(item: Pick<Item, "kind" | "en">, text: string, lang: ReadLanguage, elder: Elder): string {
  const name = familyWord(elder, lang);
  if (item.kind !== "question" || item.en.includes(elder.roman) || !text.startsWith(name)) return text;
  return /^\s*,/.test(text.slice(name.length)) ? text.slice(name.length).replace(/^\s*,\s*/, "") : text;
}

/**
 * The story in the reader's language from the language model, with the whole story as context for every call.
 * `kept` holds items already written, which are not asked for again; each new group is added to it as it comes back.
 */
export async function writeAll(
  items: Item[], lang: ReadLanguage, elder: Elder, model: ChatModel = WRITER_MODEL, run: Run = UNBOUNDED, kept: Record<string, string> = {},
): Promise<Map<string, string>> {
  const numbered = items.map((item, i) => {
    const label = item.kind === "title" ? " (title)" : item.kind === "question" ? ` (question to ${elder.roman})` : "";
    return `${i + 1}.${label} ${item.en}`;
  }).join("\n");
  const indexes = items.map((_, i) => i);
  const groups: number[][] = [];
  for (let i = 0; i < indexes.length; i += LINES_PER_WRITE) groups.push(indexes.slice(i, i + LINES_PER_WRITE));
  const out = new Map<string, string>(items.filter((item) => item.key in kept).map((item) => [item.key, kept[item.key]!]));
  await settled(groups.map(async (group) => {
    if (group.every((i) => items[i]!.key in kept)) return;
    const keys = group.map((i) => `t${i + 1}`);
    const ask = `${numbered}\n\nWrite items ${group[0]! + 1} to ${group.at(-1)! + 1} in ${LANGUAGE_WORD[lang]}.`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { value } = await chatJson({
          model,
          messages: [{ role: "system", content: writerPrompt(lang, elder) }, { role: "user", content: ask }],
          jsonSchema: { type: "object", additionalProperties: false, required: keys, properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])) },
          schemaName: "family_story",
          schema: z.record(z.string(), z.string()).refine((r) => keys.every((k) => typeof r[k] === "string")),
          maxTokens: 200 + 220 * group.length,
          temperature: 0.2,
          timeoutMs: callTimeout(run),
        });
        group.forEach((i) => {
          const text = withoutExtraName(items[i]!, finish(value[`t${i + 1}`]!, lang, elder), lang, elder);
          out.set(items[i]!.key, text);
          kept[items[i]!.key] = text;
        });
        return;
      } catch (err) {
        if (!(err instanceof ChatFormatError)) throw err;
      }
    }
    // Unreadable twice: these items stay empty (and are not asked for again); they fail their checks and go to the second translator.
    for (const i of group) kept[items[i]!.key] = "";
  }));
  return out;
}

/**
 * Mayura is billed by the character, far above what the chat model costs for the same story, so the second try sends at
 * most this many per request and language. A 650-character story whose numbered reply did not split once took 11 calls.
 */
const SECOND_CHARS = 1000;

/**
 * Numbered lines in as few requests as the length allows. A reply that does not come back line for line is asked again
 * one line at a time, while the budget lasts; lines past it keep their first attempt.
 */
async function translateAll(
  items: Item[], lang: ReadLanguage, model: Model, elder: Elder, run: Run = UNBOUNDED,
  kept: Pick<FamilyWork, "second" | "secondChars"> = { second: {}, secondChars: 0 },
): Promise<Map<string, string>> {
  const gender = elderGender(elder);
  const speakerGender = gender === "woman" ? "Female" : gender === "man" ? "Male" : undefined;
  // The budget counts what earlier requests sent too, and lines they got back are not sent again.
  const affordable = (text: string) => {
    if ([...text].length > SECOND_CHARS - kept.secondChars) return false;
    kept.secondChars += [...text].length;
    return true;
  };
  const out = new Map<string, string>(items.filter((item) => item.key in kept.second).map((item) => [item.key, kept.second[item.key]!]));
  const set = (key: string, text: string) => {
    out.set(key, text);
    kept.second[key] = text;
  };
  const one = (text: string) =>
    translate({ text, from: "en-IN", to: lang, model, timeoutMs: callTimeout(run, 10_000), ...(speakerGender ? { speakerGender } : {}) });
  const chunks: Item[][] = [];
  for (const item of items.filter((x) => !out.has(x.key))) {
    const last = chunks.at(-1);
    const size = last ? last.reduce((n, i) => n + i.en.length + 6, 0) : Infinity;
    if (!last || size + item.en.length + 6 > CHUNK_CHARS) chunks.push([item]);
    else last.push(item);
  }
  await settled(chunks.map(async (chunk) => {
    // Mayura joins the lines but keeps their numbers.
    const joined = chunk.length === 1 ? chunk[0]!.en : chunk.map((l, i) => `${i + 1}. ${l.en}`).join("\n");
    if (!affordable(joined)) return;
    const reply = await one(joined);
    const parts = chunk.length === 1 ? [reply] : splitNumbered(reply, chunk.length);
    if (parts) {
      chunk.forEach((item, n) => set(item.key, finish(parts[n]!, lang, elder)));
      return;
    }
    await settled(chunk.filter((item) => affordable(item.en)).map(async (item) => set(item.key, finish(await one(item.en), lang, elder))));
  }));
  return out;
}

/** Waits for every one, then throws the first failure, so nothing is still running when the lease is given back. */
async function settled<T extends readonly unknown[]>(work: readonly [...{ [K in keyof T]: Promise<T[K]> }]): Promise<T> {
  const results = await Promise.allSettled(work);
  const failure = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failure) throw failure.reason;
  return results.map((r) => (r as PromiseFulfilledResult<unknown>).value) as unknown as T;
}

function callTimeout(run: Run, longest = 30_000): number {
  return Math.max(1000, Math.min(longest, run.left()));
}

/**
 * A check asked once more when it fails, for any reason but one that a second ask cannot change (busy, budget, paused).
 * Null after two failures: the check did not run.
 */
async function twice<T>(ask: () => Promise<T | null>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const answer = await ask();
      if (answer !== null) return answer;
    } catch (err) {
      if (err instanceof AppError && ["rate_limited", "budget", "paused"].includes(err.code)) throw err;
    }
  }
  return null;
}

/** "1. ... 2. ... 3. ..." back into its lines, or null if any number is missing or out of order. */
export function splitNumbered(reply: string, count: number): string[] | null {
  const marker = (n: number) => new RegExp(`(?:^|\\s)${n}\\s*[.)\u0964]\\s*`, "u");
  const first = marker(1).exec(reply.trim());
  if (!first || first.index !== 0) return null;
  let rest = reply.trim().slice(first[0].length);
  const parts: string[] = [];
  for (let n = 2; n <= count; n++) {
    const m = marker(n).exec(rest);
    if (!m) return null;
    parts.push(rest.slice(0, m.index).trim());
    rest = rest.slice(m.index + m[0].length);
  }
  parts.push(rest.trim());
  return parts.every(Boolean) ? parts : null;
}

/** The family's word for the elder, in the reader's script. */
export function familyWord(elder: Elder, lang: ReadLanguage): string {
  return writeTelugu(elder.te, lang);
}

function finish(text: string, lang: ReadLanguage, elder: Elder): string {
  return withFamilyWord(singleStops(text.trim()), lang, elder);
}

/** The models now and then leave the family's word in English letters; it is written in the reader's script instead. */
function withFamilyWord(text: string, lang: ReadLanguage, elder: Elder): string {
  const latin = new RegExp(`\\b${elder.roman.replace(/[^A-Za-z]/g, "")}a?\\b`, "gi");
  return elder.roman.trim() ? text.replace(latin, familyWord(elder, lang)) : text;
}

/** "।।" or "।." where one full stop belongs (seen in Punjabi and Odia). An ellipsis "..." is left as written. */
export function singleStops(text: string): string {
  return text.replace(/\u0964(?:\s*[\u0964.])+/gu, "\u0964").replace(/(?<!\.)\.\s*\u0964/gu, "\u0964").replace(/(?<!\.)\.\.(?!\.)/g, ".");
}

/**
 * Three questions for each numbered pair in one request, up to PAIRS_PER_CHECK pairs. On the planted errors and the
 * real ones (see the report), this flagged as many as one pair per request did, with fewer requests against the rate limit.
 */
function pairQuestions(count: number, lang: ReadLanguage): Record<string, PrismQuestion> {
  const L = LANGUAGE_NAME[lang];
  const questions: Record<string, PrismQuestion> = {};
  for (let n = 1; n <= count; n++) {
    questions[`p${n}_added`] = { type: "noul", instructions: `In pair ${n}, does the ${L} state any fact, person, event or detail that its ENGLISH does not say?` };
    questions[`p${n}_changed`] = {
      type: "noul",
      instructions: `In pair ${n}, does the ${L} change any fact from its ENGLISH, such as who did something, a person's relationship, whether someone is a man or a woman, a place, a time, a number, an object, or yes into no?`,
    };
    questions[`p${n}_missing`] = { type: "noul", instructions: `In pair ${n}, does the ${L} leave out any fact, person, event or detail that its ENGLISH states?` };
  }
  return questions;
}

const PAIRS_PER_CHECK = 5;
const CHECKS_AT_ONCE = 4;

/** Above this, Prism's "yes" sends the line to the voice. Set on planted errors (see the report). */
const FLAG_AT = 0.5;

/** Reasons that need no paid call. `question`: said by the grandchild to the elder, so only the respectful "you". */
export function codeReasons(en: string, text: string, lang: ReadLanguage, elder: Elder, question = false): string[] {
  if (!text.trim()) return ["empty"];
  const reasons: string[] = [];
  if (shareInScript(text, lang) < 0.8) reasons.push("script");
  // Numbers by code only where both sides use digits; number words are left to Prism.
  const theirs = digitNumbers(text);
  const ours = englishNumbers(en);
  const ourDigits = digitNumbers(en);
  if (theirs.some((n) => !ours.includes(n)) || (theirs.length > 0 && ourDigits.some((n) => !theirs.includes(n)))) reasons.push("number");
  // A capital right after an opening quote starts speech, not a name: "Let it go," was read as a name in all 9 languages.
  const plain = en.replace(/(["\u201C\u2018']\s*)([A-Z])/g, (_, quote: string, ch: string) => quote + ch.toLowerCase());
  const read = asTeluguLetters(text);
  const unmatched = [read, withV(read), voiced(read)].map((t) => unmatchedNames(t, plain, [elder.roman]));
  if (unmatched[0]!.some((n) => unmatched.every((u) => u.includes(n)))) reasons.push("name");
  if (mentionsElder(en, elder) && !hasFamilyWord(text, elder)) reasons.push("family_word");
  // "My mother" written as the family's word for the elder (seen in Malayalam). A question may call the elder by it.
  // Only for words long enough not to start ordinary words: అమ్మ alone would match हमारा.
  if (!question && sound(roughRoman(elder.te)).length >= 5 && !mentionsElder(en, elder) && hasFamilyWord(text, elder)) reasons.push("family_word");
  if (question && wordsOf(text).some((w) => INFORMAL_YOU[lang].test(w))) reasons.push("informal");
  return reasons;
}

function wordsOf(text: string): string[] {
  return text.normalize("NFC").replace(/[\u200B-\u200D]/gu, "").split(/[\s,.!?;:"'()\u0964\u0965-]+/u).filter(Boolean);
}

/** Bengali and Odia write v as b (রবি for Ravi), so a name may be read either way. */
function withV(te: string): string {
  return te.replace(/బ/gu, "వ").replace(/భ/gu, "వ");
}

/** Tamil writes b, d, g with the letters for p, t, k (சுப்பாராவ் for Subbarao). */
function voiced(te: string): string {
  return te.replace(/ప/gu, "బ").replace(/క/gu, "గ").replace(/ట/gu, "డ").replace(/త/gu, "ద");
}

function digitNumbers(text: string): number[] {
  const western = text.replace(/[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/gu,
    (d) => String((d.codePointAt(0)! - 0x0966) % 0x80));
  return (western.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((d) => Number(d.replace(/,/g, ""))).filter((n) => Number.isFinite(n) && n !== 1);
}

function mentionsElder(en: string, elder: Elder): boolean {
  const word = elder.roman.replace(/[^A-Za-z]/g, "");
  return !!word && new RegExp(`\\b${word}`, "i").test(en);
}

/**
 * Some word sounds like the family's word, endings allowed ("நானம்மாவுக்கு", or "അമ്മമ്മേ" when she is called):
 * never "दादी" or "नानी" in its place, and never a shorter word that only starts the same ("നാനം").
 */
export function hasFamilyWord(text: string, elder: Elder): boolean {
  const own = sound(roughRoman(elder.te));
  const stem = own.replace(/[aeiou]$/, "");
  return text.split(/[\s,.!?;:"'()\u0964\u0965-]+/u).some((w) => {
    const heard = w ? sound(roughReading(w)) : "";
    return heard.startsWith(own) || (stem !== own && heard.length >= own.length && heard.startsWith(stem) && /^[aeiou]/.test(heard.slice(stem.length)));
  });
}

/** Prism's answers on numbered pairs, before any threshold: `p1_added`, `p1_changed`, `p1_missing`, `p2_added`... */
interface Pair {
  en: string;
  text: string;
  question?: boolean;
}

export async function pairAnswers(pairs: Pair[], lang: ReadLanguage): Promise<PrismAnswers> {
  const L = LANGUAGE_NAME[lang];
  const state = `Each numbered pair is one line of a family story: the ENGLISH original and its ${L} translation.\n` +
    pairs.map((p, i) => `${i + 1}. ENGLISH: ${p.en}\n   ${L}: ${p.text}`).join("\n");
  return decide(state, pairQuestions(pairs.length, lang));
}

/**
 * A language model that reads both sides judges each pair. Prism caught every blunt error planted (a number, a
 * relation, a "not") but almost none of the quiet ones the translators really made ("the chain broke" for "slipped
 * off", "which" for "whose"); this caught most of those. Null when it could not be asked, twice.
 */
async function judgePairs(pairs: Pair[], lang: ReadLanguage, elder: Elder, run: Run = UNBOUNDED): Promise<boolean[] | null> {
  const L = LANGUAGE_WORD[lang];
  const name = elder.roman;
  const gender = elderGender(elder);
  const who = gender
    ? `In story lines "I" is ${name}, a ${gender}: answer "different" if the ${L} makes ${name} a ${gender === "woman" ? "man" : "woman"}.`
    : `Whether ${name} ("I" in story lines) is a man or a woman is not known: a word that shows either is fine.`;
  // The reason comes before the verdict: asked the other way round, it named a difference and still said "same".
  const keys = pairs.flatMap((_, i) => [`p${i + 1}_why`, `p${i + 1}`]);
  return twice(async () => {
      const { value } = await chatJson({
        messages: [
          {
            role: "system",
            content: `You check translations of a family story for relatives who read ${L}. For each numbered pair, read the ${L} as a ${L} reader would and compare it with the ENGLISH.
Answer "different" if a ${L} reader would take away any fact that is not the same: a person, who did something, whose something is (for example "her own wedding" for "my wedding"), an action (for example "broke" for "slipped off", "shoved away" for "pushed along"), an object (for example "motorbike" for "bicycle", "series" for "chain"), a place, a time, a number, whose or which or where, yes or no, or a question that asks something else. Also answer "different" if something is added or left out, or if it is not a real ${L} sentence.
Answer "same" when only the style, the politeness or the tense differs a little. Words for the same thing are the same (cycle and bicycle, wet and soaked, colour and paint).
Before you call something missing or added, look for it in both texts: name only a fact you can point to. Each pair stands alone; never compare one pair with another.
${who}
A pair marked "question to ${name}" is said by a grandchild to ${name}: answer "different" also if its "you" is not the respectful ${RESPECTFUL_YOU[lang]} with its verb forms.
Reply in JSON with, for each pair n: first pn_why, every fact that differs, in at most 12 English words, or "nothing"; then pn, "same" or "different".`,
          },
          { role: "user", content: pairs.map((p, i) => `${i + 1}. ENGLISH${p.question ? ` (question to ${name})` : ""}: ${p.en}\n   ${L}: ${p.text}`).join("\n") },
        ],
        jsonSchema: { type: "object", additionalProperties: false, required: keys, properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])) },
        schemaName: "translation_check",
        schema: z.record(z.string(), z.string()).refine((r) => keys.every((k) => typeof r[k] === "string")),
        maxTokens: 150 + 110 * pairs.length,
        temperature: 0,
        timeoutMs: callTimeout(run),
      });
      return pairs.map((_, i) => !/^\s*same\b/i.test(value[`p${i + 1}`] ?? ""));
  });
}

/**
 * Code checks for every item, then Prism and the judge for those that are a real reading, a few pairs per request.
 * In a batch the judge sometimes pins one pair's difference on another, so a pair only it flagged is asked about
 * again on its own: on 24 quiet planted errors and 24 correct lines this kept 22 of the errors and none of its 6 false alarms.
 * Either check failing twice leaves its pairs "unchecked". Anything else that fails stops new batches from starting;
 * those already running finish before the failure is passed on. `kept` holds items already checked, which are not
 * asked about again; each batch is added to it as it finishes.
 */
export async function checkAll(
  items: Item[], texts: Map<string, string>, lang: ReadLanguage, elder: Elder, run: Run = UNBOUNDED, kept: Record<string, Attempt> = {},
): Promise<Map<string, Attempt>> {
  const out = new Map<string, Attempt>();
  const toAsk: { item: Item; text: string; reasons: string[] }[] = [];
  for (const item of items) {
    const text = texts.get(item.key) ?? "";
    const done = kept[item.key];
    if (done && done.text === text) {
      out.set(item.key, done);
      continue;
    }
    const reasons = codeReasons(item.en, text, lang, elder, item.kind === "question");
    // A line the story already marks "listen" is not checked again: it stays "listen" whatever this says.
    if (item.doubtful || reasons.includes("empty") || reasons.includes("script")) out.set(item.key, { text, reasons });
    else toAsk.push({ item, text, reasons });
  }
  const batches: (typeof toAsk)[] = [];
  for (let i = 0; i < toAsk.length; i += PAIRS_PER_CHECK) batches.push(toAsk.slice(i, i + PAIRS_PER_CHECK));
  let next = 0;
  let stopped = false;
  async function batchChecks(batch: typeof toAsk) {
    const pairs = batch.map((b) => ({ en: b.item.en, text: b.text, question: b.item.kind === "question" }));
    const [answers, verdicts] = await settled([twice(() => pairAnswers(pairs, lang)), judgePairs(pairs, lang, elder, run)]);
    if (!answers) log("family_prism_unanswered", { lang, pairs: pairs.length });
    if (!verdicts) log("family_judge_unreadable", { lang, pairs: pairs.length });
    await settled(batch.map(async (b, i) => {
      const reasons = [...b.reasons];
      if (!answers || !verdicts) reasons.push(UNCHECKED);
      if (answers) for (const key of ["added", "changed", "missing"]) if (probability(answers, `p${i + 1}_${key}`) >= FLAG_AT) reasons.push(key);
      if (verdicts?.[i] && reasons.length === 0) {
        const alone = pairs.length === 1 ? verdicts : await judgePairs([pairs[i]!], lang, elder, run);
        // Could not be asked twice after the batch said "different": not shown as fine.
        if (!alone || alone[0]) reasons.push("judge");
      }
      out.set(b.item.key, { text: b.text, reasons });
      kept[b.item.key] = { text: b.text, reasons };
    }));
  }
  async function worker() {
    while (!stopped && next < batches.length) {
      const batch = batches[next++]!;
      try {
        await run.check();
        await batchChecks(batch);
      } catch (err) {
        stopped = true;
        throw err;
      }
    }
  }
  await settled(Array.from({ length: Math.min(CHECKS_AT_ONCE, batches.length) }, worker));
  return out;
}
