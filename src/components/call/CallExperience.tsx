"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Her } from "@/components/art/Her";
import { LidButton, type LidHandle } from "@/components/art/LidButton";
import { Rays } from "@/components/art/Rays";
import demo from "@/components/demo/DemoExperience.module.css";
import { OwnWordsForm } from "@/components/say/OwnWordsForm";
import bar from "@/components/VoiceBar.module.css";
import { CALL_OPENING } from "@/content/call";
import type { CallPhase } from "@/lib/client/call-machine";
import { useFrame } from "@/lib/client/frame-loop";
import { useCall } from "@/lib/client/hooks/use-call";
import { useOwnWords } from "@/lib/client/hooks/use-own-words";
import { useHerMotion, type Mood } from "@/lib/client/hooks/use-her-motion";
import { captionSize, sayLineSize } from "@/lib/client/text-fit";
import styles from "./CallExperience.module.css";

type Screen = "open" | "hear" | "say" | "next";
const SCREEN: Record<CallPhase, Screen> = { ready: "open", her: "hear", you: "say", recording: "say", sending: "say", over: "next" };
const THEME: Record<Screen, string> = { open: "mari", hear: "pea", say: "aub", next: "mari" };
const MOOD: Record<Screen, Mood> = { open: "rest", hear: "talk", say: "listen", next: "rest" };

