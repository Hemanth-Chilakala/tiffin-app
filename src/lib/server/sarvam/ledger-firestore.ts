import type { DocumentReference, Firestore } from "@google-cloud/firestore";
import { getFirestore } from "../cloud";
import {
  applyChange, checkReservation, newEntry, PRE_LEDGER_ENTRY, round6,
  type Ledger, type LedgerEntry, type LedgerTotals, type Reservation,
} from "./ledger";

interface TotalsDoc {
  settled: number;
  open: number;
}

type Change = "settle" | "release" | "ambiguous";
type Op =
  | { type: "reserve"; entry: LedgerEntry; worstCase: number }
  | { type: "change"; id: string; change: Change; actual?: number };
interface Waiting {
  op: Op;
  resolve: () => void;
  reject: (err: unknown) => void;
}

const BATCH_MAX = 100;

/**
 * The same ledger in Firestore: running totals in one document, entries beside it.
 * Transactions only read and write the ledger; the paid request always happens outside them.
 *
 * Every paid call changes the one totals document twice, and one spoken turn makes several calls side by side. As
 * separate transactions they locked each other out and were retried after a second or more (seen live, 27 Dec: a turn of
 * 4 seconds took 14). So this process writes one transaction at a time, holding whatever has come in since the last one.
 * Each reservation in it is still checked against the cap in turn, and nobody goes on before their change is committed.
 */
export class FirestoreLedger implements Ledger {
  private waiting: Waiting[] = [];
  private writing = false;

  constructor(private readonly db?: Firestore) {}

  async reserve(kind: string, worstCase: number): Promise<Reservation> {
    const entry = newEntry(kind, worstCase);
    await this.enqueue({ type: "reserve", entry, worstCase });
    return { id: entry.id, amount: entry.amount };
  }

  settle(id: string, actual: number): Promise<void> {
    return this.change(id, "settle", actual);
  }

  release(id: string): Promise<void> {
    return this.change(id, "release");
  }

  markAmbiguous(id: string): Promise<void> {
    return this.change(id, "ambiguous");
  }

  async totals(): Promise<LedgerTotals> {
    const { totalsRef } = await this.refs();
    const snap = await totalsRef.get();
    return toTotals(snap.exists ? (snap.data() as TotalsDoc) : { settled: PRE_LEDGER_ENTRY.amount, open: 0 });
  }

  private change(id: string, change: Change, actual?: number): Promise<void> {
    return this.enqueue({ type: "change", id, change, actual });
  }

  private enqueue(op: Op): Promise<void> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ op, resolve, reject });
      if (!this.writing) void this.write();
    });
  }

  private async write(): Promise<void> {
    this.writing = true;
    while (this.waiting.length) {
      const batch = this.waiting.splice(0, BATCH_MAX);
      try {
        const refused = await this.commit(batch.map((w) => w.op));
        batch.forEach((w, i) => (refused.has(i) ? w.reject(refused.get(i)) : w.resolve()));
      } catch (err) {
        // Nobody can tell whether it was written, so nobody goes on.
        batch.forEach((w) => w.reject(err));
      }
    }
    this.writing = false;
  }

  /** All the changes in one transaction. Returns the ones refused, by position, with the reason; the others are committed. */
  private async commit(ops: Op[]): Promise<Map<number, unknown>> {
    const { db, totalsRef } = await this.refs();
    const entriesRef = totalsRef.collection("entries");
    return db.runTransaction(async (tx) => {
      // The function may run again, so everything it works out starts afresh here.
      const refused = new Map<number, unknown>();
      // A reservation's own entry too: a commit whose reply was lost runs again, and must not count it twice.
      const ids = [...new Set(ops.map((op) => (op.type === "change" ? op.id : op.entry.id)))];
      const [totalsSnap, ...entrySnaps] = await Promise.all([tx.get(totalsRef), ...ids.map((id) => tx.get(entriesRef.doc(id)))]);
      const entries = new Map(entrySnaps.flatMap((snap, i) => (snap.exists ? [[ids[i]!, snap.data() as LedgerEntry] as const] : [])));
      const totals = totalsSnap.exists ? { ...(totalsSnap.data() as TotalsDoc) } : { settled: PRE_LEDGER_ENTRY.amount, open: 0 };
      const changed = new Map<string, LedgerEntry>();
      ops.forEach((op, i) => {
        if (op.type === "reserve") {
          const already = entries.get(op.entry.id);
          if (already) {
            if (already.kind !== op.entry.kind || already.reservedAmount !== op.entry.reservedAmount) refused.set(i, new Error("ledger entry already taken"));
            return;
          }
          try {
            checkReservation(toTotals(totals), op.worstCase);
          } catch (err) {
            refused.set(i, err);
            return;
          }
          totals.open = round6(totals.open + op.entry.amount);
          changed.set(op.entry.id, op.entry);
          return;
        }
        const before = entries.get(op.id);
        if (!before || !totalsSnap.exists) {
          refused.set(i, new Error("unknown ledger entry"));
          return;
        }
        const after = applyChange(before, op.change, op.actual);
        if (after === before) return;
        const counts = (e: LedgerEntry) => (e.status === "reserved" || e.status === "ambiguous" ? e.amount : 0);
        totals.open = round6(Math.max(totals.open - counts(before) + counts(after), 0));
        totals.settled = round6(totals.settled + (after.status === "settled" ? after.amount : 0));
        entries.set(op.id, after);
        changed.set(op.id, after);
      });
      if (!changed.size) return refused;
      if (!totalsSnap.exists) tx.set(entriesRef.doc(PRE_LEDGER_ENTRY.id), PRE_LEDGER_ENTRY);
      tx.set(totalsRef, totals);
      for (const [id, entry] of changed) tx.set(entriesRef.doc(id), entry);
      return refused;
    });
  }

  private async refs(): Promise<{ db: Firestore; totalsRef: DocumentReference }> {
    const db = this.db ?? (await getFirestore());
    return { db, totalsRef: db.collection("ledger").doc("totals") };
  }
}

function toTotals(doc: TotalsDoc): LedgerTotals {
  return { settled: round6(doc.settled), open: round6(doc.open), committed: round6(doc.settled + doc.open) };
}
