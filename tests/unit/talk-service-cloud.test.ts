import { generateKeyPairSync, sign } from "node:crypto";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLedger } from "../../src/lib/server/sarvam/client";
import { LocalLedger } from "../../src/lib/server/sarvam/ledger-local";
import { handleTalkWorkerRequest, talkWorkerUrl } from "../../src/lib/server/talk/expiry";
import { setTalkParts } from "../../src/lib/server/talk/parts";
import { createTalk, endTalk, joinTalk, putVoice, readState, sendTurn } from "../../src/lib/server/talk/service";
import { getTalkStore, setTalkStore } from "../../src/lib/server/talk/store";
import { CloudTalkStore } from "../../src/lib/server/talk/store-cloud";
import { LocalTalkStore } from "../../src/lib/server/talk/store-local";
import { newToken } from "../../src/lib/server/story/tokens";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

/** Every Cloud Task asked for, as Cloud Tasks would receive it. */
const tasks = vi.hoisted(() => [] as { url: string; audience: string; body: unknown; scheduleTime?: { seconds: number } }[]);
vi.mock("@google-cloud/tasks", () => ({
  CloudTasksClient: class {
    queuePath(...parts: string[]) {
      return parts.join("/");
    }
    async createTask({ task }: { task: { httpRequest: { url: string; body: string; oidcToken: { audience: string } }; scheduleTime?: { seconds: number } } }) {
      const { url, body, oidcToken } = task.httpRequest;
      tasks.push({ url, audience: oidcToken.audience, body: JSON.parse(Buffer.from(body, "base64").toString()), scheduleTime: task.scheduleTime });
      return [{}];
    }
  },
}));

/** Just enough Firestore and Cloud Storage for the talk store: documents with transactions, and objects by prefix. */
const cloud = vi.hoisted(() => {
  const docs = new Map<string, unknown>();
  const reads = { count: 0 };
  const objects = new Map<string, { bytes: Buffer; contentType: string }>();
  const clone = <T>(v: T): T => structuredClone(v);
  const doc = (p: string) => ({
    path: p,
    async create(data: unknown) {
      if (docs.has(p)) throw new Error("already exists");
      docs.set(p, clone(data));
    },
    async get() {
      reads.count++;
      const data = docs.get(p);
      return { exists: data !== undefined, data: () => clone(data) };
    },
    async delete() {
      docs.delete(p);
    },
  });
  const firestore = {
    collection: (name: string) => ({ doc: (id: string) => doc(`${name}/${id}`) }),
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const writes = new Map<string, unknown>();
      const result = await fn({ get: (ref: { get(): unknown }) => ref.get(), set: (ref: { path: string }, data: unknown) => writes.set(ref.path, data) });
      for (const [p, data] of writes) docs.set(p, clone(data));
      return result;
    },
  };
  const bucket = {
    file: (name: string) => ({
      async save(bytes: Buffer, options: { contentType: string }) {
        objects.set(name, { bytes, contentType: options.contentType });
      },
      async download() {
        const o = objects.get(name);
        if (!o) throw Object.assign(new Error("No such object"), { code: 404 });
        return [o.bytes];
      },
      async getMetadata() {
        return [{ contentType: objects.get(name)?.contentType }];
      },
      async delete() {
        objects.delete(name);
      },
    }),
    async deleteFiles({ prefix }: { prefix: string }) {
      for (const k of [...objects.keys()]) if (k.startsWith(prefix)) objects.delete(k);
    },
  };
  return { docs, reads, objects, firestore, storage: { bucket: () => bucket } };
});
vi.mock("../../src/lib/server/cloud", () => ({ getFirestore: async () => cloud.firestore, getStorage: async () => cloud.storage }));

const WORKER_URL = "https://tiffin.test/api/worker/story";
const SENDER = "tiffin-tasks@project.iam.gserviceaccount.com";
const elder = { te: "అమ్మమ్మ", roman: "Ammamma" };
const free = async () => {};

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
function identity(audience: string): string {
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: audience, email: SENDER, email_verified: true, iat: now - 5, exp: now + 600 })).toString("base64url");
  return `Bearer ${h}.${p}.${sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url")}`;
}

/** The request Cloud Tasks makes for a task: to its url, with a token for its audience. */
const deliver = (task: (typeof tasks)[number], authorization = identity(task.audience)) =>
  handleTalkWorkerRequest(new Request(task.url, { method: "POST", headers: { "content-type": "application/json", authorization }, body: JSON.stringify(task.body) }));

