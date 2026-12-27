import { audioResponse, toErrorResponse, tokenOf } from "@/lib/server/http";
import { turnAudio } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; turnId: string }> };

/** GET /api/talk/:id/turns/:turnId/audio?kind=voice|original  either -> WAV. Only turns that were carried across have any. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id, turnId } = await params;
    const kind = new URL(request.url).searchParams.get("kind") === "original" ? "original" : "voice";
    const file = await turnAudio(id, tokenOf(request), turnId, kind);
    return audioResponse(file.bytes, file.mime);
  } catch (err) {
    return toErrorResponse(err, "talk_turn_audio");
  }
}
