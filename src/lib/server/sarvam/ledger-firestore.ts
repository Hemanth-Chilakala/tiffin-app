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

/**
 * The same ledger in Firestore: running totals in one document, entries beside it.
 * Transactions only read and write the ledger; the paid request always happens outside them.
 */
export class FirestoreLedger implements Ledger {
  constructor(private readonly db?: Firestore) {}

  async reserve(kind: string, worstCase: number): Promise<Reservation> {
    const { db, totalsRef } = await this.refs();
    const entry = newEntry(kind, worstCase);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(totalsRef);
      const totals = snap.exists ? (snap.data() as TotalsDoc) : null;
      const current = totals ?? { settled: PRE_LEDGER_ENTRY.amount, open: 0 };
      checkReservation(toTotals(current), worstCase);
      if (!totals) tx.set(totalsRef.collection("entries").doc(PRE_LEDGER_ENTRY.id), PRE_LEDGER_ENTRY);
      tx.set(totalsRef, { settled: current.settled, open: round6(current.open + entry.amount) });
      tx.set(totalsRef.collection("entries").doc(entry.id), entry);
    });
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

  private async change(id: string, change: "settle" | "release" | "ambiguous", actual?: number): Promise<void> {
    const { db, totalsRef } = await this.refs();
    const entryRef = totalsRef.collection("entries").doc(id);
    await db.runTransaction(async (tx) => {
      const [entrySnap, totalsSnap] = await Promise.all([tx.get(entryRef), tx.get(totalsRef)]);
      if (!entrySnap.exists || !totalsSnap.exists) throw new Error("unknown ledger entry");
      const before = entrySnap.data() as LedgerEntry;
      const after = applyChange(before, change, actual);
      if (after === before) return;
      const totals = totalsSnap.data() as TotalsDoc;
      const wasOpen = before.status === "reserved" || before.status === "ambiguous";
      const isOpen = after.status === "reserved" || after.status === "ambiguous";
      const open = totals.open - (wasOpen ? before.amount : 0) + (isOpen ? after.amount : 0);
      const settled = totals.settled + (after.status === "settled" ? after.amount : 0);
      tx.set(totalsRef, { settled: round6(settled), open: round6(Math.max(open, 0)) });
      tx.set(entryRef, after);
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
