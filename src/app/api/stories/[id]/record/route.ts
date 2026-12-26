import { toErrorResponse, tokenOf } from "@/lib/server/http";
import { authorise } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** GET /api/stories/:id/record  recording link -> 204 while it can still be used, so nobody tells a story to a dead link */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    await authorise(id, tokenOf(request), ["owner", "record"]);
    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "record_check");
  }
}
