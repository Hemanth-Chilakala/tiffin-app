import { CallNextRequest, CallNextResponse } from "@/lib/contracts";
import { next } from "@/lib/server/call";
import { checkContentLength, json, toErrorResponse, whileConnected } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

/** POST /api/call/next: what she just said in English, and one question to ask back. The same work as a real call. */
export async function POST(request: Request): Promise<Response> {
  try {
    checkContentLength(request, 32 * 1024);
    const body = CallNextRequest.parse(await request.json());
    await takeLimits(publicLimits("call_next", request));
    const started = performance.now();
    const response = await whileConnected(request, () => next(body.line, body.recent, body.asked));
    log("call_next", { ms: Math.round(performance.now() - started), support: response.support.status, question: response.question !== null });
    return json(CallNextResponse.parse(response));
  } catch (err) {
    return toErrorResponse(err, "call_next");
  }
}
