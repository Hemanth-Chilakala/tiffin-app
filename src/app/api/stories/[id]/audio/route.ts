import { audioResponse, readBody, toErrorResponse, tokenOf } from "@/lib/server/http";
import { getAudio, putAudio, STORY_MAX_BYTES } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** PUT /api/stories/:id/audio  owner | record -> 204. The body is the recording, at most 3 minutes. */
export async function PUT(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const type = request.headers.get("content-type") ?? "";
    if (!/^(audio|video)\//.test(type) && type !== "application/octet-stream") {
      return Response.json({ error: { code: "bad_request", message: "Send the recording as audio." } }, { status: 400 });
    }
    await putAudio(id, tokenOf(request), await readBody(request, STORY_MAX_BYTES));
    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "story_audio_put");
  }
}

/** GET /api/stories/:id/audio  owner | record -> the recording */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const file = await getAudio(id, tokenOf(request));
    return audioResponse(file.bytes, file.mime);
  } catch (err) {
    return toErrorResponse(err, "story_audio_get");
  }
}
