import { z } from "zod";
import { AskedAlready, ListenResponse, Story } from "@/lib/contracts";
import { audioFromForm, checkContentLength, json, jsonField, toErrorResponse, whileConnected } from "@/lib/server/http";
import { listen } from "@/lib/server/listen";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits, withLiveSlot } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 6 * 1024 * 1024;
const MAX_MS = 30_000;
const Recent = z.array(z.string().max(600)).max(4);

/** POST /api/listen  multipart: audio (at most 30 s), elder (JSON), recent (JSON array, at most 4 English lines), asked (JSON array) */
export async function POST(request: Request): Promise<Response> {
  try {
    checkContentLength(request, MAX_BYTES + 64 * 1024);
    const form = await request.formData();
    const elder = Story.shape.elder.parse(jsonField(form, "elder"));
    const recent = Recent.parse(jsonField(form, "recent") ?? []);
    const asked = AskedAlready.parse(jsonField(form, "asked") ?? []);
    const audio = await audioFromForm(form, MAX_BYTES, MAX_MS);
    await takeLimits(publicLimits("listen", request));
    const response = await whileConnected(request, () => withLiveSlot(() =>
      listen({ audio: audio.bytes, mime: audio.info.mime, durationMs: audio.info.durationMs, elder, recent, asked }),
    ));
    log("listen", {
      ...response.timingsMs,
      audioMs: audio.info.durationMs,
      format: audio.info.format,
      support: response.support.status,
      question: response.question !== null,
    });
    return json(ListenResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "listen");
  }
}
