"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Her } from "@/components/art/Her";
import { LidButton, type LidHandle } from "@/components/art/LidButton";
import { Rays } from "@/components/art/Rays";
import demo from "@/components/demo/DemoExperience.module.css";
import { OwnWordsForm } from "@/components/say/OwnWordsForm";
import { CallNow } from "@/components/CallNow";
import bar from "@/components/VoiceBar.module.css";
import { CALL_OPENING } from "@/content/call";
import type { CallPhase } from "@/lib/client/call-machine";
import { useFrame } from "@/lib/client/frame-loop";
import { useCall } from "@/lib/client/hooks/use-call";
import { useOwnWords, type OwnPhrase } from "@/lib/client/hooks/use-own-words";
import { useHerMotion, type Mood } from "@/lib/client/hooks/use-her-motion";
import { captionSize, sayLineSize } from "@/lib/client/text-fit";
import styles from "./CallExperience.module.css";

type Screen = "open" | "hear" | "say" | "next";
const SCREEN: Record<CallPhase, Screen> = { ready: "open", her: "hear", you: "say", recording: "say", sending: "say", over: "next" };
const THEME: Record<Screen, string> = { open: "mari", hear: "pea", say: "aub", next: "mari" };
const MOOD: Record<Screen, Mood> = { open: "rest", hear: "talk", say: "listen", next: "rest" };

