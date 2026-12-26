import { SayRequestText, SayResponse, Story } from "@/lib/contracts";
import { AppError } from "@/lib/server/errors";
import { audioFromForm, json, jsonField, readBody, toErrorResponse, whileConnected } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits, withLiveSlot } from "@/lib/server/rate-limit";
import { sayYourWay } from "@/lib/server/say";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_MS = 15_000;
/** The family's word for the elder goes into the prompts, so it may only be a word or two. */
const Elder = Story.shape.elder.refine((e) => [...e.te].length <= 40 && e.roman.length <= 40);
const MAX_BODY = MAX_BYTES + 64 * 1024;

/** POST /api/say  multipart: text (at most 200 characters) or audio (at most 15 s), elder (JSON) */
export async function POST(request: Request): Promise<Response> {
  try {
    // Read only as far as the limit, whatever the headers claim or leave out.
    const body = await readBody(request, MAX_BODY);
    const form = await new Response(body as Uint8Array<ArrayBuffer>, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
    const elder = Elder.parse(jsonField(form, "elder"));
    const typed = form.get("text");
    const spoken = form.get("audio") ? await audioFromForm(form, MAX_BYTES, MAX_MS) : null;
    if (!spoken && typeof typed !== "string") throw new AppError("bad_request", "Nothing was said.");
    const text = spoken ? null : SayRequestText.parse(typed);
    await takeLimits(publicLimits("say", request));
    const started = performance.now();
    const audio = spoken && { bytes: spoken.bytes, mime: spoken.info.mime, durationMs: spoken.info.durationMs };
    const response = await whileConnected(request, () => withLiveSlot(() => sayYourWay({ text, audio, elder })));
    log("say", {
      ms: Math.round(performance.now() - started),
      spoken: spoken !== null,
      audioMs: spoken?.info.durationMs ?? null,
      phrase: response.phrase !== null,
      reason: response.reason,
    });
    return json(SayResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "say");
  }
}
