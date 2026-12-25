"use client";

import { usePractice, type PracticeTarget } from "@/lib/client/hooks/use-practice";
import styles from "./PracticeBox.module.css";

type Props = {
  target: PracticeTarget;
  /** False when live checks are off (budget, paused, no connection). The way through stays open either way. */
  live: boolean;
  onMatch?: () => void;
};

/** Say the question aloud and hear whether the words came through. Tap to start, tap to stop. */
export function PracticeBox({ target, live, onMatch }: Props) {
  const p = usePractice(target, onMatch);
  const { state } = p;

  if (!live) {
    return <p className="small muted">Saying it aloud is resting right now, so there is nothing to check. You can still go on.</p>;
  }

  const label = p.recording ? "Done" : state.phase === "checking" ? "Checking" : state.phase === "asking" ? "Starting" : state.phase === "result" ? "Say it again" : "Say it aloud";

  return (
    <div className={styles.box}>
      <button type="button" className={[styles.say, p.recording ? styles.recording : ""].join(" ")} onClick={p.toggle} disabled={p.busy} aria-pressed={p.recording}>
        <span className={styles.mic} aria-hidden="true" />
        {label}
      </button>
      {state.phase === "idle" ? (
        <p className="small muted" style={{ margin: 0 }}>
          Your recording is sent to Sarvam, a speech company, to be checked. Sarvam may keep it for some time.
        </p>
      ) : null}
      <div role="status" className={styles.status}>
        {p.recording ? <span>Speak now, then tap Done.</span> : null}
        {state.phase === "result" && state.verdict === "match" ? <p className="note note-good">The words we heard match your question.</p> : null}
        {state.phase === "result" && state.verdict === "try_again" ? <p className="note">Not quite the same words. Try again, a little slower.</p> : null}
        {state.phase === "result" && state.verdict === "not_heard" ? <p className="note">We could not hear that. Move closer to the microphone and try again.</p> : null}
        {state.phase === "problem" ? (
          <p className="note">
            {state.problem === "denied"
              ? "The microphone is blocked for this page. That is fine: you can go on without it."
              : state.problem === "unavailable"
                ? `${state.message} You can go on without it.`
                : state.message || "That did not work."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