/** A live call with a made-up grandmother, for anyone without a Telugu speaker to ring right now. */
export function CallExperience() {
  const c = useCall();
  const { state } = c;
  const screen = SCREEN[state.phase];
  const herRef = useRef<SVGSVGElement | null>(null);
  const headingRef = useRef<HTMLElement | null>(null);
  const lid = useRef<LidHandle | null>(null);
  const [wide, setWide] = useState(true);
  const recording = state.phase === "recording";
  /** Writing something of their own instead of the suggestion. */
  const [composing, setComposing] = useState(false);
  const own = useOwnWords(AMMAMMA, (phrase) => {
    c.sayOwn(phrase);
    own.setText("");
    setComposing(false);
  });
  const speakingOwn = own.hold.phase === "recording";

  useEffect(() => {
    const m = window.matchMedia("(min-width: 761px)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  useHerMotion(herRef, { mood: MOOD[screen], open: screen === "hear" || screen === "say", levelRef: c.levelRef, wide });
  useFrame(() => lid.current?.level(speakingOwn ? own.hold.level() : c.level()), recording || speakingOwn);
  useEffect(() => {
    if (screen !== "say") setComposing(false);
  }, [screen]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [screen, state.turns, composing]);

  const heading = (el: HTMLElement | null) => void (headingRef.current = el);
  const { line, suggestion } = state;

  return (
    <div className={demo.scene} data-theme={THEME[screen]} data-s={screen}>
      <Rays />
      <Link className="brand" href="/">
        Tiffin
      </Link>
      {screen === "hear" || screen === "say" ? (
        <button type="button" className={`txt ${styles.hang}`} onClick={c.hangUp}>
          Hang up
        </button>
      ) : null}
      <main className={demo.main}>
        <section key={`${screen}-${state.turns}`} className={demo.st}>
          {screen === "open" ? (
            <>
              <h1 className="big" data-size="m" ref={heading} tabIndex={-1}>
                How far past “Tinnava?” can you get?
              </h1>
              <p className="mid">Call Ammamma. She is made up, but she hears what you say and answers in Telugu. Tiffin tells you what she said and what to ask next.</p>
              {c.live === false ? (
                <p className={`mid ${styles.notice}`} role="status">
                  Live calls are resting right now. <Link href="/">Hear Ammamma&apos;s recorded story instead.</Link>
                </p>
              ) : (
                <button type="button" className="tier go" style={{ ["--c" as string]: "var(--pink)" }} onClick={c.start} disabled={c.live === null}>
                  <b>Call Ammamma</b>
                </button>
              )}
              <p className={`sm ${styles.notice}`}>What you say is sent to Sarvam, a speech company, so she can answer. Sarvam may keep it for some time.</p>
            </>
          ) : null}

          {screen === "hear" ? (
            <>
              <p className="big" data-size={captionSize(line.en ?? line.roman)} ref={heading} tabIndex={-1}>
                {line.en ?? line.roman}
              </p>
              <p className={`mid ${styles.waiting}`}>
                {line.en ? line.roman : state.settled ? "The meaning did not come through this time." : "Working out what she means"}
              </p>
              {state.heard ? <p className={`sm ${styles.heard}`}>You said: {state.heard}</p> : null}
              {line.en && line.support.status === "listen" ? <p className={`sm ${styles.doubt}`}>This meaning may be wrong. Trust her voice over these words.</p> : null}
              {c.voiceBlocked ? (
                <button type="button" className="txt" onClick={c.resumeVoice}>
                  Play her voice
                </button>
              ) : null}
            </>
          ) : null}

          {screen === "say" && composing ? (
            <>
              <h2 className="big" data-size="s" ref={heading} tabIndex={-1}>
                What do you want to tell her?
              </h2>
              <OwnWordsForm own={own} ideas={wide} />
              <div className={demo.row}>
                <LidButton
                  ref={lid}
                  mode="hold"
                  label={speakingOwn ? "Let go when done" : own.working ? "One moment" : "Hold and say it in English"}
                  active={speakingOwn}
                  disabled={own.working}
                  onPress={own.hold.press}
                  onRelease={own.hold.release}
                />
                <div>
                  <button
                    type="button"
                    className="txt"
                    onClick={() => {
                      own.cancel();
                      setComposing(false);
                    }}
                  >
                    Back to the suggestion
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {screen === "say" && !composing && suggestion ? (
            <>
              <p className={`sm ${styles.said}`}>
                She said: {line.en ?? line.roman}
                {line.en && line.support.status === "listen" ? <b> This meaning may be wrong.</b> : null}
              </p>
              <p className="big" data-size={sayLineSize(suggestion.roman)} ref={heading} tabIndex={-1}>
                {suggestion.roman}
              </p>
              <p className="mid">
                {suggestion.en}
                <br />
                <span className="te" lang="te">
                  {suggestion.te}
                </span>
              </p>
              <div className={demo.row}>
                <LidButton
                  ref={lid}
                  mode="hold"
                  label={recording ? "Let go when done" : state.phase === "sending" ? "She is listening" : "Hold and say it"}
                  active={recording}
                  disabled={state.phase === "sending"}
                  onPress={c.press}
                  onRelease={c.release}
                  describedBy="call-note"
                />
                <div>
                  <button type="button" className="txt" onClick={c.hearSlowly} disabled={c.slowBusy || state.phase !== "you"}>
                    Hear it slowly
                  </button>
                  <button type="button" className="txt" onClick={c.sayForMe} disabled={state.phase !== "you"}>
                    Say it for me
                  </button>
                  <button
                    type="button"
                    className="txt"
                    onClick={() => {
                      c.quiet();
                      setComposing(true);
                    }}
                    disabled={state.phase !== "you"}
                  >
                    Say something else
                  </button>
                </div>
              </div>
              <p id="call-note" className={`sm ${demo.result}`} role="status">
                {state.problem ?? (state.phase === "sending" ? "She is thinking about it." : "Hold the lid and say it, or anything else you like, in Telugu.")}
              </p>
            </>
          ) : null}

          {screen === "next" ? (
            <>
              <h1 className="big" data-size="m" ref={heading} tabIndex={-1}>
                {state.turns === 0 ? "That one ended at “Tinnava?”" : `You got ${state.turns} ${state.turns === 1 ? "question" : "questions"} past “Tinnava?”`}
              </h1>
              <p className="mid">
                {state.turns === 0 ? (
                  `Next time, try: ${CALL_OPENING.suggestion.roman}`
                ) : suggestion ? (
                  <>
                    Next time, ask her: {suggestion.roman}
                    <br />
                    {suggestion.en}
                  </>
                ) : null}
              </p>
              <Link className="tier go" href="/listen" style={{ ["--c" as string]: "var(--pink)" }}>
                <b>Use it on a real call</b>
              </Link>
              <div className={demo.links}>
                <button type="button" className="txt" onClick={c.start}>
                  Call her again
                </button>
                <Link className="txt" href="/ways">
                  See all five ways
                </Link>
              </div>
            </>
          ) : null}
        </section>
      </main>
      <Her ref={herRef} className={demo.her} label={AMMAMMA.te} motif="bicycle" />
      <div className="grain" aria-hidden="true" />
      <p className={`${bar.voice} ${screen === "say" ? bar.dark : ""}`} role="note">
        <span>
          Ammamma is made up and her voice is synthetic
          <span className={bar.more}>. The conversation is live</span>
        </span>
      </p>
    </div>
  );
}

const AMMAMMA = { te: "అమ్మమ్మ", roman: "Ammamma" };
