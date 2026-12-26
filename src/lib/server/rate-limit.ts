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

/** Counts one use against every limit; refuses, without counting, if any limit is already full. */
export async function takeLimits(limits: Limit[]): Promise<void> {
  const ok = config().store === "cloud" ? await takeCloud(limits) : takeMemory(limits);
  if (!ok) throw new AppError("rate_limited", "That was a lot at once. Please wait a little and try again.");
}

function windowStart(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs;
}

function takeMemory(limits: Limit[]): boolean {
  const now = Date.now();
  const slots = limits.map((l) => {
    const start = windowStart(now, l.windowMs);
    const slot = memory.get(l.key);
    return { l, start, count: slot && slot.windowStart === start ? slot.count : 0 };
  });
  if (slots.some((s) => s.count >= s.l.max)) return false;
  for (const s of slots) memory.set(s.l.key, { windowStart: s.start, count: s.count + 1 });
  return true;
}

async function takeCloud(limits: Limit[]): Promise<boolean> {
  const db = await getFirestore();
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const refs = limits.map((l) => db.collection("limits").doc(`${l.key}:${windowStart(now, l.windowMs)}`));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const counts = snaps.map((s) => (s.exists ? Number(s.data()?.count ?? 0) : 0));
    if (counts.some((c, i) => c >= limits[i]!.max)) return false;
    refs.forEach((r, i) => tx.set(r, { count: counts[i]! + 1, expiresAt: new Date(now + 2 * limits[i]!.windowMs) }));
    return true;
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

export function publicLimits(route: "listen" | "practice" | "call" | "call_voice" | "call_next" | "story" | "say" | "letter" | "family", request: Request): Limit[] {
  const l = config().limits;
  const visitor = visitorId(request);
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
  if (liveBusy()) throw new AppError("rate_limited", "Tiffin is busy right now. Please try again in a moment.");
  inFlight++;
  try {
    return await fn();
  } finally {
    inFlight--;
  }
}
