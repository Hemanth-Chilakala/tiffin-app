import { TalkTurn } from "@/lib/contracts";
import { json, readBody, toErrorResponse, tokenOf } from "@/lib/server/http";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { checkTurn, sendTurn } from "@/lib/server/talk/service";
import { AppError } from "@/lib/server/errors";

export const dynamic = "force-dynamic";

/** 20.5 s of 48 kHz stereo, the most a phone could send, and room for the form around it. */
const MAX_BODY = 4_000_000;

type Context = { params: Promise<{ id: string }> };

/**
 * POST /api/talk/:id/turns  either, multipart: audio (WAV, at most 20 s), key -> TalkTurn.
 * Not tied to the connection: if the phone hangs up, the turn is still finished and kept, and sending the same key
 * again returns it.
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const body = await readBody(request, MAX_BODY);
    const form = await new Response(body as Uint8Array<ArrayBuffer>, { headers: { "content-type": request.headers.get("content-type") ?? "" } })
      .formData()
      .catch(() => {
        throw new AppError("bad_request", "Something in the request was not as expected.");
      });
    const audio = form.get("audio");
    if (!(audio instanceof Blob)) throw new AppError("bad_request", "No recording was sent.");
    const { clip, key } = checkTurn(new Uint8Array(await audio.arrayBuffer()), form.get("key"));
    const turn = await sendTurn(id, tokenOf(request), key, clip, () => takeLimits(publicLimits("talk_turn", request)));
    return json(TalkTurn.parse(turn));
  } catch (err) {
    return toErrorResponse(err, "talk_turn");
  }
}
