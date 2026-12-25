import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "rolldown";
import { describe, expect, it, beforeEach } from "vitest";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { useTempData } from "./helpers";

describe("local spend ledger", () => {
  let dir: string;
  beforeEach(() => {
    dir = useTempData();
  });

  it("starts with the 10 credits spent before the ledger existed", async () => {
    const totals = await new LocalLedger(path.join(dir, "ledger.json")).totals();
    expect(totals).toEqual({ committed: 10, settled: 10, open: 0 });
  });

  it("reserves, then settles to the real cost", async () => {
    const ledger = new LocalLedger(path.join(dir, "ledger.json"));
    const r = await ledger.reserve("stt_rest", 0.245);
    expect((await ledger.totals()).committed).toBeCloseTo(10.245);
    await ledger.settle(r.id, 0.09);
    expect(await ledger.totals()).toEqual({ committed: 10.09, settled: 10.09, open: 0 });
    // Settling twice changes nothing.
    await ledger.settle(r.id, 5);
    expect((await ledger.totals()).committed).toBeCloseTo(10.09);
  });

  it("refuses a reservation that does not fit under the cap", async () => {
    process.env.SPEND_CAP_CREDITS = "11";
    const ledger = new LocalLedger(path.join(dir, "ledger.json"));
    await ledger.reserve("a", 0.6);
    await expect(ledger.reserve("b", 0.6)).rejects.toMatchObject({ code: "budget" });
    await ledger.reserve("c", 0.4);
    expect((await ledger.totals()).committed).toBeCloseTo(11);
  });

  it("refuses everything while the kill switch is on", async () => {
    process.env.SPEND_KILL_SWITCH = "true";
    const ledger = new LocalLedger(path.join(dir, "ledger.json"));
    await expect(ledger.reserve("a", 0.01)).rejects.toMatchObject({ code: "paused" });
  });

  it("keeps an ambiguous reservation counted, even if released later", async () => {
    const ledger = new LocalLedger(path.join(dir, "ledger.json"));
    const r = await ledger.reserve("a", 1);
    await ledger.markAmbiguous(r.id);
    await ledger.release(r.id);
    expect(await ledger.totals()).toEqual({ committed: 11, settled: 10, open: 1 });
  });

  it("never lets parallel reservations in one process pass the cap", async () => {
    process.env.SPEND_CAP_CREDITS = "12";
    const ledger = new LocalLedger(path.join(dir, "ledger.json"));
    const results = await Promise.allSettled(Array.from({ length: 30 }, () => ledger.reserve("race", 0.1)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(20);
    expect((await ledger.totals()).committed).toBeCloseTo(12);
  });

  it("never lets several processes together pass the cap", async () => {
    const file = path.join(dir, "ledger.json");
    const worker = await bundleWorker();
    const runs = await Promise.all(
      Array.from({ length: 4 }, () => runNode(worker, [file, "10"], { SPEND_CAP_CREDITS: "13", TIFFIN_DATA_DIR: dir })),
    );
    const granted = runs.reduce((n, out) => n + Number(out.trim()), 0);
    expect(granted).toBe(15); // 3 credits of room at 0.2 each, shared by 40 attempts
    const ledger = new LocalLedger(file);
    expect((await ledger.totals()).committed).toBeCloseTo(13);
    expect((await ledger.entries()).length).toBe(16);
  }, 60_000);
});

/** The worker runs as plain JavaScript in separate processes, so it is bundled first. */
async function bundleWorker(): Promise<string> {
  const out = path.join(mkdtempSync(path.join(tmpdir(), "tiffin-race-")), "worker.mjs");
  await build({
    input: path.join(__dirname, "ledger-race-worker.ts"),
    platform: "node",
    write: true,
    output: { file: out, format: "esm" },
    logLevel: "silent",
  });
  return out;
}

function runNode(script: string, args: string[], env: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      env: { ...process.env, ...env },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`))));
  });
}
