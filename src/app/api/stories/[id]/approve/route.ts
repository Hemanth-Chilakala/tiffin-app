import { toErrorResponse, tokenOf } from "@/lib/server/http";
import { approve } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

/** POST /api/stories/:id/approve  owner | record -> 202. Processing starts only here. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await params;
    await approve(id, tokenOf(request));
    return new Response(null, { status: 202 });
  } catch (err) {
    return toErrorResponse(err, "story_approve");
  }
}