/** A live call with a made-up grandmother, for anyone without a Telugu speaker to ring right now. */
export function CallExperience({ ringing = false }: { /** They pressed "Call" on the page before: no second screen to press through. */ ringing?: boolean }) {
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
  /** The last thing they told her in their own words: worth saying on a real call too. */
  const [mine, setMine] = useState<OwnPhrase | null>(null);

  useEffect(() => {
    const m = window.matchMedia("(min-width: 761px)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  useHerMotion(herRef, { mood: MOOD[screen], open: screen === "hear" || screen === "say", levelRef: c.levelRef, wide });
  useFrame(() => lid.current?.level(c.level()), recording);
  useEffect(() => {
    if (screen !== "say") setComposing(false);
  }, [screen]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.closest("main")?.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [screen, state.turns, composing]);

  const { start, live } = c;
  const [ring, setRing] = useState(ringing);
  useEffect(() => {
    if (!ring || live === null) return;
    setRing(false);
    // The address becomes /call, so a reload, or a link copied from here, does not ring by itself.
    window.history.replaceState(window.history.state, "", "/call");
    if (live) start();
  }, [ring, live, start]);

  // The Back button during a call hangs up and shows how far they got, instead of leaving the page mid-sentence.
  const { hangUp } = c;
  const hangUpRef = useRef(hangUp);
  hangUpRef.current = hangUp;
  const pushed = useRef(false);
  const onCall = screen === "hear" || screen === "say";
  useEffect(() => {
    if (!onCall) {
      // Hung up another way: take our own step out of the history again.
      if (pushed.current) window.history.back();
      pushed.current = false;
      return;
    }
    // Forward can return to the extra step after hanging up. Reuse it on the next call.
    if (!pushed.current && !window.history.state?.tiffinCall) window.history.pushState({ tiffinCall: true }, "", "/call");
    pushed.current = true;
    const onBack = () => {
      pushed.current = false;
      hangUpRef.current();
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [onCall]);

  const heading = (el: HTMLElement | null) => void (headingRef.current = el);
  const { line, suggestion } = state;

  return (
    <>
    <div className={`${demo.scene} ${screen === "next" ? styles.over : ""}`} data-theme={THEME[screen]} data-s={screen}>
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
          {screen === "open" && ring ? (
            <h1 className="big" data-size="m" role="status">
              Calling Ammamma.
            </h1>
          ) : null}
          {screen === "open" && !ring ? (
            <>
              <h1 className="big" data-size="m" ref={heading} tabIndex={-1}>
                How far past “Tinnava?” can you get?
              </h1>
              <p className="mid">It means “Have you eaten?” Ammamma is made up, but she hears you and answers in Telugu. Tiffin tells you what she said and what to say next.</p>
              {c.live === false ? (
                <p className={`mid ${styles.notice}`} role="status">
                  Live calls are resting right now. <Link href="/">Hear Ammamma&apos;s recorded story instead.</Link>
                </p>
              ) : (
                /* A link, so that on a slow connection a press works before the page has finished loading. */
                <a
                  className="tier go"
                  href="/call?ring"
                  style={{ ["--c" as string]: "var(--pink)" }}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    if (c.live) c.start();
                    else setRing(true);
                  }}
                >
                  <b>Call Ammamma</b>
                </a>
              )}
              <p className={`sm ${styles.notice}`}>What you say is sent to Sarvam, a speech company, so she can answer. Sarvam may keep it for some time.</p>
            </>
          ) : null}

          {screen === "hear" ? (
            <>
              <p className={`big ${styles.hers}`} data-size={captionSize(line.en ?? line.roman)} ref={heading} tabIndex={-1}>
                {line.en ?? line.roman}
              </p>
              <p className={`mid ${styles.waiting}`}>
                {line.en ? line.roman : state.settled ? "The meaning did not come through this time." : "Working out what she means"}
              </p>
              {state.spoken && !state.settled ? (
                <p className={`sm ${styles.heard}`} role="status">
                  Finding something for you to say back
                </p>
              ) : null}
              {state.english ? (
                <p className={`sm ${styles.heard}`}>She heard English: “{state.heard}” She still answered. Next time, try the Telugu.</p>
              ) : state.heard ? (
                <p className={`sm ${styles.heard}`}>You said: {state.heard}</p>
              ) : null}
              {line.en && line.support.status === "listen" ? <p className={`sm ${styles.doubt}`}>This meaning may be wrong. Trust her voice over these words.</p> : null}
              {c.voiceBlocked ? (
                <button type="button" className={state.turns === 0 ? "tier go" : "txt"} onClick={c.resumeVoice}>
                  {state.turns === 0 ? <b>Hear her</b> : "Play her voice"}
                </button>
              ) : null}
            </>
          ) : null}

          {screen === "say" && composing ? (
            <Composer
              ideas={wide}
              heading={heading}
              onPhrase={(phrase) => {
                setMine(phrase);
                setComposing(false);
                c.sayOwn(phrase);
              }}
              onBack={() => setComposing(false)}
            />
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
                  onCancel={c.cancel}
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
              <p id="call-note" className={`sm ${demo.result}`} role="status" ref={(el) => void (state.problem && el?.scrollIntoView({ block: "nearest" }))}>
                {state.problem ?? (state.phase === "sending" ? "She is thinking about it." : state.turns === 0 || state.english ? "Hold the lid and say it in Telugu. Not ready? Tap “Say it for me”." : "Hold the lid and say it, or anything else you like, in Telugu.")}
                {state.turns === 0 && !state.problem ? <span className={styles.first}>What you say goes to Sarvam, a speech company, which may keep it for some time.</span> : null}
              </p>
            </>
          ) : null}

          {screen === "next" ? (
            <>
              <h1 className="big" data-size="m" ref={heading} tabIndex={-1}>
                {state.turns === 0 ? "That one ended at “Tinnava?”" : `You got ${state.turns} ${state.turns === 1 ? "turn" : "turns"} past “Tinnava?”`}
              </h1>
              <p className="mid">She was made up. Yours is a phone call away, and {mine ? "your news is" : "your first answer is"} ready.</p>
              <a className="tier go" href="#call-now" style={{ ["--c" as string]: "var(--pink)" }}>
                <b>Now call yours</b>
              </a>
              <div className={demo.links}>
                <button type="button" className="txt" onClick={() => {
                    setMine(null);
                    c.start();
                  }}>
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
    {screen === "next" ? (
      <CallNow title="Now call your own." remember="mine" line={mine ? { roman: mine.roman, en: mine.backEn } : CALL_OPENING.suggestion}>
        <p className={styles.help}>
          On speaker, with a second screen beside you? <Link href="/listen">Tiffin can help on the call too.</Link>
          <br />
          Can you trust it? <Link href="/checks">See how Tiffin checks itself.</Link>
        </p>
      </CallNow>
    ) : null}
    </>
  );
}

/** Mounted only while they write or say something of their own, so leaving it always lets go of the microphone. */
function Composer({ ideas, heading, onPhrase, onBack }: { ideas: boolean; heading: (el: HTMLElement | null) => void; onPhrase: (p: OwnPhrase) => void; onBack: () => void }) {
  const own = useOwnWords(AMMAMMA, onPhrase);
  const lid = useRef<LidHandle | null>(null);
  const speaking = own.hold.phase === "recording";
  useFrame(() => lid.current?.level(own.hold.level()), speaking);
  return (
    <>
      <h2 className="big" data-size="s" ref={heading} tabIndex={-1}>
        What do you want to tell her?
      </h2>
      <OwnWordsForm own={own} ideas={ideas} />
      <div className={demo.row}>
        {/* One thing to press at a time: once something is written, the button in the form is it. */}
        {own.text.trim() && !speaking ? null : (
          <LidButton
            ref={lid}
            mode="hold"
            label={speaking ? "Let go when done" : own.working ? "One moment" : "Or say it in English"}
            active={speaking}
            disabled={own.working}
            onPress={own.hold.press}
            onRelease={own.hold.release}
            onCancel={own.hold.cancel}
          />
        )}
        <div>
          <button
            type="button"
            className="txt"
            onClick={() => {
              own.cancel();
              onBack();
            }}
          >
            Back to the suggestion
          </button>
        </div>
      </div>
    </>
  );
}

const AMMAMMA = { te: "అమ్మమ్మ", roman: "Ammamma" };
