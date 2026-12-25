import { z } from "zod";
import { config } from "../config";
import { errorBody, json, toErrorResponse } from "../http";
import { log } from "../log";
import { verifyTasksToken } from "./identity";
import { enqueueStory } from "./queue";
import { runStory } from "./worker";

const Body = z.object({ storyId: z.string().max(64) });

/**
 * POST /api/worker/story. The service is public, so this checks the Cloud Tasks identity token itself
 * (signature, audience WORKER_URL, sender TASKS_SERVICE_ACCOUNT) before reading the body or touching a story.
 */
export async function handleWorkerRequest(request: Request): Promise<Response> {
  try {
    if (config().store !== "cloud") return errorBody("not_found", "Not found.", 404);
    if (!(await verifyTasksToken(request.headers.get("authorization")))) {
      log("worker_refused", {});
      return errorBody("unauthorised", "Not allowed.", 401);
    }
    const { storyId } = Body.parse(await request.json());
    // Stays inside the Cloud Run request timeout; a job still running is picked up by a later task.
    const result = await runStory(storyId, Number(process.env.WORKER_BUDGET_MS) || 4 * 60 * 1000);
    log("worker_run", { result });
    if (result === "pending") await enqueueStory(storyId, 15);
    // Another worker holds the lease: a non-2xx answer makes Cloud Tasks try again later.
    if (result === "busy") return errorBody("conflict", "Already being processed.", 409);
    return json({ result });
  } catch (err) {
    return toErrorResponse(err, "worker");
  }
}
