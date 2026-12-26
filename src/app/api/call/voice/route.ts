import { CallVoiceRequest, CallVoiceResponse } from "@/lib/contracts";
import { voice } from "@/lib/server/call";
import { checkContentLength, json, toErrorResponse, whileConnected } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

/** POST /api/call/voice: speaks a line from the practice call, and only such a line. */
export async function POST(request: Request): Promise<Response> {
  try {
    checkContentLength(request, 8 * 1024);
    const body = CallVoiceRequest.parse(await request.json());
    await takeLimits(publicLimits("call_voice", request));
    const started = performance.now();
    const response = await whileConnected(request, () => voice(body.line, body.voice));
    log("call_voice", { ms: Math.round(performance.now() - started), voice: body.voice, audioMs: response.durationMs });
    return json(CallVoiceResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "call_voice");
  }
}
