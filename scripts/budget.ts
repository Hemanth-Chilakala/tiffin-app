import { LocalLedger } from "../src/lib/server/sarvam/ledger-local";
import { round6 } from "../src/lib/server/sarvam/ledger";
import { config } from "../src/lib/server/config";

/**
 * A script's own allowance on top of the app-wide cap. Counts every entry recorded under SPEND_ACTOR or one of its runs ("eval:..."),
 * including open and ambiguous reservations, and refuses to start work that could cross the allowance.
 */
export async function actorSpent(): Promise<number> {
  const cfg = config();
  if (cfg.store !== "local") throw new Error("Scripts spend through the local ledger only; run with STORE=local.");
  const entries = await new LocalLedger().entries();
  let sum = 0;
  for (const e of entries) if ((e.actor === cfg.actor || e.actor.startsWith(`${cfg.actor}:`)) && e.status !== "released") sum += e.amount;
  return round6(sum);
}

export async function assertAllowance(allowance: number, estimate: number): Promise<number> {
  const actor = config().actor;
  if (actor === "app") throw new Error("Set SPEND_ACTOR to your letter so spending is attributed.");
  const spent = await actorSpent();
  console.log(`Allowance for ${actor}: ${allowance} credits. Spent so far: ${spent.toFixed(4)}. This run, at most: ${estimate.toFixed(4)}.`);
  if (spent + estimate > allowance) throw new Error(`Refusing: this run could take ${actor} past ${allowance} credits.`);
  return spent;
}
