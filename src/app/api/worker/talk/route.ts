import { handleTalkWorkerRequest } from "@/lib/server/talk/expiry";

export const dynamic = "force-dynamic";

/** POST /api/worker/talk  Cloud Tasks only, with a verified Google identity token: removes a talk whose time is up. */
export async function POST(request: Request): Promise<Response> {
  return handleTalkWorkerRequest(request);
}
