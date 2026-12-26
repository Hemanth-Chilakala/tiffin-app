"use client";

import { useEffect, useRef } from "react";
import type { Phrase } from "@/lib/contracts";
import { useFrame } from "@/lib/client/frame-loop";
import { usePractice } from "@/lib/client/hooks/use-practice";
import { sayLineSize } from "@/lib/client/text-fit";
import { Carrier } from "./art/Carrier";
import { LidButton, type LidHandle } from "./art/LidButton";
import band from "./Band.module.css";

const NOTICE = "Your recording is sent to Sarvam, a speech company, to be checked. Sarvam may keep it for some time.";

/** What to show under a line while someone practises saying it. */
export function practiceNote(st: ReturnType<typeof usePractice>["state"], live: boolean): string {
  if (!live) return "Saying it aloud is resting right now. You can still say it on the call.";
  if (st.phase === "checking") return "Listening to what you said.";
  if (st.phase === "problem") return st.problem === "denied" ? "The microphone is blocked for this page." : st.message || "That did not work.";
  if (st.phase !== "result") return NOTICE;
  if (st.verdict === "match") return "That came through. Now say it on the call.";
  return st.verdict === "try_again" ? "We heard something different. Try again, a little slower." : "We could not hear that. Hold the lid and try again.";
}

export type Slow = { play: () => void; blocked: boolean; busy: boolean; problem?: string | null; stop?: () => void };

/** One line to say aloud: big, with a slow reading to copy and the lid to hold. */
export function SayBand({ phrase, live, slow, intro }: { phrase: Phrase; live: boolean; slow: Slow | null; intro?: string }) {
  const pr = usePractice({ target: { te: phrase.te, roman: phrase.roman, en: phrase.en } });
  const lid = useRef<LidHandle | null>(null);
  useFrame(() => lid.current?.level(pr.level()), pr.recording);
  useEffect(() => {
    if (!pr.recording) lid.current?.level(0);
  }, [pr.recording]);
  return (
    <section className={band.band} data-theme="aub" aria-labelledby="say-title">
      <div className={`${band.inner} ${band.sayGrid}`}>
        <div>
          {intro ? <p className={band.intro}>{intro}</p> : null}
          <h2 id="say-title" className="big" data-size={sayLineSize(phrase.roman)}>
            {phrase.roman}
          </h2>
          <p className="mid">
            {phrase.en}
            <br />
            <span className="te" lang="te">
              {phrase.te}
            </span>
          </p>
          {slow ? (
            <button type="button" className="txt" onClick={slow.play} disabled={slow.busy}>
              {slow.blocked ? "Tap again to hear it" : "Hear it slowly"}
            </button>
          ) : null}
          <p id="practice-result" className={band.lead} role="status">
            {(pr.state.phase === "idle" ? slow?.problem : null) ?? practiceNote(pr.state, live)}
          </p>
        </div>
        {live ? (
          <Carrier
            className={band.sayCarrier}
            top={<LidButton ref={lid} mode="hold" label={pr.recording ? "Let go when done" : "Hold and say it"} active={pr.recording} disabled={pr.state.phase === "checking"} onPress={() => {
                  slow?.stop?.();
                  pr.press();
                }} onRelease={pr.release} describedBy="practice-result" />}
            tiers={[{ key: "flowers", colour: "pea" }]}
          />
        ) : null}
      </div>
    </section>
  );
}
