import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { config } from "../config";
import { AppError } from "../errors";
import { sleep } from "../lock";
import { getLedger, paidCallOpen, SarvamError } from "./client";
import { PRICE } from "./pricing";

/**
 * Document AI Parse, for one photographed page. A job is submitted (billed per page once it finishes), polled,
 * and its text blocks fetched as JSON from /results, so no ZIP or outside download link is involved.
 */
export type PageText = "handwritten" | "mixed" | "printed";

export interface PageBlock {
  text: string;
  /** Sarvam's layout tag: "paragraph", "table", "image", "photograph" and so on. */
  tag: string;
}

const Submitted = z.object({ job_id: z.string().min(1).max(200) });
const Status = z.object({ status: z.string() });
const Results = z.object({
  documents: z
    .array(
      z.object({
        error: z.unknown().optional(),
        pages: z
          .array(
            z.object({
              blocks: z
                .array(z.object({ text: z.string().nullish(), layout_tag: z.string().nullish(), reading_order: z.number().nullish() }))
                .default([]),
            }),
          )
          .default([]),
      }),
    )
    .min(1),
});

const DONE = new Set(["completed", "partially_completed"]);
const NOT_DONE = new Set(["failed", "rejected", "cancelled"]);
/** Results of one page are a few kilobytes; anything far bigger is not what was asked for. */
const MAX_RESULT_BYTES = 2 * 1024 * 1024;

export interface ReadPageOptions {
  /** The whole job, from submitting to having the text. */
  deadlineMs?: number;
}

/** One reading of one page in Telugu. Throws AppError or SarvamError when there is no reading. */
export async function readPage(
  image: Uint8Array, mime: "image/jpeg" | "image/png", contentType: PageText, { deadlineMs = 25_000 }: ReadPageOptions = {},
): Promise<PageBlock[]> {
  const until = Date.now() + deadlineMs;
  const price = PRICE.documentPerPage;
  const { result, reservationId } = await paidCallOpen({
    kind: "doc_parse",
    worstCase: price,
    path: "/doc-ai/v1/job/parse",
    timeoutMs: 15_000,
    body: () => {
      const form = new FormData();
      form.append("file", new Blob([image as Uint8Array<ArrayBuffer>], { type: mime }), mime === "image/png" ? "page.png" : "page.jpg");
      form.append("language", "te-IN");
      form.append("output_format", "json");
      form.append("content_type", contentType);
      return form;
    },
    parse: (json) => Submitted.parse(json),
    cost: () => price,
  });
  const job = encodeURIComponent(result.job_id);
  const ledger = getLedger();

  let state = "";
  for (let wait = 500; ; wait = Math.min(wait + 250, 1500)) {
    if (Date.now() + wait > until) {
      // It may still finish and be billed.
      await ledger.markAmbiguous(reservationId);
      throw new AppError("upstream", "Reading the photo took too long. Please try again.");
    }
    await sleep(wait);
    try {
      state = Status.parse(await freeGet(`/doc-ai/v1/job/${job}/status`, until)).status.toLowerCase();
    } catch (err) {
      // A missed poll is no answer; the next one may work.
      if (err instanceof SarvamError && ![429, 500, 502, 503, 504].includes(err.status)) {
        await ledger.markAmbiguous(reservationId);
        throw err;
      }
      continue;
    }
    if (DONE.has(state) || NOT_DONE.has(state)) break;
  }

  if (state === "rejected") {
    await ledger.release(reservationId);
    throw new AppError("bad_request", "Tiffin could not read this photo. Please try another one.");
  }
  // A failed page may still have been billed, so it is counted, which is the safe direction.
  await ledger.settle(reservationId, price);
  if (state !== "completed" && state !== "partially_completed") {
    throw new AppError("bad_request", "Tiffin could not read this photo. Please try another one.");
  }

  const results = Results.parse(await freeGet(`/doc-ai/v1/job/${job}/results`, until));
  const doc = results.documents[0]!;
  if (doc.error) throw new AppError("bad_request", "Tiffin could not read this photo. Please try another one.");
  return doc.pages
    .flatMap((p) => [...p.blocks].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)))
    .map((b) => ({ text: (b.text ?? "").trim(), tag: (b.layout_tag ?? "").toLowerCase() }))
    .filter((b) => b.text.length > 0);
}

/** Status and results are not billed. /results is gzip-compressed even when it says nothing about it. */
async function freeGet(path: string, until: number): Promise<unknown> {
  const cfg = config();
  const res = await fetch(cfg.sarvamBaseUrl + path, {
    headers: { "api-subscription-key": cfg.sarvamKey, "accept-encoding": "gzip" },
    signal: AbortSignal.timeout(Math.max(1000, Math.min(8000, until - Date.now()))),
  });
  if (!res.ok) throw new SarvamError(res.status, "");
  const bytes = await readBounded(res, MAX_RESULT_BYTES);
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b
    ? gunzipSync(bytes, { maxOutputLength: 8 * MAX_RESULT_BYTES }).toString("utf8")
    : Buffer.from(bytes).toString("utf8");
  return JSON.parse(text);
}

async function readBounded(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError("upstream", "Reading the photo gave an unexpected answer.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
