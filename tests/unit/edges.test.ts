import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inspectAudio } from "../../src/lib/server/audio-info";
import { takeLimits, visitorId } from "../../src/lib/server/rate-limit";
import { verifyTasksToken } from "../../src/lib/server/story/identity";
import { hashToken, isInvited, matchesHash, roleFor } from "../../src/lib/server/story/tokens";
import { silentWav } from "./fake-sarvam";
import { jsonResponse, useTempData } from "./helpers";

describe("tokens", () => {
  beforeEach(() => useTempData({ INVITE_CODES: "alpha, beta" }));

  it("matches only the right token against its hash", () => {
    const hash = hashToken("secret-token");
    expect(matchesHash("secret-token", hash)).toBe(true);
    expect(matchesHash("secret-tokem", hash)).toBe(false);
    expect(matchesHash("", hash)).toBe(false);
    expect(matchesHash("secret-token", "not-hex")).toBe(false);
  });

  it("tells owner from recorder, and refuses everyone else", () => {
    const record = { ownerHash: hashToken("o"), recordHash: hashToken("r") };
    expect(roleFor("o", record)).toBe("owner");
    expect(roleFor("r", record)).toBe("record");
    expect(roleFor("x", record)).toBeNull();
    expect(roleFor(null, record)).toBeNull();
  });

  it("checks invite codes", () => {
    expect(isInvited("alpha")).toBe(true);
    expect(isInvited("beta")).toBe(true);
    expect(isInvited("gamma")).toBe(false);
    expect(isInvited("")).toBe(false);
  });
});

describe("Cloud Tasks identity token", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
  const now = Date.now();
  const good = {
    iss: "https://accounts.google.com", aud: "https://tiffin.test/api/worker/story", email: "tasks@proj.iam.gserviceaccount.com",
    email_verified: true, iat: Math.floor(now / 1000) - 10, exp: Math.floor(now / 1000) + 600,
  };
  const token = (claims: object, kid = "k1", key = privateKey) => {
    const h = Buffer.from(JSON.stringify({ alg: "RS256", kid })).toString("base64url");
    const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const s = sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key).toString("base64url");
    return `Bearer ${h}.${p}.${s}`;
  };

  beforeEach(() => {
    useTempData({ WORKER_URL: good.aud, TASKS_SERVICE_ACCOUNT: good.email });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ keys: [jwk] })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("accepts the right signed token", async () => {
    expect(await verifyTasksToken(token(good), now)).toBe(true);
  });

  it("refuses wrong audience, account, expiry, signature or no token", async () => {
    expect(await verifyTasksToken(token({ ...good, aud: "https://other.test" }), now)).toBe(false);
    expect(await verifyTasksToken(token({ ...good, email: "someone@else.com" }), now)).toBe(false);
    expect(await verifyTasksToken(token({ ...good, exp: Math.floor(now / 1000) - 1 }), now)).toBe(false);
    expect(await verifyTasksToken(token({ ...good, email_verified: false }), now)).toBe(false);
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    expect(await verifyTasksToken(token(good, "k1", other), now)).toBe(false);
    expect(await verifyTasksToken(token(good, "unknown"), now)).toBe(false);
    expect(await verifyTasksToken(null, now)).toBe(false);
    expect(await verifyTasksToken("Bearer a.b", now)).toBe(false);
  });
});

