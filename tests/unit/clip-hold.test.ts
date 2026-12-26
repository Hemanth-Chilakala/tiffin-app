import { describe, expect, it } from "vitest";
import { ClipHold, type Recording } from "../../src/lib/client/clip-hold";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Two holds, each with its own stream and a recording that finishes only when told. */
function setup() {
  const live = new Set<number>();
  let n = 0;
  const finishes: (() => void)[] = [];
  const phases: string[] = [];
  const clips: Blob[] = [];
  const hold = new ClipHold(
    {
      open: async () => {
        const id = ++n;
        live.add(id);
        return { getTracks: () => [{ stop: () => live.delete(id) }] } as unknown as MediaStream;
      },
      start: (): Recording => {
        const done = deferred<{ blob: Blob; durationMs: number }>();
        finishes.push(() => done.resolve({ blob: new Blob(["clip"]), durationMs: 2000 }));
        return { stop: () => done.promise, peak: () => 0.5, level: () => 0.3, dispose: () => {} };
      },
    },
    14_000,
    { phase: (p) => phases.push(p), clip: (c) => clips.push(c), problem: () => {} },
  );
  return { hold, live, finishes, phases, clips };
}

describe("a second hold while the first clip is finishing", () => {
  it("keeps the new recording and its microphone, and stops the first stream", async () => {
    const s = setup();
    await s.hold.press();
    s.hold.release();
    await s.hold.press();
    expect(s.phases).toEqual(["asking", "recording", "asking", "recording"]);
    s.finishes[0]!();
    await tick();
    expect(s.clips).toHaveLength(1);
    // Still holding: no flip to idle, and only the second stream is open.
    expect(s.phases.at(-1)).toBe("recording");
    expect([...s.live]).toEqual([2]);
    s.hold.release();
    s.finishes[1]!();
    await tick();
    expect(s.clips).toHaveLength(2);
    expect(s.phases.at(-1)).toBe("idle");
    expect(s.live.size).toBe(0);
    expect(s.hold.active).toBe(false);
  });

  it("cancel while a clip is finishing stops its microphone at once and goes idle", async () => {
    const s = setup();
    await s.hold.press();
    s.hold.release();
    s.hold.cancel();
    expect(s.live.size).toBe(0);
    expect(s.phases.at(-1)).toBe("idle");
    s.finishes[0]!();
    await tick();
    expect(s.clips).toHaveLength(0);
  });
});
