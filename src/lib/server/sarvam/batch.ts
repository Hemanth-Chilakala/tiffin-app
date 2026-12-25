import { z } from "zod";
import { config } from "../config";
import { sleep } from "../lock";
import { AppError } from "../errors";
import { getLedger, paidCallOpen, SarvamError } from "./client";
import { sttCost } from "./pricing";
import { extension, Word } from "./stt";

/**
 * Saaras v4 batch jobs, for recordings longer than 30 s, with word timestamps.
 * The job's audio is billed; the calls that upload, start, poll and download are not.
 * Its price is reserved before the job is created and settled once its result is downloaded.
 */
export interface BatchJob {
  jobId: string;
  reservationId: string;
}

const InitResponse = z.object({ job_id: z.string() });
const UploadResponse = z.object({
  upload_urls: z.record(z.string(), z.object({ file_url: z.string() })),
  storage_container_type: z.string(),
});
const StatusResponse = z.object({
  job_state: z.enum(["Accepted", "Pending", "Running", "Completed", "Failed"]),
  error_message: z.string().optional(),
  job_details: z
    .array(
      z.object({
        outputs: z.array(z.object({ file_name: z.string() })).optional(),
        state: z.string().optional(),
        error_message: z.string().nullable().optional(),
      }),
    )
    .optional(),
});
const DownloadResponse = z.object({ download_urls: z.record(z.string(), z.object({ file_url: z.string() })) });
const BatchOutput = z.object({ transcript: z.string(), words: z.array(Word).optional() });

export type BatchState = z.infer<typeof StatusResponse>["job_state"];

/**
 * Reserves the whole recording, then creates the job and returns its id at once, so the caller can
 * store it before uploading or waiting. The reservation stays open until `finishBatch` or `abandonBatch`.
 */
export async function createBatchJob(durationMs: number): Promise<BatchJob> {
  const { result, reservationId } = await paidCallOpen({
    kind: "stt_batch",
    worstCase: sttCost(durationMs / 1000),
    path: "/speech-to-text/job/v1",
    contentType: "application/json",
    timeoutMs: 20_000,
    body: () =>
      JSON.stringify({
        job_parameters: { model: "saaras:v4", mode: "transcribe", language_code: "te-IN", timestamp_granularity: "word" },
      }),
    parse: (json) => InitResponse.parse(json),
    cost: () => sttCost(durationMs / 1000),
  });
  return { jobId: result.job_id, reservationId };
}

export async function uploadBatchAudio(jobId: string, audio: Uint8Array, mime: string): Promise<void> {
  const name = `story.${extension(mime)}`;
  const urls = UploadResponse.parse(await freeCall(`/speech-to-text/job/v1/upload-files`, { job_id: jobId, files: [name] }));
  const target = urls.upload_urls[name]?.file_url;
  if (!target) throw new AppError("upstream", "The speech service did not accept the recording.");
  const headers: Record<string, string> = { "content-type": mime };
  if (urls.storage_container_type.startsWith("Azure")) headers["x-ms-blob-type"] = "BlockBlob";
  const put = await fetch(target, { method: "PUT", headers, body: audio as Uint8Array<ArrayBuffer>, signal: AbortSignal.timeout(60_000) });
  if (!put.ok) throw new SarvamError(put.status, "upload_failed");
}

export async function startBatchJob(jobId: string): Promise<void> {
  await freeCall(`/speech-to-text/job/v1/${encodeURIComponent(jobId)}/start`, undefined);
}

export async function batchStatus(jobId: string): Promise<z.infer<typeof StatusResponse>> {
  return StatusResponse.parse(await freeCall(`/speech-to-text/job/v1/${encodeURIComponent(jobId)}/status`, undefined, "GET"));
}

/** Downloads the result of a completed job and settles its reservation. */
export async function finishBatch(job: BatchJob, durationMs: number): Promise<{ text: string; words: Word[] }> {
  const status = await batchStatus(job.jobId);
  if (status.job_state !== "Completed") throw new Error(`batch job is ${status.job_state}`);
  const file = status.job_details?.[0]?.outputs?.[0]?.file_name;
  if (!file) {
    await getLedger().release(job.reservationId);
    throw new AppError("upstream", "The speech service returned no transcript.");
  }
  const links = DownloadResponse.parse(await freeCall(`/speech-to-text/job/v1/download-files`, { job_id: job.jobId, files: [file] }));
  const url = links.download_urls[file]?.file_url;
  if (!url) throw new AppError("upstream", "The speech service returned no transcript.");
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new SarvamError(res.status, "download_failed");
  const output = BatchOutput.parse(await res.json());
  await getLedger().settle(job.reservationId, sttCost(durationMs / 1000));
  return { text: output.transcript.trim(), words: output.words ?? [] };
}

/** A job that failed on Sarvam's side is not billed. */
export async function abandonBatch(job: BatchJob): Promise<void> {
  await getLedger().release(job.reservationId);
}

/**
 * The calls around a batch job are not billed. A new job takes a few seconds to become visible,
 * and until then Sarvam answers 400 "does not exist", so that answer is retried for a short while too.
 */
async function freeCall(path: string, body: unknown, method: "GET" | "POST" = "POST"): Promise<unknown> {
  const cfg = config();
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(cfg.sarvamBaseUrl + path, {
      method,
      headers: { "api-subscription-key": cfg.sarvamKey, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return res.json();
    const text = await res.text();
    const notVisibleYet = res.status === 400 && /does not exist/i.test(text);
    if ((res.status === 429 || res.status === 503) && attempt < 3) {
      await sleep(500 * attempt);
      continue;
    }
    if (notVisibleYet && attempt < 8) {
      await sleep(1500);
      continue;
    }
    throw new SarvamError(res.status, errorCodeOf(text));
  }
}

function errorCodeOf(text: string): string {
  try {
    const code = (JSON.parse(text) as { error?: { code?: unknown } }).error?.code;
    return typeof code === "string" ? code : "";
  } catch {
    return "";
  }
}
