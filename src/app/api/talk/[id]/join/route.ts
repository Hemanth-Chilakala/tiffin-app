import { TalkInvite, TalkJoinRequest } from "@/lib/contracts";
import { json, readBody, toErrorResponse, tokenOf } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { joinTalk, readInvite } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** GET /api/talk/:id/join  invite -> TalkInvite. Opening the page changes nothing. A spent invite: conflict, without names. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    return json(TalkInvite.parse(await readInvite(id, tokenOf(request))));
  } catch (err) {
    return toErrorResponse(err, "talk_invite");
  }
}

/** POST /api/talk/:id/join  invite, TalkJoinRequest -> 204. The first token wins; the same one again is 204; another is conflict. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    const body = TalkJoinRequest.parse(JSON.parse(new TextDecoder().decode(await readBody(request, 1024))));
    await joinTalk(id, tokenOf(request), body.elderToken);
    log("talk_joined", {});
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err, "talk_join");
  }
}
