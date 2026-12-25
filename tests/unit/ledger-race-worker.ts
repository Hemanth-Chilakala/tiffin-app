// Run as a separate process by ledger.test.ts: tries N reservations of 0.2 and prints how many were granted.
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";

const [file, count] = process.argv.slice(2);
const ledger = new LocalLedger(file!);
let granted = 0;
await Promise.all(
  Array.from({ length: Number(count) }, async () => {
    try {
      await ledger.reserve("race", 0.2);
      granted++;
    } catch (err) {
      if ((err as { code?: string }).code !== "budget") throw err;
    }
  }),
);
process.stdout.write(String(granted));
