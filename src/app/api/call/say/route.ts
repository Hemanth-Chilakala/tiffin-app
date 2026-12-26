import { z } from "zod";
import { CallLine, CallSayResponse, Ticketed } from "@/lib/contracts";
import { say } from "@/lib/server/call";
import { AppError } from "@/lib/server/errors";
import { audioFromForm, checkContentLength, json, jsonField, toErrorResponse, whileConnected } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits, withLiveSlot } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_MS = 15_000;

/** POST /api/call/say: the grandchild's turn in the practice call, and her answer in Telugu. */
export async function POST(request: Request): Promise<Response> {
  try {
    checkContentLength(request, MAX_BYTES + 64 * 1024);
    const form = await request.formData();
    const history = z.array(CallLine).max(20).parse(jsonField(form, "history") ?? []);
    const suggested = z.string().max(400).nullable().parse(jsonField(form, "suggested") ?? null);
    const last = z.boolean().parse(jsonField(form, "last") ?? false);
    const spoken = form.get("audio") ? await audioFromForm(form, MAX_BYTES, MAX_MS) : null;
    const line = spoken ? null : Ticketed.parse(jsonField(form, "say"));
    if (!spoken && !line) throw new AppError("bad_request", "Nothing was said.");
    await takeLimits(publicLimits("call", request));
    const started = performance.now();
    const audio = spoken && { bytes: spoken.bytes, mime: spoken.info.mime, durationMs: spoken.info.durationMs };
    const response = await whileConnected(request, () => withLiveSlot(() => say({ audio, say: line, history, suggested, last })));
    log("call_say", { ms: Math.round(performance.now() - started), spoken: spoken !== null, answered: response.reply !== null });
    return json(CallSayResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "call_say");
  }
}
