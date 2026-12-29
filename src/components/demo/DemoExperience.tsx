"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Demo, Question } from "@/lib/contracts";
import { useDemo } from "@/lib/client/hooks/use-demo";
import { useHerMotion, type Mood } from "@/lib/client/hooks/use-her-motion";
import { usePractice } from "@/lib/client/hooks/use-practice";
import { useFrame } from "@/lib/client/frame-loop";
import { captionSize, sayLineSize } from "@/lib/client/text-fit";
import { iconMarkup, type Icon, type Motif } from "../art/art";
import { Her } from "../art/Her";
import { LidButton, type LidHandle } from "../art/LidButton";
import { Rays } from "../art/Rays";
import { VoiceBar } from "../VoiceBar";
import styles from "./DemoExperience.module.css";

type Art = { motif: Motif; icons: Record<string, Icon> };

const THEME = { open: "mari", hear: "pea", pick: "mari", say: "aub", ans: "brick", next: "mari" } as const;
const MOOD: Record<keyof typeof THEME, Mood> = { open: "rest", hear: "talk", pick: "curious", say: "listen", ans: "talk", next: "rest" };
const QUESTION_COLOURS = ["var(--pink)", "var(--pea)"];

export function DemoExperience({ demo, art }: { demo: Demo; art: Art }) {
  const d = useDemo(demo);
  const herRef = useRef<SVGSVGElement | null>(null);
  const headingRef = useRef<HTMLElement | null>(null);
  const [wide, setWide] = useState(true);
  const name = demo.story.elder.roman;
  const scene = d.scene;

  useEffect(() => {
    const m = window.matchMedia("(min-width: 761px)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  useHerMotion(herRef, { mood: MOOD[scene], open: scene !== "open" && scene !== "next", levelRef: d.levelRef, wide });

  // Each new screen takes the focus, so keyboard and screen reader users start at its words.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.closest("main")?.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [scene, d.state.questionId]);

  const practiceLive = scene === "say" && d.live;

  return (
    <div className={styles.scene} data-theme={THEME[scene]} data-s={scene}>
      <Rays rain={scene === "hear"} />
      <p className="brand">Tiffin</p>
      <main className={styles.main}>
        <section key={`${scene}-${d.state.questionId ?? ""}`} className={styles.st}>
          {scene === "open" ? (
            <>
              <h1 className="big" data-size="m" ref={(el) => void (headingRef.current = el)} tabIndex={-1}>
                Every call home starts with “Tinnava?” <span className={styles.turn}>Too many end there.</span>
              </h1>
              <p className="mid">That is “Have you eaten?” in Telugu. Speak English, and they hear you in Telugu, in your own voice.</p>
              <Link className="tier go" style={{ ["--c" as string]: "var(--pink)" }} href="/talk">
                <b>Talk, or try it alone</b>
              </Link>
              <div className={styles.links}>
                <Link className="txt" href="/call?ring">
                  Practise with {name}
                </Link>
                <button type="button" className="txt" onClick={d.open}>
                  Hear her first
                </button>
                <Link className="txt" href="/ways">
                  More ways
                </Link>
              </div>
            </>
          ) : null}

          {(scene === "hear" || scene === "ans") && d.line ? (
            <>
              <p className="big" data-size={captionSize(d.line.en)} ref={(el) => void (headingRef.current = el)} tabIndex={-1}>
                {d.line.en}
              </p>
              <p className="mid">
                {d.line.roman || d.line.te}
              </p>
              <VoiceHelp d={d} />
              {scene === "hear" && !d.voiceBlocked && !d.voiceFailed ? (
                <button type="button" className={`txt ${styles.skip}`} onClick={d.skipOpening}>
                  Skip
                </button>
              ) : null}
            </>
          ) : null}

          {scene === "pick" ? (
            <div className={styles.pick}>
              <h2 className="big" ref={(el) => void (headingRef.current = el)} tabIndex={-1}>
                What would you ask her?
              </h2>
              {demo.story.questions.map((q, i) => (
                <QuestionTier key={q.id} q={q} icon={art.icons[q.id] ?? "none"} colour={QUESTION_COLOURS[i % 2]!} onChoose={() => d.choose(q.id)} />
              ))}
            </div>
          ) : null}

          {scene === "say" && d.question ? <Say d={d} question={d.question} headingRef={headingRef} /> : null}

          {scene === "next" ? (
            <>
              <h2 className="big" ref={(el) => void (headingRef.current = el)} tabIndex={-1}>
                There is always more to ask.
              </h2>
              <p className="mid">
                {d.next.roman}
                <br />
                {d.next.en}
              </p>
              <Link className="tier go" href="/call?ring" style={{ ["--c" as string]: "var(--pink)" }}>
                <b>Call her yourself</b>
              </Link>
              <div className={styles.links}>
                <Link className="txt" href="/listen">
                  Use it on a real call
                </Link>
                <Link className="txt" href="/say">
                  Say your own news
                </Link>
                {d.other ? (
                  <button type="button" className="txt" onClick={d.tryOther}>
                    Ask the other question
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </section>
      </main>
      <Her ref={herRef} className={styles.her} label={demo.story.elder.te} motif={art.motif} />
      <div className="grain" aria-hidden="true" />
      <VoiceBar voice={demo.voice} practiceLive={practiceLive} before={scene === "open"} />
    </div>
  );
}

function QuestionTier({ q, icon, colour, onChoose }: { q: Question; icon: Icon; colour: string; onChoose: () => void }) {
  return (
    <button type="button" className="tier" style={{ ["--c" as string]: colour }} onClick={onChoose}>
      {icon !== "none" ? <svg viewBox="-75 -58 150 116" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconMarkup(icon) }} /> : null}
      <span style={{ margin: 0 }}>
        <b>{q.en}</b>
        <span>
          {q.roman}
        </span>
      </span>
    </button>
  );
}

/** A calm way on when her voice cannot play by itself. */
function VoiceHelp({ d }: { d: ReturnType<typeof useDemo> }) {
  if (d.voiceFailed)
    return (
      <p className="sm" style={{ marginTop: 18 }}>
        Her voice did not load, so the words carry on by themselves.{" "}
        <button type="button" className="txt" onClick={d.goOn}>
          Go on
        </button>
      </p>
    );
  if (d.voiceBlocked)
    return (
      <button type="button" className="txt" onClick={d.resumeVoice}>
        Play her voice
      </button>
    );
  return null;
}

function Say({ d, question, headingRef }: { d: ReturnType<typeof useDemo>; question: Question; headingRef: React.RefObject<HTMLElement | null> }) {
  const p = usePractice({ demoQuestionId: question.id }, d.hearAnswer);
  const lid = useRef<LidHandle | null>(null);
  useFrame(() => lid.current?.level(p.level()), p.recording);
  useEffect(() => {
    if (!p.recording) lid.current?.level(0);
  }, [p.recording]);

  const words = question.roman.split(/\s+/);
  const result =
    p.state.phase === "result"
      ? p.state.verdict === "match"
        ? "The words we heard match your question."
        : p.state.verdict === "try_again"
          ? "Not quite the same words. Try again, a little slower."
          : "We could not hear that. Hold the lid and try again."
      : p.state.phase === "problem"
        ? p.state.problem === "denied"
          ? "The microphone is blocked. That is fine: just ask her."
          : p.state.problem === "unavailable"
            ? `${p.state.message} You can still just ask her.`
            : p.state.message || "That did not work. You can still just ask her."
        : p.state.phase === "checking"
          ? "Listening to what you said."
          : "Your recording is sent to Sarvam, a speech company, to be checked. Sarvam may keep it for some time.";

  return (
    <>
      <p className="big" data-size={sayLineSize(question.roman)} ref={(el) => void (headingRef.current = el)} tabIndex={-1}>
        {words.map((w, i) => (
          <span key={i} className={i === d.slowWord ? "now" : undefined}>
            {w}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </p>
      <p className="mid te" lang="te">
        {question.te}
      </p>
      <div className={styles.row}>
        {d.live ? (
          <LidButton
            ref={lid}
            mode="hold"
            label={p.recording ? "Let go when done" : "Hold and say it"}
            active={p.recording}
            disabled={p.state.phase === "checking"}
            onPress={p.press}
            onRelease={p.release}
            onCancel={p.cancel}
            describedBy="say-result"
          />
        ) : null}
        <div>
          {question.slowAudioUrl ? (
            <button type="button" className="txt" onClick={d.playSlow}>
              Hear it slowly
            </button>
          ) : null}
          <button type="button" className="txt" onClick={d.hearAnswer}>
            Skip, just ask her
          </button>
        </div>
      </div>
      <p id="say-result" className={`sm ${styles.result}`} role="status">
        {d.live ? result : "Saying it aloud is resting right now. You can still just ask her."}
      </p>
    </>
  );
}
