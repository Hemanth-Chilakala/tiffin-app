import { config } from "../config";
import { log } from "../log";
import { runStory } from "./worker";

const LOCAL_BUDGET_MS = 15 * 60 * 1000;
const running = new Set<string>();

/**
 * Starts processing. Locally the worker runs in this process; in the cloud a Cloud Task calls
 * POST /api/worker/story with an identity token. `delaySeconds` lets a waiting job be checked again later.
 */
export async function enqueueStory(storyId: string, delaySeconds = 0): Promise<void> {
  if (config().store === "cloud") return enqueueCloudTask(storyId, delaySeconds);
  if (running.has(storyId)) return;
  running.add(storyId);
  setTimeout(() => {
    void runStory(storyId, LOCAL_BUDGET_MS)
      .then((result) => {
        log("story_run", { result });
        if (result === "pending" || result === "busy") setTimeout(() => void enqueueStory(storyId), 5000);
      })
      .catch((err: unknown) => log("story_run_failed", { error: err instanceof Error ? err.name : "unknown" }))
      .finally(() => running.delete(storyId));
  }, delaySeconds * 1000);
}

async function enqueueCloudTask(storyId: string, delaySeconds: number): Promise<void> {
  await createCloudTask(config().cloud.workerUrl, { storyId }, delaySeconds);
}

/**
 * One Cloud Task posting `body` to `url`. Its identity token is always for the audience WORKER_URL, the one
 * `verifyTasksToken` accepts, whichever worker route it goes to.
 */
export async function createCloudTask(url: string, body: object, delaySeconds: number): Promise<void> {
  const { project, tasksLocation, tasksQueue, workerUrl, tasksServiceAccount } = config().cloud;
  if (!project || !tasksLocation || !tasksQueue || !workerUrl || !tasksServiceAccount || !url) {
    throw new Error("Cloud Tasks is not configured");
  }
  const { CloudTasksClient } = await import("@google-cloud/tasks");
  const client = new CloudTasksClient();
  await client.createTask({
    parent: client.queuePath(project, tasksLocation, tasksQueue),
    task: {
      httpRequest: {
        httpMethod: "POST",
        url,
        headers: { "content-type": "application/json" },
        body: Buffer.from(JSON.stringify(body)).toString("base64"),
        oidcToken: { serviceAccountEmail: tasksServiceAccount, audience: workerUrl },
      },
      ...(delaySeconds > 0 ? { scheduleTime: { seconds: Math.floor(Date.now() / 1000) + delaySeconds } } : {}),
    },
  });
}
