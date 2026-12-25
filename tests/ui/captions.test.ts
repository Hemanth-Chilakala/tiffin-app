import { describe, expect, it } from "vitest";
import { activeSegmentIndex, seekTimeFor, segmentProgress } from "../../src/lib/client/captions";

const lines = [
  { startMs: 400, endMs: 3000 },
  { startMs: 3500, endMs: 7800 },
  { startMs: 8300, endMs: 10400 },
];

describe("caption timing", () => {
  it("shows nothing before she starts", () => {
    expect(activeSegmentIndex(lines, 0)).toBe(-1);
    expect(activeSegmentIndex(lines, 399)).toBe(-1);
  });

  it("lights the line being spoken, from its first millisecond", () => {
    expect(activeSegmentIndex(lines, 400)).toBe(0);
    expect(activeSegmentIndex(lines, 2999)).toBe(0);
    expect(activeSegmentIndex(lines, 3500)).toBe(1);
    expect(activeSegmentIndex(lines, 9000)).toBe(2);
  });

  it("keeps the last line lit through a pause and after the end", () => {
    expect(activeSegmentIndex(lines, 3200)).toBe(0);
    expect(activeSegmentIndex(lines, 8000)).toBe(1);
    expect(activeSegmentIndex(lines, 60_000)).toBe(2);
  });

  it("handles no lines", () => {
    expect(activeSegmentIndex([], 1000)).toBe(-1);
  });

  it("reports progress through a line", () => {
    expect(segmentProgress(lines[0]!, 400)).toBe(0);
    expect(segmentProgress(lines[0]!, 1700)).toBeCloseTo(0.5);
    expect(segmentProgress(lines[0]!, 5000)).toBe(1);
    expect(segmentProgress({ startMs: 10, endMs: 10 }, 0)).toBe(1);
  });

  it("starts a tapped line slightly early, never before zero", () => {
    expect(seekTimeFor(lines[1]!)).toBe(3350);
    expect(seekTimeFor({ startMs: 100, endMs: 900 })).toBe(0);
  });
});
