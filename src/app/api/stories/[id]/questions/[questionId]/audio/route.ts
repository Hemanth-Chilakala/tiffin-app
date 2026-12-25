import { audioResponse, toErrorResponse, tokenOf } from "@/lib/server/http";
import { questionAudio } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

/** GET /api/stories/:id/questions/:questionId/audio  owner -> slow reading of the question */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; questionId: string }> },
): Promise<Response> {
  try {
    const { id, questionId } = await params;
    const file = await questionAudio(id, questionId, tokenOf(request));
    return audioResponse(file.bytes, file.mime);
  } catch (err) {
    return toErrorResponse(err, "question_audio");
  }
}
