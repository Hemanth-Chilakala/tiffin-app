import { StatusResponse } from "@/lib/contracts";
import { json, toErrorResponse } from "@/lib/server/http";
import { liveStatus } from "@/lib/server/status";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return json(StatusResponse.parse(await liveStatus()));
  } catch (err) {
    return toErrorResponse(err, "status");
  }
}
