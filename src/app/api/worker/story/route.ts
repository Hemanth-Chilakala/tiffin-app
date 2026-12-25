import { z } from "zod";
import { config } from "@/lib/server/config";
import { errorBody, json, toErrorResponse } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { verifyTasksToken } from "@/lib/server/story/identity";
import { enqueueStory } from "@/lib/server/story/queue";
import { runStory } from "@/lib/server/story/worker";

export const dynamic = "force-dynamic";

const Body = z.object({ storyId: z.string().max(64) });
/** Stays inside the Cloud Run request timeout; a job still running is picked up by a later task. */
const BUDGET_MS = Number(process.env.WORKER_BUDGET_MS) || 4 * 60 * 1000;

/** POST /api/worker/story  Cloud Tasks only, with a verified Google identity token. */
export async function POST(request: Request): Promise<Response> {
  try {
    if (config().store !== "cloud") return errorBody("not_found", "Not found.", 404);
    if (!(await verifyTasksToken(request.headers.get("authorization")))) {
      log("worker_refused", {});
      return errorBody("unauthorised", "Not allowed.", 401);
    }
    const { storyId } = Body.parse(await request.json());
    const result = await runStory(storyId, BUDGET_MS);
    log("worker_run", { result });
    if (result === "pending") await enqueueStory(storyId, 15);
    // Another worker holds the lease: a non-2xx answer makes Cloud Tasks try again later.
    if (result === "busy") return errorBody("conflict", "Already being processed.", 409);
    return json({ result });
  } catch (err) {
    return toErrorResponse(err, "worker");
  }
}
