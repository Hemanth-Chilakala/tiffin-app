export type Timed = { startMs: number; endMs: number };

/**
 * The line to highlight at `timeMs`: the last line that has started.
 * In the gap between two lines the previous one stays lit, so captions do not flicker off while she pauses.
 * Returns -1 before the first line starts.
 */
export function activeSegmentIndex(segments: readonly Timed[], timeMs: number): number {
  let active = -1;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s && s.startMs <= timeMs) active = i;
    else break;
  }
  return active;
}

/** How far through a line we are, 0 to 1, for a quiet progress underline. */
export function segmentProgress(segment: Timed, timeMs: number): number {
  const span = segment.endMs - segment.startMs;
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (timeMs - segment.startMs) / span));
}

/** Where to start playing when a line is tapped: a little before it, so the first syllable is not cut. */
export function seekTimeFor(segment: Timed, leadInMs = 150): number {
  return Math.max(0, segment.startMs - leadInMs);
}
