import { TalkVoiceResponse } from "@/lib/contracts";
import { json, readBody, toErrorResponse, tokenOf } from "@/lib/server/http";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { putVoice } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";

/** 15.5 s of 48 kHz stereo, the most a phone could send for the line. */
const MAX_BYTES = 3_100_000;

type Context = { params: Promise<{ id: string }> };

/** PUT /api/talk/:id/voice  either, body: WAV of the person reading their line -> TalkVoiceResponse */
export async function PUT(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const type = request.headers.get("content-type") ?? "";
    if (!/^audio\/(wav|x-wav|wave)$/.test(type) && type !== "application/octet-stream") {
      return Response.json({ error: { code: "bad_request", message: "Send the recording as WAV." } }, { status: 400 });
    }
    const bytes = await readBody(request, MAX_BYTES);
    // A clip the phone gave up on is not worth checking.
    const response = await putVoice(id, tokenOf(request), bytes, () => takeLimits(publicLimits("talk_voice", request)), request.signal);
    return json(TalkVoiceResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "talk_voice");
  }
}
