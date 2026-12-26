import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTempData } from "./helpers";

vi.mock("@/lib/contracts", () => import("../../src/lib/contracts"));
vi.mock("@/lib/server/errors", () => import("../../src/lib/server/errors"));
vi.mock("@/lib/server/http", () => import("../../src/lib/server/http"));
vi.mock("@/lib/server/log", () => import("../../src/lib/server/log"));
vi.mock("@/lib/server/rate-limit", () => import("../../src/lib/server/rate-limit"));
vi.mock("@/lib/server/say", () => ({ sayYourWay: vi.fn() }));

describe("POST /api/say", () => {
  beforeEach(() => useTempData());

  it("stops reading a body that says nothing of its length once it is too big", async () => {
    const { POST } = await import("../../src/app/api/say/route");
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1024 * 1024;
        if (sent > 20 * 1024 * 1024) return c.close();
        c.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const res = await POST(new Request("http://local/api/say", { method: "POST", body, headers: { "content-type": "multipart/form-data; boundary=x" }, duplex: "half" } as RequestInit));
    expect(res.status).toBe(413);
    expect(sent).toBeLessThan(6 * 1024 * 1024);
  });
});
