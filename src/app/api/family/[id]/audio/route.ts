import { audioResponse, toErrorResponse, tokenOf } from "@/lib/server/http";
import { familyAudio } from "@/lib/server/story/family";

export const dynamic = "force-dynamic";

/** GET /api/family/:id/audio  family -> the recording */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await params;
    const file = await familyAudio(id, tokenOf(request));
    return audioResponse(file.bytes, file.mime);
  } catch (err) {
    return toErrorResponse(err, "family_audio");
  }
}