beforeEach(() => {
  const dir = useTempData({
    STORE: "cloud", WORKER_URL, TASKS_SERVICE_ACCOUNT: SENDER, GOOGLE_CLOUD_PROJECT: "p", TASKS_LOCATION: "l", TASKS_QUEUE: "q", STORAGE_BUCKET: "b",
  });
  setLedger(new LocalLedger(path.join(dir, "ledger.json")));
  tasks.length = 0;
  cloud.docs.clear();
  cloud.objects.clear();
  setTalkStore(undefined);
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ keys: [jwk] })));
  setTalkParts({
    carry: async () => ({
      kind: "ready",
      heard: { lang: "en-IN", text: "Have you eaten?", roman: null },
      said: { lang: "te-IN", text: "భోజనం చేశారా?", roman: "Bhojanam chesaaraa?" },
      own: false,
      backEn: "Did you eat?",
      spoken: { bytes: silentWav(2), durationMs: 2000, envelope: { fps: 25, values: [0.3] } },
      question: Promise.resolve(null),
    }),
    makeLine: (side) => ({ words: { lang: side === "young" ? "en-IN" : "te-IN", text: `line for ${side}`, roman: null }, mustHear: ["a", "b"] }),
    checkVoice: async () => ({ ok: true }),
    readLine: async () => silentWav(3),
    answerAlone: async () => null,
    voiceSample: (b) => b,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setTalkParts(undefined);
  setTalkStore(undefined);
  setLedger(undefined);
});

describe("removal after two hours, through Cloud Tasks", () => {
  it("schedules one task to the talk worker, with the audience the worker checks", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    expect(talkWorkerUrl()).toBe("https://tiffin.test/api/worker/talk");
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ url: "https://tiffin.test/api/worker/talk", audience: WORKER_URL, body: { talkId: t.talkId } });
    const inSeconds = tasks[0]!.scheduleTime!.seconds - Date.now() / 1000;
    expect(inSeconds).toBeGreaterThan(2 * 3600);
    expect(inSeconds).toBeLessThan(2 * 3600 + 30);
  });

  it("accepts the task's own token, and refuses none or one for another audience", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const task = tasks[0]!;
    expect((await deliver(task, "")).status).toBe(401);
    expect((await deliver(task, identity("https://tiffin.test/api/worker/talk"))).status).toBe(401);
    // Before its time (clocks can disagree): nothing removed, and it looks again later.
    const early = await deliver(task);
    expect(early.status).toBe(200);
    expect(await early.json()).toEqual({ result: "later" });
    expect(tasks).toHaveLength(2);
    expect(await getTalkStore().get(t.talkId)).not.toBeNull();
  });

  it("removes an expired talk with every file, and a repeated task is harmless", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    await putVoice(t.talkId, t.youngToken, silentWav(8), free);
    expect([...cloud.objects.keys()].some((k) => k.startsWith(`talks/${t.talkId}/voice-young-`))).toBe(true);
    await getTalkStore().update(t.talkId, (r) => ({ ...r, expiresAt: new Date(Date.now() - 1000).toISOString() }));
    const done = await deliver(tasks[0]!);
    expect(await done.json()).toEqual({ result: "removed" });
    expect(cloud.docs.size).toBe(0);
    expect(cloud.objects.size).toBe(0);
    expect(await (await deliver(tasks[0]!)).json()).toEqual({ result: "gone" });
  });

  it("does not exist outside cloud mode", async () => {
    await createTalk({ mode: "together", young: "Ravi", elder });
    process.env.STORE = "local";
    setTalkStore(new LocalTalkStore());
    expect((await deliver(tasks[0]!)).status).toBe(404);
  });
});

describe("cloud store", () => {
  it("runs a whole talk: one document, files under talks/<id>/, and nothing left after the end", async () => {
    expect(getTalkStore()).toBeInstanceOf(CloudTalkStore);
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const elderToken = newToken();
    await joinTalk(t.talkId, t.inviteToken, elderToken);
    await putVoice(t.talkId, t.youngToken, silentWav(8), free);
    await putVoice(t.talkId, elderToken, silentWav(8), free);
    const turn = await sendTurn(t.talkId, t.youngToken, "key-cloud-1", { bytes: silentWav(3), durationMs: 3000 }, free);
    expect(turn).toMatchObject({ status: "ready", backEn: "Did you eat?" });
    const state = (await readState(t.talkId, elderToken, null))!;
    expect(state.turns[0]).toMatchObject({ status: "ready", backEn: null });
    expect([...cloud.docs.keys()]).toEqual([`talks/${t.talkId}`]);
    expect([...cloud.objects.keys()].every((k) => k.startsWith(`talks/${t.talkId}/`))).toBe(true);
    expect(cloud.objects.size).toBe(4);
    await endTalk(t.talkId, t.youngToken);
    expect(cloud.docs.size).toBe(0);
    expect(cloud.objects.size).toBe(0);
  });

  it("costs one read per poll, and a 204 when nothing changed", async () => {
    const t = await createTalk({ mode: "together", young: "Ravi", elder });
    const first = (await readState(t.talkId, t.youngToken, null))!;
    cloud.reads.count = 0;
    expect(await readState(t.talkId, t.youngToken, first.rev)).toBeNull();
    expect(cloud.reads.count).toBe(1);
  });

  it("refuses ids and names that are not plain", async () => {
    const store = new CloudTalkStore();
    await expect(store.get("../stories/x")).rejects.toThrow("bad talk id");
    await expect(store.getFile("abcdefgh1234", "../x")).rejects.toThrow("bad file name");
    expect(await store.update("abcdefgh1234", (r) => r)).toBeNull();
  });
});
