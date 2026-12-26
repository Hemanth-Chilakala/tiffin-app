import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Sarvam allows 60 chat calls a minute for the whole account, refilled steadily. This instance cannot see the others,
 * so it only does two things: after a 429 it holds its own chat calls instead of letting them all knock again at once,
 * and it keeps background work (stories, family translations) out of the way of a person waiting on a turn.
 * When nothing has gone wrong and nobody is waiting, a call starts at once.
 */

export type Priority = "live" | "background";

const priority = new AsyncLocalStorage<Priority>();

/** Runs `fn` with every paced call inside it (chat and Prism) marked as work nobody is waiting on word by word. */
export function asBackground<T>(fn: () => Promise<T>): Promise<T> {
  return priority.run("background", fn);
}

export function currentPriority(): Priority {
  return priority.getStore() ?? "live";
}

export interface PacerOptions {
  /** Background calls start only while this instance has started fewer chat calls than this in the last minute. */
  backgroundPerMinute: number;
  /** After a 429, calls start at most this often, live ones first. */
  gapMs: number;
  /** How long after the last 429 the calls stay spaced out. */
  carefulMs: number;
}

interface Waiter {
  live: boolean;
  deadline: number;
  resolve: (ok: boolean) => void;
}

const MINUTE = 60_000;

export class Pacer {
  private starts: number[] = [];
  private holdUntil = 0;
  private carefulUntil = 0;
  private lastStart = 0;
  private waiting: Waiter[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  private options: PacerOptions;

  constructor(private readonly defaults: PacerOptions) {
    this.options = defaults;
  }

  /** Resolves true when the call may start, or false if `deadline` comes first. */
  turn(deadline: number, live = currentPriority() === "live"): Promise<boolean> {
    if (this.waiting.length === 0 && this.free(live, Date.now())) {
      this.start(Date.now());
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      this.waiting.push({ live, deadline, resolve });
      this.pump();
    });
  }

  /** Sarvam said 429 (or 503): no chat call from here starts for `ms`, and then only one at a time for a while. */
  slowDown(ms: number): void {
    const now = Date.now();
    this.holdUntil = Math.max(this.holdUntil, now + ms);
    this.carefulUntil = Math.max(this.carefulUntil, now + ms + this.options.carefulMs);
    this.pump();
  }

  /** For tests: forgets every start and 429, with the default settings or the ones given. */
  reset(options: Partial<PacerOptions> = {}): void {
    for (const w of this.waiting) w.resolve(false);
    if (this.timer) clearTimeout(this.timer);
    Object.assign(this, { starts: [], holdUntil: 0, carefulUntil: 0, lastStart: 0, waiting: [], timer: undefined });
    this.options = { ...this.defaults, ...options };
  }

  private free(live: boolean, now: number): boolean {
    if (now < this.holdUntil) return false;
    if (now < this.carefulUntil && now - this.lastStart < this.options.gapMs) return false;
    if (!live && this.recent(now) >= this.options.backgroundPerMinute) return false;
    return true;
  }

  private recent(now: number): number {
    while (this.starts.length && this.starts[0]! <= now - MINUTE) this.starts.shift();
    return this.starts.length;
  }

  private start(now: number): void {
    // Forgets starts older than a minute, so live-only use does not keep every start.
    this.recent(now);
    this.starts.push(now);
    this.lastStart = now;
  }

  private pump(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const now = Date.now();
    this.waiting = this.waiting.filter((w) => (w.deadline > now ? true : (w.resolve(false), false)));
    for (;;) {
      // A background call never goes ahead of a live one that is waiting.
      const next = this.waiting.find((w) => w.live) ?? this.waiting[0];
      if (!next || !this.free(next.live, now)) break;
      this.waiting.splice(this.waiting.indexOf(next), 1);
      this.start(now);
      next.resolve(true);
    }
    if (this.waiting.length === 0) return;
    const next = this.waiting.find((w) => w.live) ?? this.waiting[0]!;
    const times = [this.holdUntil, ...this.waiting.map((w) => w.deadline)];
    if (now < this.carefulUntil) times.push(this.lastStart + this.options.gapMs);
    if (!next.live && this.starts.length) times.push(this.starts[0]! + MINUTE);
    const wake = Math.min(...times.filter((t) => t > now));
    this.timer = setTimeout(() => this.pump(), Math.max(wake - now, 1));
  }
}

/**
 * One pacer for every chat call on this instance. Background work may use 40 of this instance's 60 a minute, so a burst
 * of stories or family translations always leaves room for live turns. After a 429, one call a second matches how fast
 * Sarvam refills the account.
 */
export const chatPace = new Pacer({ backgroundPerMinute: 40, gapMs: 1000, carefulMs: 5000 });
