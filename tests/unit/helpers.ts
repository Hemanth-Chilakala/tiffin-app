import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Points the app at a fresh data folder and a fake key, so no test touches .data/ or the network. */
export function useTempData(env: Record<string, string> = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), "tiffin-test-"));
  Object.assign(process.env, {
    TIFFIN_DATA_DIR: dir,
    SARVAM_API_KEY: "test-key",
    SARVAM_BASE_URL: "https://sarvam.test",
    STORE: "local",
    SPEND_CAP_CREDITS: "50",
    SPEND_KILL_SWITCH: "false",
    ...env,
  });
  return dir;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
