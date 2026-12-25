import type { StatusResponse } from "../contracts";
import { config } from "./config";
import { liveBusy } from "./rate-limit";
import { getLedger } from "./sarvam";
import { sttCost } from "./sarvam/pricing";

/** Enough room for one listen at its worst: 30 s of speech, one chat, Prism and a transliteration. */
const ONE_LISTEN_WORST = sttCost(30) + 0.1;

export async function liveStatus(): Promise<StatusResponse> {
  if (config().killSwitch) return { live: false, reason: "paused" };
  const totals = await getLedger().totals();
  if (totals.committed + ONE_LISTEN_WORST > config().capCredits) return { live: false, reason: "budget" };
  if (liveBusy()) return { live: false, reason: "busy" };
  return { live: true, reason: "ok" };
}
