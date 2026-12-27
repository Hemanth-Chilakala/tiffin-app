import { audioResponse, toErrorResponse, tokenOf } from "@/lib/server/http";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { lineAudio } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** GET /api/talk/:id/line  either -> WAV, the consent line read aloud slowly */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    return audioResponse(await lineAudio(id, tokenOf(request), () => takeLimits(publicLimits("talk_line", request))), "audio/wav");
  } catch (err) {
    return toErrorResponse(err, "talk_line");
  }
}
