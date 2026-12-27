import { TalkState } from "@/lib/contracts";
import { json, toErrorResponse, tokenOf } from "@/lib/server/http";
import { endTalk, readState } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** GET /api/talk/:id?rev=n  either -> TalkState, or 204 when nothing changed since rev n. Both phones poll this. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const rev = Number(new URL(request.url).searchParams.get("rev") ?? "");
    const state = await readState(id, tokenOf(request), Number.isSafeInteger(rev) && rev >= 0 ? rev : null);
    if (!state) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    return json(TalkState.parse(state));
  } catch (err) {
    return toErrorResponse(err, "talk_read");
  }
}

/** DELETE /api/talk/:id  either -> 204, ends it for both and removes every recording and word */
export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    await endTalk(id, tokenOf(request));
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err, "talk_end");
  }
}
