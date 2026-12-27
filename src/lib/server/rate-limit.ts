import { createHash } from "node:crypto";
import { getFirestore } from "./cloud";
import { config } from "./config";
import { AppError } from "./errors";

export interface Limit {
  key: string;
  max: number;
  windowMs: number;
}

const memory = new Map<string, { windowStart: number; count: number }>();

/**
 * Counts one use against every limit; refuses, without counting, if any limit is already full. The refusal says
 * which window was full (this hour, or today) and when it opens again, and carries that as Retry-After.
 */
export async function takeLimits(limits: Limit[]): Promise<void> {
  const now = Date.now();
  const full = config().store === "cloud" ? await takeCloud(limits, now) : takeMemory(limits, now);
  if (full.length === 0) return;
  // The last of the full windows to open again is the one that decides.
  const worst = full.reduce((a, b) => (opensIn(b, now) > opensIn(a, now) ? b : a));
  const waitMs = opensIn(worst, now);
  throw new AppError("rate_limited", refusal(worst, waitMs), undefined, Math.ceil(waitMs / 1000));
}

function windowStart(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs;
}

function opensIn(l: Limit, now: number): number {
  return windowStart(now, l.windowMs) + l.windowMs - now;
}

/** Plain words for a full limit. A visitor is an address, and judges in one office share one. Days end at midnight UTC. */
export function refusal(l: Limit, waitMs: number): string {
  const mine = l.key.includes(":v:");
  const day = l.windowMs >= DAY;
  const what = mine
    ? `This has been tried many times from your network ${day ? "today" : "this hour"}.`
    : `So many people have tried this ${day ? "today" : "this hour"} that it has reached its limit.`;
  return `${what} Please come back in ${inWords(waitMs)}.`;
}

/** "about 40 minutes", "about an hour", "about 7 hours". */
export function inWords(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 55) return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return hours <= 1 ? "about an hour" : `about ${hours} hours`;
}

function takeMemory(limits: Limit[], now: number): Limit[] {
  const slots = limits.map((l) => {
    const start = windowStart(now, l.windowMs);
    const slot = memory.get(l.key);
    return { l, start, count: slot && slot.windowStart === start ? slot.count : 0 };
  });
  const full = slots.filter((s) => s.count >= s.l.max).map((s) => s.l);
  if (full.length) return full;
  for (const s of slots) memory.set(s.l.key, { windowStart: s.start, count: s.count + 1 });
  return [];
}

async function takeCloud(limits: Limit[], now: number): Promise<Limit[]> {
  const db = await getFirestore();
  return db.runTransaction(async (tx) => {
    const refs = limits.map((l) => db.collection("limits").doc(`${l.key}:${windowStart(now, l.windowMs)}`));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const counts = snaps.map((s) => (s.exists ? Number(s.data()?.count ?? 0) : 0));
    const full = limits.filter((l, i) => counts[i]! >= l.max);
    if (full.length) return full;
    refs.forEach((r, i) => tx.set(r, { count: counts[i]! + 1, expiresAt: new Date(now + 2 * limits[i]!.windowMs) }));
    return [];
  });
}

/**
 * A visitor is an address hashed with a salt, so no address is ever stored. Cloud Run appends the real address
 * to the end of x-forwarded-for; anything before it comes from the caller and can be made up.
 */
export function visitorId(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const address = forwarded || request.headers.get("x-real-ip") || "local";
  return createHash("sha256").update(`${config().visitorSalt}:${address}`).digest("hex").slice(0, 24);
}

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

type Route = "listen" | "practice" | "call" | "call_voice" | "call_next" | "story" | "say" | "letter" | "family" | "talk" | "talk_turn" | "talk_voice" | "talk_line";

export function publicLimits(route: Route, request: Request): Limit[] {
  const l = config().limits;
  const visitor = visitorId(request);
  if (route === "talk")
    return [
      { key: `talk:v:${visitor}`, max: l.talksPerVisitorPerDay, windowMs: DAY },
      { key: "talk:all", max: l.talksPerDay, windowMs: DAY },
    ];
  if (route === "talk_turn")
    return [
      { key: `talk_turn:v:${visitor}`, max: l.talkTurnsPerVisitorPerHour, windowMs: HOUR },
      { key: "talk_turn:all", max: l.talkTurnsPerDay, windowMs: DAY },
    ];
  if (route === "talk_voice" || route === "talk_line")
    return [
      { key: `${route}:v:${visitor}`, max: l.talkVoicesPerVisitorPerHour, windowMs: HOUR },
      { key: `${route}:all`, max: l.talkVoicesPerDay, windowMs: DAY },
    ];
  if (route === "story")
    return [
      { key: `story:v:${visitor}`, max: l.storiesPerVisitorPerDay, windowMs: DAY },
      { key: "story:all", max: l.storiesPerDay, windowMs: DAY },
    ];
  if (route.startsWith("call")) {
    // Each turn is one reply, one follow-up and up to two voices.
    const scale = route === "call_voice" ? 2 : 1;
    return [
      { key: `${route}:v:${visitor}`, max: l.callPerVisitorPerHour * scale, windowMs: HOUR },
      { key: `${route}:all`, max: l.callPerDay * scale, windowMs: DAY },
    ];
  }
  if (route === "letter")
    return [
      { key: `letter:v:${visitor}`, max: l.lettersPerVisitorPerHour, windowMs: HOUR },
      { key: "letter:all", max: l.lettersPerDay, windowMs: DAY },
    ];
  if (route === "say" || route === "family") {
    return [
      { key: `${route}:v:${visitor}`, max: l.practicePerVisitorPerHour, windowMs: HOUR },
      { key: `${route}:all`, max: l.practicePerDay, windowMs: DAY },
    ];
  }
  return route === "listen"
    ? [
        { key: `listen:v:${visitor}`, max: l.listenPerVisitorPerHour, windowMs: HOUR },
        { key: "listen:all", max: l.listenPerDay, windowMs: DAY },
      ]
    : [
        { key: `practice:v:${visitor}`, max: l.practicePerVisitorPerHour, windowMs: HOUR },
        { key: "practice:all", max: l.practicePerDay, windowMs: DAY },
      ];
}

/** Live work in flight on this instance, so /api/status can say "busy". */
let inFlight = 0;

export function liveBusy(): boolean {
  return inFlight >= config().limits.liveConcurrent;
}

export async function withLiveSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (liveBusy()) throw new AppError("rate_limited", "Tiffin is busy right now. Please try again in a moment.", undefined, 5);
  inFlight++;
  try {
    return await fn();
  } finally {
    inFlight--;
  }
}
