import { z } from "zod";
import { config } from "../config";
import { AppError } from "../errors";
import { errorBody, json, toErrorResponse } from "../http";
import { log } from "../log";
import { whileConnected } from "../sarvam/client";
import { verifyTasksToken } from "../story/identity";
import { createCloudTask } from "../story/queue";
import { expired, isTalkId } from "./record";
import { getTalkStore } from "./store";

/** Work running for a talk in this process, stopped at once when the talk ends here. Other instances notice by looking. */
const running = new Map<string, Set<AbortController>>();
const WATCH_EVERY_MS = 1500;
const RETRY_REMOVAL_MS = 60_000;

/** An unknown talk, a wrong or missing token, and a talk that ended or expired all look the same. */
export const gone = () => new AppError("not_found", "This talk has ended, or the link is not valid.");

/**
 * Ends a talk: stops its work here, marks it closed, then removes the record and every file. If the removal is cut
 * short, the closed mark stays, and whoever reads the talk next (a phone, the task again, the local sweep) finishes it.
 */
export async function removeTalk(id: string): Promise<void> {
  for (const c of running.get(id) ?? []) c.abort();
  const store = getTalkStore();
  await store.update(id, (r) => (r.closed ? r : { ...r, closed: true, rev: r.rev + 1 }));
  await store.remove(id);
}

/** The talk worker's address: the story worker's, with this path. WORKER_URL stays the one setting, and the token's audience. */
export function talkWorkerUrl(): string {
  const { workerUrl } = config().cloud;
  return workerUrl ? new URL("/api/worker/talk", workerUrl).href : "";
}

/**
 * Removal at `at`, whatever the phones do. Throws when it cannot be arranged, so no talk is made that would outlive its
 * time. Locally a timer, tried again if it fails; a process stopped before then is covered by the sweep at start.
 */
export async function scheduleRemoval(id: string, at: number): Promise<void> {
  const delayMs = Math.max(0, at - Date.now());
  if (config().store === "cloud") return createCloudTask(talkWorkerUrl(), { talkId: id }, Math.ceil(delayMs / 1000) + 5);
  const attempt = (left: number) =>
    void removeTalk(id).catch(() => {
      log("talk_remove_failed", { left });
      if (left > 0) setTimeout(() => attempt(left - 1), RETRY_REMOVAL_MS).unref();
    });
  setTimeout(() => attempt(5), delayMs + 1000).unref();
}

const Body = z.object({ talkId: z.string().max(64) });

/** POST /api/worker/talk: Cloud Tasks only, checked exactly as the story worker is. Repeating it is harmless. */
export async function handleTalkWorkerRequest(request: Request): Promise<Response> {
  try {
    if (config().store !== "cloud") return errorBody("not_found", "Not found.", 404);
    if (!(await verifyTasksToken(request.headers.get("authorization")))) {
      log("worker_refused", { route: "talk" });
      return errorBody("unauthorised", "Not allowed.", 401);
    }
    const { talkId } = Body.parse(await request.json());
    if (!isTalkId(talkId)) return json({ result: "gone" });
    const record = await getTalkStore().get(talkId);
    if (record && !expired(record)) {
      // Early, if the clocks disagree: look again when it is due.
      await scheduleRemoval(talkId, Date.parse(record.expiresAt));
      return json({ result: "later" });
    }
    // Also when the record is already gone: a removal cut short may have left files. A failure here makes the task retry.
    await removeTalk(talkId);
    log("talk_removed", { by: "task", found: record !== null });
    return json({ result: record ? "removed" : "gone" });
  } catch (err) {
    return toErrorResponse(err, "worker_talk");
  }
}

/**
 * Paid work for one talk. Once stopped, no further paid call starts under it; one already sent is let to finish, as
 * for a phone that hangs up. It stops when the talk ends (here at once, on another instance at the next look), when
 * its time is up, at a deadline, or when closed. A continuation started under it, such as a question still being
 * written, stays under it, so closing the guard also stops work nobody waits for any more.
 */
export interface TalkGuard {
  readonly signal: AbortSignal;
  run<T>(work: () => Promise<T>): Promise<T>;
  /** Stops everything under the guard `ms` from now; returns a function that cancels this deadline. */
  deadline(ms: number): () => void;
  close(): void;
}

/**
 * Registers the guard first and only then makes sure the talk is still there, so an end that comes in between is
 * either seen here or stops the guard: nothing paid can start after it. `also`, a request's signal, stops it too.
 */
export async function guardTalk(id: string, also?: AbortSignal): Promise<TalkGuard> {
  const controller = new AbortController();
  const mine = running.get(id) ?? new Set();
  mine.add(controller);
  running.set(id, mine);
  const timers = new Set<NodeJS.Timeout>();
  const stop = () => controller.abort();
  const watch = setInterval(() => {
    void getTalkStore()
      .get(id)
      .then((r) => {
        if (!r || expired(r)) stop();
      })
      .catch(() => {});
  }, WATCH_EVERY_MS);
  const signal = also ? AbortSignal.any([controller.signal, also]) : controller.signal;
  const close = () => {
    stop();
    clearInterval(watch);
    for (const t of timers) clearTimeout(t);
    mine.delete(controller);
    if (mine.size === 0) running.delete(id);
  };
  const deadline = (ms: number) => {
    const t = setTimeout(stop, ms);
    timers.add(t);
    return () => {
      clearTimeout(t);
      timers.delete(t);
    };
  };
  try {
    const r = await getTalkStore().get(id);
    if (!r || expired(r) || controller.signal.aborted) throw gone();
    deadline(Date.parse(r.expiresAt) - Date.now());
  } catch (err) {
    close();
    throw err;
  }
  return {
    signal,
    // Paid calls look at this signal before each request, as they do for a live request's connection.
    run: (work) => whileConnected(new Request("http://talk.invalid/", { signal }), work),
    deadline,
    close,
  };
}

/** A promise that settles with `fallback` once `ms` pass, for work whose answer stops mattering. */
export function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise.catch(() => fallback), late]).finally(() => clearTimeout(timer));
}
