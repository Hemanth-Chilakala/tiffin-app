import { z } from "zod";
import { Phrase, PracticeResponse } from "@/lib/contracts";
import { demoQuestion } from "@/lib/server/demo";
import { AppError } from "@/lib/server/errors";
import { audioFromForm, checkContentLength, json, jsonField, toErrorResponse, whileConnected } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { practice } from "@/lib/server/practice";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_MS = 15_000;

/** POST /api/practice  multipart: audio (at most 15 s), target (Phrase as JSON) or demoQuestionId */
export async function POST(request: Request): Promise<Response> {
  try {
    checkContentLength(request, MAX_BYTES + 64 * 1024);
    const form = await request.formData();
    const demoId = form.get("demoQuestionId");
    let target: Phrase | null;
    if (typeof demoId === "string" && demoId) {
      target = await demoQuestion(z.string().max(100).parse(demoId));
      if (!target) throw new AppError("not_found", "That practice question was not found.");
    } else {
      target = Phrase.parse(jsonField(form, "target"));
      if (target.te.length > 300) throw new AppError("bad_request", "That question is too long to practise.");
    }
    const audio = await audioFromForm(form, MAX_BYTES, MAX_MS);
    await takeLimits(publicLimits("practice", request));
    const started = performance.now();
    const response = await whileConnected(request, () => practice({ audio: audio.bytes, mime: audio.info.mime, durationMs: audio.info.durationMs, target }));
    log("practice", { ms: Math.round(performance.now() - started), verdict: response.verdict, format: audio.info.format, demo: Boolean(demoId) });
    return json(PracticeResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "practice");
  }
}
