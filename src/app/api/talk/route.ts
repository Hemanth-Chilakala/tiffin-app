import { TalkCreateRequest, TalkCreateResponse } from "@/lib/contracts";
import { json, readBody, toErrorResponse } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { createTalk } from "@/lib/server/talk/service";

export const dynamic = "force-dynamic";


/** POST /api/talk  TalkCreateRequest -> TalkCreateResponse */
export async function POST(request: Request): Promise<Response> {
  try {
    // Read only as far as the limit, whatever the headers claim or leave out. Names are checked by the service.
    const body = TalkCreateRequest.parse(JSON.parse(new TextDecoder().decode(await readBody(request, 8 * 1024))));
    await takeLimits(publicLimits("talk", request));
    const created = await createTalk(body);
    log("talk_created", { mode: body.mode });
    return json(TalkCreateResponse.parse(created), 201);
  } catch (err) {
    return toErrorResponse(err, "talk_create");
  }
}
