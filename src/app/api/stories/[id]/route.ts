import { Story } from "@/lib/contracts";
import { json, toErrorResponse, tokenOf } from "@/lib/server/http";
import { deleteStory, readStory } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** GET /api/stories/:id  owner -> Story */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    return json(Story.parse(await readStory(id, tokenOf(request))));
  } catch (err) {
    return toErrorResponse(err, "story_read");
  }
}

/** DELETE /api/stories/:id  owner -> 204, removes the audio and everything derived from it */
export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    await deleteStory(id, tokenOf(request));
    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "story_delete");
  }
}
