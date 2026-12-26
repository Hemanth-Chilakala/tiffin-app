/**
 * Hands out numbered turns; only the newest one counts. A request, a recording or a sound takes a turn when it
 * starts and checks it is still current when it finishes, so anything late is dropped instead of landing in a newer turn.
 */
export class Turns {
  private n = 0;

  /** A new turn. Every earlier one stops counting. */
  claim(): number {
    return ++this.n;
  }

  isCurrent(turn: number): boolean {
    return turn === this.n;
  }

  /** The turn now running, without starting a new one. */
  get current(): number {
    return this.n;
  }

  /** Nothing that is running now may finish. */
  cancel(): void {
    this.n++;
  }
}

/** Everything that can make a sound on this page, so a recording can silence all of it at once. */
const players = new Set<() => void>();

export function onSilence(stop: () => void): () => void {
  players.add(stop);
  return () => void players.delete(stop);
}

/** Stops every player and drops any sound still on its way. Called when a recording starts. */
export function silenceAll(): void {
  for (const stop of [...players]) stop();
}
