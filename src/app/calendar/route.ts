import { randomUUID } from "node:crypto";
import { z } from "zod";
import { reminder } from "../../lib/server/calendar";
import { AppError } from "../../lib/server/errors";
import { readBody, toErrorResponse } from "../../lib/server/http";

export const dynamic = "force-dynamic";

const Field = z.string().trim().max(400);
const Name = z.string().trim().max(40);

/**
 * POST /calendar: a weekly reminder to call, as a calendar file. A plain form posts here, because phones open a calendar file from a
 * server but not one made inside the page. Posted, not linked, so the words never sit in an address or a log. Keeps nothing.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") throw new AppError("bad_request", "Open this from Tiffin.");
    const body = (await readBody(request, 8 * 1024)) as Uint8Array<ArrayBuffer>;
    const form = await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData().catch(() => {
      throw new AppError("bad_request", "Open this from Tiffin.");
    });
    const who = Name.parse(form.get("who") ?? "");
    const roman = Field.parse(form.get("roman") ?? "");
    const en = Field.parse(form.get("en") ?? "");
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0] ?? "http";
    const origin = `${proto}://${request.headers.get("host") ?? "localhost"}`;
    const file = reminder({ who: who || null, say: roman && en ? { roman, en } : null }, origin, new Date(), randomUUID());
    return new Response(file, {
      headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="call-home.ics"', "cache-control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "calendar");
  }
}
