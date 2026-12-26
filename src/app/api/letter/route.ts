import { LetterResponse, Story } from "@/lib/contracts";
import { AppError } from "@/lib/server/errors";
import { json, jsonField, toErrorResponse } from "@/lib/server/http";
import { IMAGE_MAX_BYTES, inspectImage } from "@/lib/server/image-info";
import { readLetter } from "@/lib/server/letter";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits, withLiveSlot } from "@/lib/server/rate-limit";
import { SarvamError } from "@/lib/server/sarvam";

export const dynamic = "force-dynamic";

const TOO_LARGE = "That photo is too large. Please use one under 6 MB.";

/** POST /api/letter  multipart: image (JPEG or PNG, at most 6 MB), elder (JSON). Neither the photo nor its text is kept. */
export async function POST(request: Request): Promise<Response> {
  try {
    const length = Number(request.headers.get("content-length"));
    if (Number.isFinite(length) && length > IMAGE_MAX_BYTES + 64 * 1024) throw new AppError("too_large", TOO_LARGE);
    const form = await request.formData();
    const elder = Story.shape.elder.parse(jsonField(form, "elder"));
    const file = form.get("image");
    if (!(file instanceof Blob)) throw new AppError("bad_request", "No photo was sent.");
    if (file.size > IMAGE_MAX_BYTES) throw new AppError("too_large", TOO_LARGE);
    const image = new Uint8Array(await file.arrayBuffer());
    const check = inspectImage(image);
    if (!check.ok) throw new AppError("bad_request", check.reason);
    await takeLimits(publicLimits("letter", request));
    const started = performance.now();
    const response = await withLiveSlot(() => readLetter({ image, info: check.info, elder }));
    log("letter", {
      ms: Math.round(performance.now() - started),
      format: check.info.format,
      kind: response.kind,
      lines: response.lines.length,
      unsureLines: response.lines.filter((l) => l.unsure.length > 0).length,
      englishLines: response.lines.filter((l) => l.en).length,
      question: response.question !== null,
    });
    return json(LetterResponse.parse(response));
  } catch (err) {
    // Document AI answers 400 for a damaged or unreadable file; the shared message speaks of recordings.
    if (err instanceof SarvamError && err.status === 400) {
      return toErrorResponse(new AppError("bad_request", "Tiffin could not read this photo. Please try another one."), "letter");
    }
    return toErrorResponse(err, "letter");
  }
}