describe("audio files", () => {
  it("reads WAV duration and refuses text", () => {
    expect(inspectAudio(silentWav(3))).toEqual({ format: "wav", mime: "audio/wav", durationMs: 3000 });
    expect(inspectAudio(new TextEncoder().encode("{\"not\": \"audio at all\"}"))).toBeNull();
  });

  it("reads Ogg Opus duration from the last page", () => {
    const page = (granule: bigint, payload: Uint8Array) => {
      const b = Buffer.alloc(28 + payload.length);
      b.write("OggS", 0);
      b.writeBigUInt64LE(granule, 6);
      b[26] = 1;
      b[27] = payload.length;
      Buffer.from(payload).copy(b, 28);
      return b;
    };
    const head = Buffer.alloc(19);
    head.write("OpusHead", 0);
    head[8] = 1;
    head[9] = 1;
    head.writeUInt16LE(312, 10);
    const file = Buffer.concat([page(0n, head), page(BigInt(48000 * 5 + 312), new Uint8Array(10))]);
    expect(inspectAudio(new Uint8Array(file))).toMatchObject({ format: "ogg", durationMs: 5000 });
  });

  it("reads WebM from MediaRecorder: unknown sizes, no duration, timed blocks", () => {
    const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());
    const ebmlHeader = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01];
    const segmentUnknown = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
    const cluster = (ms: number) => [0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xe7, 0x82, (ms >> 8) & 0xff, ms & 0xff];
    const block = (rel: number) => [0xa3, 0x85, 0x81, (rel >> 8) & 0xff, rel & 0xff, 0x80, 0x00];
    const file = bytes(ebmlHeader, segmentUnknown, cluster(0), block(0), block(20), cluster(4000), block(0), block(2980));
    expect(inspectAudio(file)).toMatchObject({ format: "webm", durationMs: 7040 });
  });
});

describe("browser recordings (Chrome MediaRecorder, its fake microphone's tone)", () => {
  const fixture = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, "fixtures", name)));

  it("reads a fragmented MP4 from its fragments, not the empty header", () => {
    // ffmpeg decodes this file to 4.01 s; its header says 0.
    const info = inspectAudio(fixture("tone-chrome.mp4"));
    expect(info?.format).toBe("mp4");
    expect(info?.durationMs).toBeGreaterThanOrEqual(3990);
    expect(info?.durationMs).toBeLessThanOrEqual(4100);
  });

  it("reads a WebM with no duration from its block times", () => {
    // ffmpeg decodes this file to 3.89 s; it has no duration element.
    const info = inspectAudio(fixture("tone-chrome.webm"));
    expect(info?.format).toBe("webm");
    expect(info?.durationMs).toBeGreaterThanOrEqual(3890);
    expect(info?.durationMs).toBeLessThanOrEqual(4000);
  });

  it("does not count sample by sample when a file claims billions of them", () => {
    const mp4 = Buffer.from(fixture("tone-chrome.mp4"));
    const trun = mp4.indexOf("trun");
    mp4.writeUInt32BE(0, trun + 4); // no per-sample durations
    mp4.writeUInt32BE(0xffffffff, trun + 8);
    const started = performance.now();
    inspectAudio(mp4);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it("treats a length of zero as unknown", () => {
    const mp4 = fixture("tone-chrome.mp4");
    const moof = Buffer.from(mp4).indexOf("moof");
    // Cut the file just before its first fragment: only the header, which says 0, is left.
    expect(inspectAudio(mp4.subarray(0, moof - 4))).toEqual({ format: "mp4", mime: "audio/mp4", durationMs: null });
    expect(inspectAudio(silentWav(0))?.durationMs).toBeNull();
  });
});

describe("rate limits", () => {
  it("knows a visitor by the address the host added, not one the caller made up", () => {
    const from = (value: string) => visitorId(new Request("http://x", { headers: { "x-forwarded-for": value } }));
    expect(from("1.1.1.1, 9.9.9.9")).toBe(from("2.2.2.2, 9.9.9.9"));
    expect(from("9.9.9.9")).not.toBe(from("8.8.8.8"));
  });

  beforeEach(() => useTempData());

  it("refuses past the limit without counting the refused use", async () => {
    const limits = [{ key: `t:${Math.random()}`, max: 2, windowMs: 60_000 }, { key: `all:${Math.random()}`, max: 3, windowMs: 60_000 }];
    await takeLimits(limits);
    await takeLimits(limits);
    await expect(takeLimits(limits)).rejects.toMatchObject({ code: "rate_limited" });
    // The shared daily limit still has one use left for another visitor.
    await takeLimits([{ key: `t:${Math.random()}`, max: 2, windowMs: 60_000 }, limits[1]!]);
    await expect(takeLimits([{ key: `t:${Math.random()}`, max: 2, windowMs: 60_000 }, limits[1]!])).rejects.toMatchObject({ code: "rate_limited" });
  });
});
