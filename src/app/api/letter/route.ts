import { LetterResponse, Story } from "@/lib/contracts";
import { AppError } from "@/lib/server/errors";
import { json, jsonField, readBody, toErrorResponse, whileConnected } from "@/lib/server/http";
import { IMAGE_MAX_BYTES, inspectImage } from "@/lib/server/image-info";
import { readLetter } from "@/lib/server/letter";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits, withLiveSlot } from "@/lib/server/rate-limit";
import { SarvamError } from "@/lib/server/sarvam";

export const dynamic = "force-dynamic";

const TOO_LARGE = "That photo is too large. Please use one under 6 MB.";
/** The photo and a little room for the form around it. */
const MAX_BODY = IMAGE_MAX_BYTES + 64 * 1024;
/** The family's word for the elder goes into the question, so it may only be a word or two. */
const Elder = Story.shape.elder.refine((e) => [...e.te].length <= 40 && e.roman.length <= 40);

/** The form, read only as far as MAX_BODY, whatever the headers claim or leave out. */
async function boundedForm(request: Request): Promise<FormData> {
  const body = await readBody(request, MAX_BODY).catch((err: unknown) => {
    throw err instanceof AppError && err.code === "too_large" ? new AppError("too_large", TOO_LARGE) : err;
  });
  const type = request.headers.get("content-type") ?? "";
  return new Response(body as Uint8Array<ArrayBuffer>, { headers: { "content-type": type } }).formData();
}

/** POST /api/letter  multipart: image (JPEG or PNG, at most 6 MB), elder (JSON). Neither the photo nor its text is kept. */
export async function POST(request: Request): Promise<Response> {
  try {
    const form = await boundedForm(request);
    const elder = Elder.parse(jsonField(form, "elder"));
    const file = form.get("image");
    if (!(file instanceof Blob)) throw new AppError("bad_request", "No photo was sent.");
    if (file.size > IMAGE_MAX_BYTES) throw new AppError("too_large", TOO_LARGE);
    const image = new Uint8Array(await file.arrayBuffer());
    const check = inspectImage(image);
    if (!check.ok) throw new AppError("bad_request", check.reason);
    await takeLimits(publicLimits("letter", request));
    const started = performance.now();
    const response = await whileConnected(request, () => withLiveSlot(() => readLetter({ image, info: check.info, elder })));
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
