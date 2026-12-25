import { randomUUID } from "node:crypto";
import { config } from "../config";
import { AppError } from "../errors";

/**
 * Reserve-before-spend ledger. Every paid call reserves its worst-case price first, then settles to the real price.
 * A reservation that is never settled keeps counting against the cap, which is the safe direction.
 */
export type EntryStatus = "reserved" | "settled" | "released" | "ambiguous";

export interface LedgerEntry {
  id: string;
  kind: string;
  actor: string;
  status: EntryStatus;
  /** Credits counted against the cap: the reservation until settled, then the real cost. */
  amount: number;
  reservedAmount: number;
  at: string;
  settledAt?: string;
}

export interface LedgerTotals {
  /** Settled costs plus open and ambiguous reservations. */
  committed: number;
  settled: number;
  open: number;
}

export interface Reservation {
  id: string;
  amount: number;
}

export interface Ledger {
  /** Throws AppError "paused" or "budget" when the call must not happen. */
  reserve(kind: string, worstCase: number): Promise<Reservation>;
  settle(id: string, actual: number): Promise<void>;
  /** The call certainly did not reach Sarvam or was certainly not billed. */
  release(id: string): Promise<void>;
  /** The call may or may not have been billed. The reservation stays counted. */
  markAmbiguous(id: string): Promise<void>;
  totals(): Promise<LedgerTotals>;
}

/** Spent on tests made before the ledger existed. */
export const PRE_LEDGER_ENTRY: LedgerEntry = {
  id: "pre-ledger",
  kind: "pre_ledger_tests",
  actor: "lead",
  status: "settled",
  amount: 10,
  reservedAmount: 10,
  at: "2026-12-25T00:00:00.000Z",
  settledAt: "2026-12-25T00:00:00.000Z",
};

/** Credits are summed in micro-credits so repeated tiny costs do not drift. */
export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function checkReservation(totals: LedgerTotals, worstCase: number): void {
  const cfg = config();
  if (cfg.killSwitch) throw new AppError("paused", "Paid features are paused right now.");
  if (!(worstCase >= 0) || !Number.isFinite(worstCase)) throw new Error("worst case must be a finite, non-negative number");
  if (round6(totals.committed + worstCase) > cfg.capCredits) {
    throw new AppError("budget", "Tiffin has used its budget for now.");
  }
}

export function newEntry(kind: string, worstCase: number): LedgerEntry {
  const amount = round6(worstCase);
  return {
    id: randomUUID(),
    kind,
    actor: config().actor,
    status: "reserved",
    amount,
    reservedAmount: amount,
    at: new Date().toISOString(),
  };
}

/** Applies a state change to one entry. Settled and released entries are final, so repeats are harmless. */
export function applyChange(entry: LedgerEntry, change: "settle" | "release" | "ambiguous", actual = 0): LedgerEntry {
  if (entry.status === "settled" || entry.status === "released") return entry;
  const now = new Date().toISOString();
  if (change === "settle") return { ...entry, status: "settled", amount: round6(Math.max(actual, 0)), settledAt: now };
  if (change === "release") {
    // An ambiguous call stays counted even if someone later tries to release it.
    if (entry.status === "ambiguous") return entry;
    return { ...entry, status: "released", amount: 0, settledAt: now };
  }
  return { ...entry, status: "ambiguous" };
}

export function totalsOf(entries: Iterable<LedgerEntry>): LedgerTotals {
  let settled = 0;
  let open = 0;
  for (const e of entries) {
    if (e.status === "settled") settled += e.amount;
    else if (e.status === "reserved" || e.status === "ambiguous") open += e.amount;
  }
  return { committed: round6(settled + open), settled: round6(settled), open: round6(open) };
}
