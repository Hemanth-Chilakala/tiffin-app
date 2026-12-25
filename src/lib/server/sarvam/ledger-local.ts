import { promises as fs } from "node:fs";
import path from "node:path";
import { config } from "../config";
import { withFileLock, writeFileAtomic } from "../lock";
import {
  applyChange, checkReservation, newEntry, PRE_LEDGER_ENTRY, totalsOf,
  type Ledger, type LedgerEntry, type LedgerTotals, type Reservation,
} from "./ledger";

interface LedgerFile {
  version: 1;
  entries: LedgerEntry[];
}

/**
 * The ledger as one JSON file in .data/, shared by the app and the evaluation scripts.
 * Every change happens under a lock file, so several processes can write safely.
 */
export class LocalLedger implements Ledger {
  constructor(private readonly file = path.join(config().dataDir, "ledger.json")) {}

  async reserve(kind: string, worstCase: number): Promise<Reservation> {
    return this.update((data) => {
      checkReservation(totalsOf(data.entries), worstCase);
      const entry = newEntry(kind, worstCase);
      data.entries.push(entry);
      return { id: entry.id, amount: entry.amount };
    });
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
    return totalsOf((await this.read()).entries);
  }

  async entries(): Promise<LedgerEntry[]> {
    return (await this.read()).entries;
  }

  private change(id: string, change: "settle" | "release" | "ambiguous", actual?: number): Promise<void> {
    return this.update((data) => {
      const index = data.entries.findIndex((e) => e.id === id);
      const entry = data.entries[index];
      if (!entry) throw new Error("unknown ledger entry");
      data.entries[index] = applyChange(entry, change, actual);
    });
  }

  private update<T>(fn: (data: LedgerFile) => T): Promise<T> {
    return withFileLock(this.file, async () => {
      const data = await this.read();
      const result = fn(data);
      await writeFileAtomic(this.file, JSON.stringify(data, null, 1));
      return result;
    });
  }

  private async read(): Promise<LedgerFile> {
    let text: string;
    try {
      text = await fs.readFile(this.file, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, entries: [{ ...PRE_LEDGER_ENTRY }] };
      throw err;
    }
    // A damaged ledger must stop spending, not reset it to zero.
    const data = JSON.parse(text) as LedgerFile;
    if (data.version !== 1 || !Array.isArray(data.entries)) throw new Error("ledger file is not readable");
    return data;
  }
}
