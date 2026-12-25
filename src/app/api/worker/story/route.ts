import { handleWorkerRequest } from "@/lib/server/story/worker-http";

export const dynamic = "force-dynamic";

/** POST /api/worker/story  Cloud Tasks only, with a verified Google identity token. */
export async function POST(request: Request): Promise<Response> {
  return handleWorkerRequest(request);
}
