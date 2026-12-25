"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import type { Demo, Question } from "@/lib/contracts";
import { isReached } from "@/lib/client/demo-flow";
import { useDemo } from "@/lib/client/hooks/use-demo";
import { CaptionLines } from "../CaptionLines";
import { Carrier } from "../Carrier";
import { PhraseView } from "../PhraseView";
import { PracticeBox } from "../PracticeBox";
import { Tier } from "../Tier";
import { VoiceLabel } from "../VoiceLabel";
import styles from "./DemoExperience.module.css";

const TIERS = 5;

export function DemoExperience({ demo }: { demo: Demo }) {
  const d = useDemo(demo);
  const { state, audio, question, answer, other, reachedCount } = d;
  const tierRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const name = demo.story.elder.roman;

  // Each new tier slides into view as it opens.
  const reveal = useCallback((key: string) => {
    requestAnimationFrame(() => {
      const el = tierRefs.current[key];
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }, []);

  useEffect(() => {
    if (state.step !== "closed") reveal(state.step === "end" ? "answer" : state.step);
  }, [state.step, reveal]);

  useEffect(() => {
    if (state.nextShown && state.step === "answer") reveal("next");
  }, [state.nextShown, state.step, reveal]);

  const closed = state.step === "closed";

  return (
    <div className={[styles.demo, closed ? styles.isClosed : styles.isOpen].join(" ")}>
      <div className={styles.labelBar}>
        <VoiceLabel voice={demo.voice} />
      </div>

      <div className={styles.layout}>
        <aside className={styles.side}>
          <div className={styles.carrierWrap}>
            <Carrier tiers={TIERS} reached={reachedCount} open={!closed} width={closed ? 260 : 170} title={`Tiffin carrier, ${reachedCount} of ${TIERS} tiers open`} />
          </div>
        </aside>

        <div className={styles.main}>
          <header className={styles.hero}>
            <p className={styles.kicker}>Try a conversation with {name}</p>
            <h1 className={styles.title}>
              {name} told a story in Telugu. <em>Ask her what happened next.</em>
            </h1>
            {closed ? (
              <>
                <p className={styles.lede}>
                  Hear her, choose a question, and hear what she said back. About 30 seconds, with English captions. No sign-up, no microphone needed.
                </p>
                <button type="button" className={`btn ${styles.start}`} onClick={d.open}>
                  Hear {name}
                </button>
              </>
            ) : null}
          </header>

          {isReached(state, "opening") ? (
            <div ref={(el) => void (tierRefs.current.opening = el)} className={styles.anchor}>
              <Tier n={1} label={`${name} remembers`} current={state.step === "opening"}>
                <CaptionLines
                  segments={demo.opening.segments}
                  timeMs={d.clipTime(demo.opening)}
                  onSeek={d.seekOpening}
                  reveal={state.step === "opening" ? "started" : "all"}
                  label={`What ${name} says`}
                />
                <PlayerNote status={audio.status} active={audio.src === demo.opening.audioUrl} onResume={() => void audio.resume()} />
                {state.step === "opening" ? (
                  <button type="button" className="btn-plain small" onClick={d.skipOpening}>
                    Skip to the questions
                  </button>
                ) : null}
              </Tier>
            </div>
          ) : null}

          {isReached(state, "choose") ? (
            <div ref={(el) => void (tierRefs.current.choose = el)} className={styles.anchor}>
              <Tier n={2} label="What would you ask her?" current={state.step === "choose"}>
                <p className="muted">She left two things open. Pick the one you really want to know.</p>
                <div className={styles.choices}>
                  {demo.story.questions.map((q) => (
                    <Choice
                      key={q.id}
                      q={q}
                      chosen={state.questionId === q.id}
                      disabled={state.step !== "choose"}
                      onChoose={() => d.choose(q.id)}
                    />
                  ))}
                </div>
              </Tier>
            </div>
          ) : null}

          {isReached(state, "say") && question ? (
            <div ref={(el) => void (tierRefs.current.say = el)} className={styles.anchor}>
              <Tier n={3} label="Say it to her" current={state.step === "say"}>
                <PhraseView phrase={question} />
                <div className={styles.sayRow}>
                  {question.slowAudioUrl ? (
                    <button type="button" className="btn btn-quiet" onClick={d.playSlow} disabled={state.step !== "say"}>
                      Hear it slowly
                    </button>
                  ) : null}
                </div>
                {state.step === "say" ? (
                  <>
                    <PracticeBox key={question.id} target={{ demoQuestionId: question.id }} live={d.live} onMatch={d.hearAnswer} />
                    <button type="button" className={`btn ${styles.through}`} onClick={d.hearAnswer}>
                      Hear her answer
                    </button>
                  </>
                ) : null}
              </Tier>
            </div>
          ) : null}

          {isReached(state, "answer") && question && answer ? (
            <div ref={(el) => void (tierRefs.current.answer = el)} className={styles.anchor}>
              <Tier n={4} label={`${name}'s answer`} current={state.step === "answer" && !state.nextShown}>
                <p className="small muted">Recorded earlier, in answer to &ldquo;{question.en}&rdquo;</p>
                <CaptionLines
                  segments={answer.segments}
                  timeMs={d.clipTime(answer)}
                  onSeek={d.seekAnswer}
                  reveal={state.step === "answer" ? "started" : "all"}
                  label={`What ${name} answered`}
                />
                <PlayerNote status={audio.status} active={audio.src === answer.audioUrl} onResume={() => void audio.resume()} />
              </Tier>
            </div>
          ) : null}

          {state.nextShown ? (
            <div ref={(el) => void (tierRefs.current.next = el)} className={styles.anchor}>
              <Tier n={5} label="Next time, you could ask" current={state.nextShown}>
                <PhraseView phrase={demo.next} size="medium" />
                <p className="small muted" style={{ marginTop: "0.75rem" }}>
                  {demo.next.whyEn}
                </p>
              </Tier>
            </div>
          ) : null}

          {state.step === "end" ? (
            <footer className={styles.end}>
              {other ? (
                <button type="button" className="btn-plain" onClick={d.tryOther}>
                  Ask the other question instead
                </button>
              ) : null}
              <p className={styles.quiet}>
                Tiffin does this with your own family&apos;s stories, privately.{" "}
                <Link href="/start">Try it with yours</Link>
              </p>
            </footer>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Choice({ q, chosen, disabled, onChoose }: { q: Question; chosen: boolean; disabled: boolean; onChoose: () => void }) {
  return (
    <button type="button" className={[styles.choice, chosen ? styles.chosen : ""].join(" ")} onClick={onChoose} disabled={disabled} aria-pressed={chosen}>
      <span className={styles.choiceRoman}>{q.roman}</span>
      <span className={styles.choiceEn}>{q.en}</span>
      <span className={styles.choiceWhy}>{q.whyEn}</span>
    </button>
  );
}

function PlayerNote({ status, active, onResume }: { status: string; active: boolean; onResume: () => void }) {
  if (!active) return null;
  if (status === "blocked" || status === "paused")
    return (
      <button type="button" className="btn btn-quiet" onClick={onResume} style={{ marginTop: "0.75rem" }}>
        Play her voice
      </button>
    );
  if (status === "error") return <p className="note small">Her voice could not load. The words are above.</p>;
  return null;
}
