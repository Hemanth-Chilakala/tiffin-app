"use client";

import { useRef } from "react";
import type { HoldOutcome } from "@/lib/client/hold-machine";
import { useHoldToListen } from "@/lib/client/hooks/use-hold-to-listen";
import { ElderName } from "../ElderName";
import { PhraseView } from "../PhraseView";
import { HoldButton } from "./HoldButton";
import { TestPanel } from "./TestPanel";
import styles from "./ListenScreen.module.css";

export function ListenScreen() {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const l = useHoldToListen({
    onLevel: (level) => buttonRef.current?.style.setProperty("--level", level.toFixed(3)),
    onResult: () => resultRef.current?.focus({ preventScroll: true }),
  });
  const { state } = l;

  if (!l.loaded) return <div className={styles.wrap} />;

  const recording = state.phase === "recording";

  return (
    <div className={styles.wrap}>
      <div className={styles.intro}>
        <h1>During a call</h1>
        <p>Put the call on speaker, with the phone beside this screen. Hold the button while she speaks and let go when she stops. You get one question to ask back.</p>
        <p className="small muted">
          Nothing is heard unless the button is held. Each clip is sent to Sarvam, a speech company, to be processed, and Sarvam may keep it for some time.
        </p>
      </div>

      {!l.told ? (
        <div className={styles.setup}>
          <h2>Before the first call</h2>
          <p>
            Tell the person you are calling that Tiffin will hear short parts of the call while you hold the button. Those clips are sent to Sarvam, a speech company, to be written down and translated, and Sarvam may keep them for some time.
          </p>
          <p>If they would rather not, do not use this during the call.</p>
          <button
            type="button"
            className="btn"
            onClick={l.confirmTold}
          >
            I have told them
          </button>
        </div>
      ) : !l.elder || l.editingElder ? (
        <div className={styles.setup}>
          <h2>Who are you talking to?</h2>
          <ElderName initial={l.elder} onSave={l.saveElder} submitLabel="Start" />
        </div>
      ) : (
        <>
          <p className={styles.who}>
            Talking with <strong>{l.elder.roman}</strong> <span lang="te">({l.elder.te})</span>{" "}
            <button type="button" className="btn-plain" onClick={l.startEditingElder} disabled={state.phase === "recording" || state.phase === "sending"}>
              change
            </button>
          </p>

          <HoldButton ref={buttonRef} phase={state.phase} name={l.elder.roman} onPress={l.press} onRelease={l.release} />

          <p id="hold-help" className={styles.help}>
            {recording ? (
              <span className={l.secondsLeft !== null ? styles.warn : undefined}>
                {l.secondsLeft !== null ? `${l.secondsLeft} seconds left. It stops at 30.` : `${(l.elapsedMs / 1000).toFixed(0)} s of 30`}
              </span>
            ) : (
              "Press and hold with a finger, the mouse, or the space bar."
            )}
          </p>

          <div ref={resultRef} tabIndex={-1} className={styles.result} aria-live="polite">
            <Outcome outcome={state.outcome} capped={state.capped} busy={state.phase === "recording" || state.phase === "sending"} onRetry={l.retry} />
          </div>
        </>
      )}

      {l.applied && !l.testMode ? (
        <p className={styles.micOn}>
          Microphone on.{" "}
          <button type="button" className="btn-plain" onClick={l.closeMic} disabled={state.phase === "recording" || state.phase === "sending"}>
            Turn it off
          </button>
        </p>
      ) : null}

      {l.testMode ? (
        <fieldset className={styles.audio}>
          <legend>Microphone sound</legend>
          <p className="small muted">If her voice comes through a phone on speaker, try both and keep the one that hears her better.</p>
          {(["default", "off"] as const).map((m) => (
            <label key={m} className={styles.choice}>
              <input type="radio" name="mode" value={m} checked={l.mode === m} onChange={() => l.changeMode(m)} disabled={state.phase === "recording" || state.phase === "sending"} />
              <span>
                {m === "default" ? "Browser default" : "Echo cancellation, noise suppression and gain control all off"}
              </span>
            </label>
          ))}
          <p className="small">
            <strong>What the browser applied:</strong> {l.applied ? l.appliedText : "shown once the microphone is on"}
          </p>
          {l.applied ? (
            <button type="button" className="btn-plain small" onClick={l.closeMic} disabled={state.phase === "recording" || state.phase === "sending"}>
              Turn the microphone off
            </button>
          ) : null}
        </fieldset>
      ) : null}

      {l.testMode ? (
        <TestPanel turns={l.turns} onMark={l.mark} onClear={l.clearTurns} settings={l.appliedText} mode={l.modeName} />
      ) : null}
    </div>
  );
}

function Outcome({ outcome, capped, busy, onRetry }: { outcome: HoldOutcome | null; capped: boolean; busy: boolean; onRetry: () => void }) {
  if (!outcome) return null;
  // While a new turn is under way, only an earlier question stays on screen, faded.
  if (busy && outcome.kind !== "question" && outcome.kind !== "no_question") return null;
  const cappedNote = capped ? <p className="note small">It stopped at 30 seconds and used what it had.</p> : null;
  switch (outcome.kind) {
    case "question":
    case "no_question": {
      const r = outcome.response;
      return (
        <div className={busy ? styles.stale : undefined}>
          {cappedNote}
          {outcome.kind === "question" && r.question ? (
            <div className={styles.ask}>
              <p className={styles.kicker}>You could ask</p>
              <PhraseView phrase={r.question} />
            </div>
          ) : (
            <p className="note">Tiffin heard her, but no question it found passed its checks, so it is showing none. Let her say a little more and try again.</p>
          )}
          <div className={styles.heard}>
            <p className={styles.kicker}>What Tiffin understood her to say</p>
            <p>{r.heardEn ?? "No English meaning for this one."}</p>
            <p lang="te" className="small">
              {r.heardTe}
            </p>
            {r.support.status === "listen" ? (
              <p className="small muted">This meaning may be wrong. Trust what you heard from her.</p>
            ) : null}
          </div>
        </div>
      );
    }
    case "no_speech":
      return <p className="note">No speech came through. Check the phone is on speaker and close to this screen, then hold again while she speaks.</p>;
    case "too_short":
      return <p className="note">That was very short. Keep holding until she finishes her sentence.</p>;
    case "denied":
      return (
        <div className="note note-bad">
          <p>The microphone is blocked for this page.</p>
          <p className="small" style={{ margin: 0 }}>
            Allow it from the lock or settings icon next to the address bar, then press the button again.
          </p>
        </div>
      );
    case "no_mic":
      return <p className="note note-bad">{outcome.message}</p>;
    case "failed":
      return (
        <div className="note note-bad">
          <p>{outcome.message}</p>
          {outcome.retryable ? (
            <button type="button" className="btn btn-quiet" onClick={onRetry}>
              Send that clip again
            </button>
          ) : null}
        </div>
      );
  }
}
