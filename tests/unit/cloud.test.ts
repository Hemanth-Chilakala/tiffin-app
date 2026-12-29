import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFirestore, resetCloudClients } from "../../src/lib/server/cloud";
import { paidCall, setLedger } from "../../src/lib/server/sarvam/client";
import { FirestoreLedger } from "../../src/lib/server/sarvam/ledger-firestore";
import { setStore } from "../../src/lib/server/story/store";
import { LocalStoryStore } from "../../src/lib/server/story/store-local";
import { handleWorkerRequest } from "../../src/lib/server/story/worker-http";
import { FakeFirestore } from "./fake-firestore";
import { jsonResponse, useTempData } from "./helpers";

describe("Firestore database name", () => {
  afterEach(() => resetCloudClients());

  it("passes FIRESTORE_DATABASE as the database id, and the default when empty", async () => {
    useTempData({ STORE: "cloud", GOOGLE_CLOUD_PROJECT: "test-project", FIRESTORE_DATABASE: "tiffin" });
    resetCloudClients();
    expect((await getFirestore()).databaseId).toBe("tiffin");
    process.env.FIRESTORE_DATABASE = "";
    resetCloudClients();
    expect((await getFirestore()).databaseId).toBe("(default)");
    // Loading the Google client library alone can take several seconds on a busy machine.
  }, 30_000);
});

describe("POST /api/worker/story checks the Cloud Tasks identity itself", () => {
  const WORKER_URL = "https://tiffin.test/api/worker/story";
  const SENDER = "tiffin-tasks@project.iam.gserviceaccount.com";
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
  const claims = () => ({
    iss: "https://accounts.google.com", aud: WORKER_URL, email: SENDER, email_verified: true,
    iat: Math.floor(Date.now() / 1000) - 5, exp: Math.floor(Date.now() / 1000) + 600,
  });
  const token = (overrides: object = {}, key = privateKey) => {
    const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url");
    const p = Buffer.from(JSON.stringify({ ...claims(), ...overrides })).toString("base64url");
    return `Bearer ${h}.${p}.${sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key).toString("base64url")}`;
  };
  const call = (authorization?: string) =>
    handleWorkerRequest(
      new Request(WORKER_URL, {
        method: "POST",
        headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
        body: JSON.stringify({ storyId: "abcdefgh1234" }),
      }),
    );

  beforeEach(() => {
    useTempData({ STORE: "cloud", WORKER_URL, TASKS_SERVICE_ACCOUNT: SENDER });
    // Stories are read from a local store here, so no test reaches Firestore.
    setStore(new LocalStoryStore());
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ keys: [jwk] })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setStore(undefined);
  });

  it("refuses a request with no token", async () => {
    expect((await call()).status).toBe(401);
  });

  it("refuses a token for another audience", async () => {
    expect((await call(token({ aud: "https://elsewhere.test/api/worker/story" }))).status).toBe(401);
  });

  it("refuses a token from another sender", async () => {
    expect((await call(token({ email: "someone@project.iam.gserviceaccount.com" }))).status).toBe(401);
  });

  it("refuses a token signed with another key", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    expect((await call(token({}, other))).status).toBe(401);
  });

  it("accepts the right token and then looks for the story", async () => {
    const res = await call(token());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ result: "gone" });
  });

  it("does not exist outside cloud mode", async () => {
    process.env.STORE = "local";
    expect((await call(token())).status).toBe(404);
  });
});

describe("Firestore ledger with two instances", () => {
  beforeEach(() => useTempData({ STORE: "cloud" }));
  afterEach(() => {
    vi.unstubAllGlobals();
    setLedger(undefined);
  });

  it("never lets two instances together pass the cap", async () => {
    process.env.SPEND_CAP_CREDITS = "13";
    const db = new FakeFirestore();
    const a = new FirestoreLedger(db.asFirestore());
    const b = new FirestoreLedger(db.asFirestore());
    const attempts = Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b).reserve("race", 0.2).then(() => 1, () => 0));
    const granted = (await Promise.all(attempts)).reduce<number>((n, x) => n + x, 0);
    expect(granted).toBe(15); // 3 credits of room above the 10 already spent, at 0.2 each
    expect(await a.totals()).toEqual({ committed: 13, settled: 10, open: 3 });
    expect(db.retries).toBeGreaterThan(0); // the race really happened
  });

  it("one process never fights itself: side by side calls share transactions, and the cap still holds for each", async () => {
    process.env.SPEND_CAP_CREDITS = "13";
    const db = new FakeFirestore();
    const ledger = new FirestoreLedger(db.asFirestore());
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => ledger.reserve("turn", 0.2)));
    const granted = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    expect(granted).toHaveLength(15);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "budget" });
    // The same change twice, and one for an entry that does not exist, beside good ones.
    const changes = await Promise.allSettled([...granted.slice(0, 10).map((r) => ledger.settle(r.id, 0.1)), ledger.settle(granted[0]!.id, 5), ledger.release(granted[10]!.id), ledger.settle("nobody", 1)]);
    expect(changes.map((c) => c.status === "fulfilled")).toEqual([...Array(12).fill(true), false]);
    expect(await ledger.totals()).toEqual({ committed: 11.8, settled: 11, open: 0.8 });
    expect(db.retries).toBe(0);
    expect(db.commits).toBeLessThan(8);
  });

  it("settles and releases consistently across instances", async () => {
    const db = new FakeFirestore();
    const a = new FirestoreLedger(db.asFirestore());
    const b = new FirestoreLedger(db.asFirestore());
    const [r1, r2] = await Promise.all([a.reserve("x", 1), b.reserve("y", 1)]);
    await Promise.all([b.settle(r1.id, 0.25), a.release(r2.id)]);
    // A second settle from the other instance changes nothing.
    await a.settle(r1.id, 9);
    expect(await b.totals()).toEqual({ committed: 10.25, settled: 10.25, open: 0 });
  });

  it("counts a reservation once when its committed transaction runs again after a lost reply", async () => {
    const db = new FakeFirestore();
    const ledger = new FirestoreLedger(db.asFirestore());
    const original = db.runTransaction.bind(db);
    let lost = true;
    db.runTransaction = async (fn) => {
      const first = await original(fn);
      if (!lost) return first;
      lost = false;
      return original(fn);
    };
    const r = await ledger.reserve("x", 1);
    expect(await ledger.totals()).toEqual({ committed: 11, settled: 10, open: 1 });
    await ledger.settle(r.id, 0.2);
    expect(await ledger.totals()).toEqual({ committed: 10.2, settled: 10.2, open: 0 });
  });

  it("makes the paid request only outside a transaction", async () => {
    const db = new FakeFirestore();
    setLedger(new FirestoreLedger(db.asFirestore()));
    const fetch = vi.fn(async () => {
      expect(db.open).toBe(0);
      return jsonResponse({ ok: true });
    });
    vi.stubGlobal("fetch", fetch);
    await paidCall({
      kind: "test", worstCase: 0.5, path: "/x", timeoutMs: 1000, body: () => "{}",
      parse: (j) => j, cost: () => 0.1,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(db.commits).toBe(2); // one to reserve, one to settle
  });
});
