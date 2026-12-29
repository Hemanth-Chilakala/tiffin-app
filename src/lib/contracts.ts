/**
 * Shapes shared by the server, the interface and the evaluation.
 * Times are milliseconds from the start of the recording. Money is in Sarvam credits (1 credit = 1 rupee).
 */
import { z } from "zod";

export const SupportReason = z.enum(["number", "name", "added", "changed", "missing", "unclear_audio"]);

/** "listen" means: the translation may be wrong here, so send the listener to the original voice. */
export const Support = z.object({
  status: z.enum(["ok", "listen"]),
  reasons: z.array(SupportReason),
});

export const Segment = z.object({
  id: z.string(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  te: z.string(),
  /** The same line in English letters, worked out from the Telugu when the story is sent to the page. */
  roman: z.string().optional(),
  en: z.string(),
  support: Support,
});

/** A sentence the grandchild can say. `roman` is a reading aid in English letters. */
export const Phrase = z.object({ te: z.string(), roman: z.string(), en: z.string() });

export const Answer = z.object({
  audioUrl: z.string(),
  durationMs: z.number().int().positive(),
  segments: z.array(Segment).min(1),
});

export const Question = Phrase.extend({
  id: z.string(),
  /** The part of the story this question comes from. Never a segment marked "listen". */
  segmentId: z.string(),
  whyEn: z.string(),
  slowAudioUrl: z.string().nullable(),
  answer: Answer.nullable(),
});

export const StoryStatus = z.enum([
  "awaiting_audio",
  "awaiting_approval",
  "queued",
  "transcribing",
  "translating",
  "checking",
  "ready",
  "failed",
]);

export const Story = z.object({
  id: z.string(),
  /** What the grandchild really calls them, in both scripts. Always supplied by the family, never guessed. */
  elder: z.object({ te: z.string(), roman: z.string() }),
  titleEn: z.string().nullable(),
  status: StoryStatus,
  failure: z.string().nullable(),
  audioUrl: z.string().nullable(),
  durationMs: z.number().int().positive().nullable(),
  segments: z.array(Segment),
  questions: z.array(Question).max(2),
  createdAt: z.string(),
  /** Whether relatives can be given a link of their own. Decided when the story is approved: by whoever told it on their own page, or by an owner who adds a voice note and confirms they said yes. */
  family: z.enum(["not_allowed", "off", "on"]).optional(),
  /**
   * Who added the recording: "elder" through the recording link, "owner" from the owner's page, null when there is none
   * or the story is older than this field. Only the one who added it can send it, so the owner never sends the elder's.
   */
  uploadedBy: z.enum(["elder", "owner"]).nullable().optional(),
  /** The made-up sample voice note, recognised by the server from its bytes. Every page that shows it says it is made up. */
  sample: z.boolean().optional(),
});

/** The public demo. `voice` drives the label that is always on screen. */
export const Demo = z.object({
  voice: z.enum(["real_family_recording", "synthetic"]),
  opening: Answer,
  story: Story,
  /** The next question worth asking when no question-specific one is given. */
  next: Question,
  /** Optional: the next question after each question, keyed by that question's id. Falls back to `next`. */
  nextAfter: z.record(z.string(), Question).optional(),
});

/** POST /api/stories  { elder } */
export const CreateStoryRequest = z.object({ elder: Story.shape.elder });
export const CreateStoryResponse = z.object({
  storyId: z.string(),
  /** Reads and deletes the story. Stays with the grandchild. */
  ownerToken: z.string(),
  /** Records and approves only. Goes to the elder. Stops working once the story is approved. */
  recordToken: z.string(),
});

/**
 * Tokens travel in the "x-tiffin-token" header, never in a query string. Links carry them after "#".
 *
 * GET    /api/stories/:id             owner           -> Story
 * DELETE /api/stories/:id             owner           -> 204, removes audio and everything derived from it
 * PUT    /api/stories/:id/audio       owner | record  -> 204, body is the recording, at most 3 minutes
 * GET    /api/stories/:id/audio       owner           -> the recording
 * POST   /api/stories/:id/approve     owner | record  { family?: boolean } -> 202, processing starts only here
 * POST   /api/stories/:id/family      owner           -> FamilyLinkResponse, a new link; any earlier one stops working
 * DELETE /api/stories/:id/family      owner           -> 204, the link stops working
 * GET    /api/family/:id?lang=        family          -> FamilyStory
 * GET    /api/family/:id/audio        family          -> the recording
 * GET    /api/stories/:id/questions/:questionId/audio  owner -> slow reading of the question
 * POST   /api/worker/story            Cloud Tasks only
 */

/** POST /api/practice  multipart: audio (at most 15 s), target (Phrase as JSON) or demoQuestionId */
export const PracticeResponse = z.object({
  heardTe: z.string(),
  verdict: z.enum(["match", "try_again", "not_heard"]),
});

/** POST /api/listen  multipart: audio (at most 30 s), elder (JSON), recent (JSON array of earlier English lines, at most 4), asked (JSON array of questions already asked) */
export const ListenResponse = z.object({
  heardTe: z.string(),
  heardEn: z.string().nullable(),
  support: Support,
  /** Null when nothing passed the checks. The interface then says so and shows no question. */
  question: Phrase.nullable(),
  timingsMs: z.object({ speech: z.number(), language: z.number(), checks: z.number(), total: z.number() }),
});

/** Questions already asked in this call, in Telugu, so none comes round again. */
export const AskedAlready = z.array(z.string().max(300)).max(12).default([]);

/**
 * The practice call: a made-up grandmother who hears you and answers. The server keeps nothing between turns, so each
 * line it wrote comes back with a `ticket` proving it, and only those lines can be voiced or followed up.
 */
export const CallLine = z.object({
  who: z.enum(["her", "you"]),
  te: z.string().max(400),
  /** On the first line only: a random number chosen when the call starts, so each call is another of her days. Optional for older clients. */
  day: z.number().int().min(0).max(999).optional(),
});
export const Ticketed = z.object({ te: z.string().min(1).max(400), ticket: z.string().max(100) });

/** POST /api/call/say  multipart: audio (at most 15 s) or say (Ticketed), history (CallLine[], at most 20), suggested?, last? */
export const CallSayResponse = z.object({
  heardTe: z.string(),
  /** Both sides also in English letters: the people this is for understand Telugu but often cannot read it. */
  heardRoman: z.string(),
  /** Null when nothing could be made out, so she has nothing to answer. */
  reply: Ticketed.extend({ roman: z.string() }).nullable(),
  /** They spoke English: heardRoman is then what they said, in English. When in doubt, false. */
  heardEnglish: z.boolean().default(false),
});

/** POST /api/call/next  { line: Ticketed, recent: string[] }  what she said, in English, and one thing to ask next */
export const CallNextRequest = z.object({ line: Ticketed, recent: z.array(z.string().max(600)).max(4), asked: AskedAlready });
export const CallNextResponse = z.object({
  heardEn: z.string().nullable(),
  support: Support,
  question: Phrase.extend({ ticket: z.string() }).nullable(),
});

/** POST /api/call/voice  { line: Ticketed, voice }  "her" speaks as Ammamma, "slow" reads a question for you to copy */
export const CallVoiceRequest = z.object({ line: Ticketed, voice: z.enum(["her", "slow"]) });
export const CallVoiceResponse = z.object({
  /** WAV, base64. */
  audio: z.string(),
  durationMs: z.number().positive(),
  envelope: z.object({ fps: z.number(), values: z.array(z.number()) }),
});

/**
 * Say it your way: the grandchild's own words, in Telugu they can say.
 * POST /api/say  multipart: text (at most 200 characters) or audio (at most 15 s), elder (JSON)
 * The ticket lets /api/call/voice read the line slowly and /api/call/say use it in the practice call.
 */
export const SayRequestText = z.string().trim().min(1).max(200);
export const SayResponse = z.object({
  /** What they typed, or what was heard, in English. Empty when nothing could be made out. */
  heardEn: z.string(),
  /** Null when no Telugu passed the checks, or the words would hurt. `reason` then says which. */
  phrase: Phrase.extend({
    ticket: z.string(),
    /** What the Telugu says, put back into English without seeing the original, so the speaker can judge it. */
    backEn: z.string(),
  }).nullable(),
  reason: z.enum(["not_heard", "not_sure", "unkind"]).nullable(),
});

/** Languages a story can be read in by relatives. */
export const FamilyLanguage = z.enum(["en-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "pa-IN", "od-IN"]);
export const FamilyLinkResponse = z.object({ familyToken: z.string() });
export const FamilyStory = z.object({
  id: z.string(),
  elder: Story.shape.elder,
  lang: FamilyLanguage,
  title: z.string().nullable(),
  audioUrl: z.string(),
  durationMs: z.number().int().positive(),
  /** `text` is in the reader's language. `listen` lines may be wrong, so the page sends the reader to the voice. */
  lines: z.array(z.object({ id: z.string(), startMs: z.number(), endMs: z.number(), text: z.string(), support: z.enum(["ok", "listen"]) })),
  /** Telugu questions to ask on a call. `say` is the Telugu in letters this reader knows, `text` its meaning in their language. */
  questions: z.array(z.object({ id: z.string(), say: z.string(), text: z.string() })).max(2),
  /** The made-up sample voice note: the page says so. */
  sample: z.boolean().optional(),
});

/**
 * A photo of a handwritten letter or recipe. Nothing is kept by Tiffin.
 * POST /api/letter  multipart: image (JPEG or PNG, at most 6 MB), elder (JSON)
 */
export const LetterLine = z.object({
  te: z.string(),
  roman: z.string(),
  en: z.string(),
  /** Words that were hard to read, in English letters exactly as they appear in `roman`. Empty when the line was clear. */
  unsure: z.array(z.string()),
});
export const LetterResponse = z.object({
  kind: z.enum(["recipe", "letter", "other", "none"]),
  titleEn: z.string().nullable(),
  lines: z.array(LetterLine).max(60),
  /** Something to ask the writer about this page. Can be voiced with /api/call/voice. */
  question: Phrase.extend({ ticket: z.string() }).nullable(),
  /**
   * True when only one of the two readings of the photo worked. Hard-to-read words are found by comparing the two,
   * so then any word may be misread, marked or not, and the page should say so.
   */
  readOnce: z.boolean().optional(),
});

/**
 * Talk together: two people, two phones. The young one speaks English, the elder Telugu, and each hears the other in
 * their own language, in the other's own voice. Tokens travel in "x-tiffin-token", as for stories.
 *
 * POST   /api/talk                          public  TalkCreateRequest -> TalkCreateResponse
 * GET    /api/talk/:id/join                 invite  -> TalkInvite: whose link this is, before saying yes. Opening the page changes nothing
 * POST   /api/talk/:id/join                 invite  TalkJoinRequest -> 204, once: from then on only that phone is the elder, and the invite is dead. The same token again is fine, for a lost answer
 * GET    /api/talk/:id?rev=n                either  -> TalkState, or 204 when nothing changed since rev n
 * PUT    /api/talk/:id/voice                either  body: WAV, 5 to 15 s, of the person reading `line` -> TalkVoiceResponse. Refused once a voice was accepted
 * POST   /api/talk/:id/turns                either  multipart: audio (WAV, at most 20 s), key (made up by the phone, so a repeat is the same turn) -> TalkTurn
 * GET    /api/talk/:id/turns/:turnId/audio?kind=voice|original   either -> WAV
 * GET    /api/talk/:id/line                 either  -> WAV, the consent line read aloud slowly, for someone who would rather repeat than read
 * DELETE /api/talk/:id                      either  -> 204, ends it for both and removes every recording and word
 */
export const TalkSide = z.enum(["young", "elder"]);
/** "alone": the elder is the made-up Ammamma, so one person can try it. Every page that shows her says she is made up. */
export const TalkMode = z.enum(["together", "alone"]);
export const TalkName = z.string().trim().min(1).max(40);
export const TalkCreateRequest = z.object({
  mode: TalkMode,
  /** What the elder calls the young one. */
  young: TalkName,
  /** What the young one calls the elder. Ignored in "alone", where she is Ammamma. */
  elder: Story.shape.elder.optional(),
});
export const TalkCreateResponse = z.object({ talkId: z.string(), youngToken: z.string(),
  /** Goes to the elder, who trades it for a token of their own. The first phone to join keeps it, and it opens nothing after that. Null in "alone". */
  inviteToken: z.string().nullable(),
});
export const TalkInvite = z.object({ young: z.string(), elder: Story.shape.elder, open: z.boolean() });
/** The elder's phone makes its own secret and keeps it before asking, so an answer lost on the way does not lock them out. */
export const TalkJoinRequest = z.object({ elderToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const TalkVoiceResponse = z.object({
  ok: z.boolean(),
  /** Why the clip cannot be used: too little speech, the line (or its two words) not heard, or too noisy or faint to copy. */
  reason: z.enum(["too_short", "line_not_heard", "not_clear"]).nullable(),
});

export const TalkWords = z.object({
  lang: z.enum(["te-IN", "en-IN"]),
  text: z.string(),
  /** Telugu in English letters. Null for English. */
  roman: z.string().nullable(),
});
export const TalkTurn = z.object({
  id: z.string(),
  from: TalkSide,
  /** The key the phone gave it. Only the speaker gets it, to know their own recording again. */
  key: z.string().optional(),
  /** "again": not carried across, because it was not heard or did not pass the checks. Nothing is spoken for it. */
  status: z.enum(["working", "ready", "again"]),
  reason: z.enum(["not_heard", "not_sure", "unkind", "failed"]).nullable(),
  /** What the speaker said, in the language they said it in. */
  heard: TalkWords.nullable(),
  /** The same in the other language: what the listener hears. For `own` turns, the meaning to read, or null when it is not certain. */
  said: TalkWords.nullable(),
  /** The speaker used the listener's language themselves, so the listener hears the recording itself, not a copy. */
  own: z.boolean(),
  /** Young turns only: what the Telugu says, put back into English without seeing the original, so the speaker can judge it. */
  backEn: z.string().nullable(),
  /** Elder turns only: one thing the young one can ask back, in Telugu, themselves. May arrive a moment after the turn. */
  question: Phrase.nullable(),
  /** Length and loudness of what the listener hears. */
  voiceMs: z.number().positive().nullable(),
  envelope: z.object({ fps: z.number(), values: z.array(z.number()) }).nullable(),
});
export const TalkState = z.object({
  id: z.string(),
  rev: z.number().int().nonnegative(),
  mode: TalkMode,
  /** Which of the two this token belongs to. */
  you: TalkSide,
  young: z.object({ name: z.string(), joined: z.boolean(), voiceReady: z.boolean() }),
  elder: z.object({ te: z.string(), roman: z.string(), joined: z.boolean(), voiceReady: z.boolean() }),
  /** What to read aloud, once, before talking: the consent and the voice sample in one. Null once your voice is ready. */
  line: TalkWords.nullable(),
  turns: z.array(TalkTurn),
  expiresAt: z.string(),
});

/** GET /api/status  tells the interface whether live features can run right now */
export const StatusResponse = z.object({ live: z.boolean(), reason: z.enum(["ok", "budget", "paused", "busy"]) });

export const ErrorCode = z.enum([
  "bad_request", "unauthorised", "not_found", "too_long", "too_large", "rate_limited", "budget", "paused", "upstream", "conflict",
]);
export const ErrorResponse = z.object({ error: z.object({ code: ErrorCode, message: z.string() }) });

export type Support = z.infer<typeof Support>;
export type Segment = z.infer<typeof Segment>;
export type Phrase = z.infer<typeof Phrase>;
export type Answer = z.infer<typeof Answer>;
export type Question = z.infer<typeof Question>;
export type Story = z.infer<typeof Story>;
export type Demo = z.infer<typeof Demo>;
export type CreateStoryResponse = z.infer<typeof CreateStoryResponse>;
export type PracticeResponse = z.infer<typeof PracticeResponse>;
export type ListenResponse = z.infer<typeof ListenResponse>;
export type CallLine = z.infer<typeof CallLine>;
export type Ticketed = z.infer<typeof Ticketed>;
export type CallSayResponse = z.infer<typeof CallSayResponse>;
export type CallNextResponse = z.infer<typeof CallNextResponse>;
export type CallVoiceResponse = z.infer<typeof CallVoiceResponse>;
export type SayResponse = z.infer<typeof SayResponse>;
export type FamilyLanguage = z.infer<typeof FamilyLanguage>;
export type FamilyStory = z.infer<typeof FamilyStory>;
export type LetterLine = z.infer<typeof LetterLine>;
export type LetterResponse = z.infer<typeof LetterResponse>;
export type TalkSide = z.infer<typeof TalkSide>;
export type TalkMode = z.infer<typeof TalkMode>;
export type TalkCreateResponse = z.infer<typeof TalkCreateResponse>;
export type TalkInvite = z.infer<typeof TalkInvite>;
export type TalkJoinRequest = z.infer<typeof TalkJoinRequest>;
export type TalkVoiceResponse = z.infer<typeof TalkVoiceResponse>;
export type TalkWords = z.infer<typeof TalkWords>;
export type TalkTurn = z.infer<typeof TalkTurn>;
export type TalkState = z.infer<typeof TalkState>;
export type StatusResponse = z.infer<typeof StatusResponse>;
export type ErrorCode = z.infer<typeof ErrorCode>;
