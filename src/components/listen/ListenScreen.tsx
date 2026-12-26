"use client";

import { useRef, useState } from "react";
import type { HoldOutcome, HoldPhase } from "@/lib/client/hold-machine";
import { useHoldToListen } from "@/lib/client/hooks/use-hold-to-listen";
import { captionSize, sayLineSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { LidButton, type LidHandle } from "../art/LidButton";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { OwnWordsScreen } from "../say/SayScreen";
import { Scene } from "../Scene";
import { useStepFocus } from "../use-step-focus";
import { TestPanel } from "./TestPanel";
import styles from "./ListenScreen.module.css";

function lidLabel(phase: HoldPhase): string {
  switch (phase) {
    case "off":
    case "ready":
      return "Hold";
    case "asking":
      return "Allow the microphone";
    case "recording":
      return "Listening";
    case "sending":
      return "One moment";
  }
}

const ONLY_WHILE_HELD =
  "Nothing is heard unless the button is held. Each clip is sent to Sarvam, a speech company, to be processed, and Sarvam may keep it for some time.";

/** During a call: hold the tiffin's lid while they speak, let go, and the question to ask fills the screen. */
export function ListenScreen() {
  const lid = useRef<LidHandle | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const l = useHoldToListen({
    onLevel: (level) => lid.current?.level(level),
    onResult: () => resultRef.current?.focus({ preventScroll: true }),
  });
  const pick = useElderPick(l.saveElder);
  const [own, setOwn] = useState(false);
  const { phase } = l.state;
  const busy = phase === "recording" || phase === "sending";
  useStepFocus(!l.loaded ? null : !l.told ? "before" : !l.elder || l.editingElder ? "who" : own ? "own" : "listen");

  if (!l.loaded) return <Scene theme="pea">{null}</Scene>;

  if (!l.told)
    return (
      <Scene theme="pea" figure={<Carrier className={styles.carrier} tiers={[{ key: "a", colour: "pink" }, { key: "b", colour: "aub" }]} />}>
        <h1 className="big">Before the call</h1>
        <p className="mid">You need two devices: the call on speaker on one, and Tiffin open on the other.</p>
        <p className="mid">
          Tell the person you are calling that Tiffin will hear short parts of the call while you hold the button. Those clips are sent to Sarvam, a speech company, to be written down and translated, and Sarvam may keep them for some time.
        </p>
        <p className="mid">If they would rather not, do not use this during the call.</p>
        <button type="button" className="tier go" onClick={l.confirmTold}>
          <b>I have told them</b>
        </button>
      </Scene>
    );

  if (!l.elder || l.editingElder)
    return (
      <Scene theme="pea" figure={pick.own ? undefined : <ElderPick pick={pick} />}>
        {pick.own ? (
          <OwnName pick={pick} submitLabel="Start" />
        ) : (
          <>
            <h1 className="big">Who are you calling?</h1>
            <p className="mid">Tiffin uses their name in the questions it gives you. Next, call them on speaker.</p>
            <button type="button" className="txt" onClick={pick.openOwn}>
              Someone else
            </button>
          </>
        )}
      </Scene>
    );

  if (own) return <OwnWordsScreen elder={l.elder} onBack={() => setOwn(false)} />;

  const name = l.elder.roman;
  // Her turn is green, as in the demo; your turn, with the question to say, is aubergine.
  const yours = !busy && l.state.outcome?.kind === "question";

  return (
    <>
      <Scene
        fixed
        theme={yours ? "aub" : phase === "recording" ? "brick" : "pea"}
        bar={ONLY_WHILE_HELD}
        figure={
          <Carrier
            className={`${styles.carrier} ${styles.working}`}
            top={
              <LidButton
                ref={lid}
                mode="hold"
                label={lidLabel(phase)}
                ariaLabel={phase === "recording" ? `Let go when ${name} stops` : `Hold while ${name} speaks`}
                active={phase === "recording"}
                disabled={phase === "sending"}
                onPress={l.press}
                onRelease={l.release}
                onCancel={l.closeMic}
              />
            }
            tiers={[
              { key: "who", colour: "pea", te: l.elder.te, label: <span className={styles.change}>change</span>, onClick: l.startEditingElder, disabled: busy, ariaLabel: `Talking with ${name}. Change` },
              { key: "flowers", colour: yours ? "brick" : "aub" },
            ]}
          />
        }
      >
        <div ref={resultRef} tabIndex={-1} className={styles.result} aria-live="polite">
          {phase === "recording" ? (
            <>
              <h1 className="big">Let go when {name} stops.</h1>
              <p className={styles.clock} aria-live="off">{l.secondsLeft !== null ? `${l.secondsLeft} seconds left` : `${Math.floor(l.elapsedMs / 1000)} s`}</p>
            </>
          ) : phase === "sending" ? (
            <h1 className="big">Finding a question.</h1>
          ) : (
            <Outcome outcome={l.state.outcome} capped={l.state.capped} name={name} onRetry={l.retry} />
          )}
        </div>
        {!busy ? (
          <div className={styles.links}>
          <button
            type="button"
            className={`txt ${styles.off}`}
            onClick={() => {
              l.closeMic();
              setOwn(true);
            }}
          >
            Say something of your own
          </button>
          {l.micOpen ? (
            <button type="button" className={`txt ${styles.off}`} onClick={l.closeMic}>
              Turn the mic off
            </button>
          ) : null}
          </div>
        ) : null}
      </Scene>

      {l.testMode ? (
        <section className={styles.test} aria-label="Test panel">
          <fieldset className={styles.audio}>
            <legend>Microphone sound</legend>
            <p>If their voice comes through a phone on speaker, try both and keep the one that hears them better.</p>
            {(["default", "off"] as const).map((m) => (
              <label key={m} className={styles.choice}>
                <input type="radio" name="mode" value={m} checked={l.mode === m} onChange={() => l.changeMode(m)} disabled={busy} />
                <span>{m === "default" ? "Browser default" : "Echo cancellation, noise suppression and gain control all off"}</span>
              </label>
            ))}
            <p>
              <strong>What the browser applied:</strong> {l.applied ? l.appliedText : "shown once the microphone is on"}
            </p>
          </fieldset>
          <TestPanel turns={l.turns} onMark={l.mark} onClear={l.clearTurns} settings={l.appliedText} mode={l.modeName} />
        </section>
      ) : null}
    </>
  );
}

function Outcome({ outcome, capped, name, onRetry }: { outcome: HoldOutcome | null; capped: boolean; name: string; onRetry: () => void }) {
  const cappedNote = capped ? <p className={`sm ${styles.note}`}>It stopped after about 30 seconds and used what it had.</p> : null;
  if (!outcome)
    return (
      <>
        <h1 className="big">Hold the lid while {name} talks.</h1>
        <p className="mid">Put the call on speaker, next to this screen. Let go when {name} stops, and Tiffin looks for one question to ask back.</p>
      </>
    );
  switch (outcome.kind) {
    case "question":
    case "no_question": {
      const r = outcome.response;
      return (
        <>
          {outcome.kind === "question" && r.question ? (
            <>
              <h1 className="big" data-size={sayLineSize(r.question.roman)}>
                {r.question.roman}
              </h1>
              <p className="mid">
                {r.question.en}
                <span className={`te ${styles.te}`} lang="te">
                  {r.question.te}
                </span>
              </p>
            </>
          ) : (
            <h1 className="big" data-size="s">
              No question passed its checks. Let {name} say a little more.
            </h1>
          )}
          <div className={styles.heard}>
            {r.support.status === "listen" ? <p>This meaning may be wrong. Trust what you heard.</p> : null}
            <p>
              {name} said: {r.heardEn ?? "no English meaning for this one."}
            </p>
          </div>
          {cappedNote}
        </>
      );
    }
    case "no_speech":
      return <Say text="No speech came through." more="Check the phone is on speaker and close to this screen, then hold again." />;
    case "too_short":
      return <Say text="That was very short." more={`Keep holding until ${name} finishes the sentence.`} />;
    case "denied":
      return <Say text="The microphone is blocked." more="Allow it from the lock or settings icon next to the address bar, then hold the lid again." />;
    case "no_mic":
      return <Say text={outcome.message} />;
    case "failed":
      return (
        <>
          <Say text={outcome.message} />
          {outcome.retryable ? (
            <button type="button" className="txt" onClick={onRetry}>
              Send that clip again
            </button>
          ) : null}
          {cappedNote}
        </>
      );
  }
}

function Say({ text, more }: { text: string; more?: string }) {
  return (
    <>
      <h1 className="big" data-size={captionSize(text)}>
        {text}
      </h1>
      {more ? <p className="mid">{more}</p> : null}
    </>
  );
}
