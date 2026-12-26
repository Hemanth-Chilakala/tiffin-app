"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@/lib/client/frame-loop";
import { useElderRecorder } from "@/lib/client/hooks/use-elder-recorder";
import { Carrier } from "../art/Carrier";
import { LidButton, type LidHandle } from "../art/LidButton";
import { Rays } from "../art/Rays";
import { useStepFocus } from "../use-step-focus";
import styles from "./ElderRecorder.module.css";

/*
 * Every Telugu sentence on this page needs a check by a fluent speaker before real use.
 * One sentence, one huge lid button on a tiffin, and a three-line notice that keeps every fact she should know:
 * who gets it, that nothing goes before "send", that she decides if the rest of the family may hear it, that it can be removed from Tiffin,
 * that it is sent to Sarvam and may be kept there for a while, that her voice is never copied,
 * and that she can simply say no. After recording, the two tiers are the two choices: listen, or send.
 * Sending asks one more thing, who may hear it, again with one tier for each answer.
 */
const T = {
  ask: "మీకు గుర్తున్న ఓ కథ చెప్పండి. మూడు నిమిషాల దాకా చెప్పొచ్చు.",
  notice: [
    "“పంపండి” నొక్కి, ఎవరు వినొచ్చో మీరు ఎంచుకున్నాకే మీ కథ వెళ్తుంది. మీ కోసం ఈ లింక్ తీసుకున్నవాళ్లు మీ కథ వినొచ్చు. వాళ్లే దీన్ని టిఫిన్ నుంచి ఎప్పుడైనా తీసేయొచ్చు.",
    "మీ మాటలు రాసి, ఇంగ్లీషులోకి మార్చడానికి రికార్డింగ్‌ని సర్వం (Sarvam) అనే కంపెనీకి పంపుతాం. వాళ్లు దాన్ని కొంతకాలం ఉంచుకోవచ్చు. మీ గొంతును అనుకరించి మేము కొత్త మాటలు తయారు చేయం.",
    "మీకు ఇష్టం లేకపోతే ఈ పేజీ మూసేయండి. ఏం పర్లేదు.",
  ],
  start: "రికార్డింగ్ మొదలుపెట్టండి",
  starting: "ఒక్క క్షణం",
  stop: "ఆపండి",
  recording: "రికార్డింగ్ మొదలైంది. ఇప్పుడు చెప్పండి.",
  left: (s: number) => `ఇంకా ${s} సెకన్లే ఉన్నాయి`,
  capped: "మూడు నిమిషాలయ్యాయి. రికార్డింగ్ ఆగింది.",
  review: "ఒకసారి వినండి",
  listen: "వినండి",
  pause: "ఆపండి",
  send: "పంపండి",
  again: "మళ్లీ రికార్డ్ చేయండి",
  back: "వెనక్కి",
  who: "మీ కుటుంబంలో మిగతావాళ్లు కూడా మీ కథ వినొచ్చా?",
  whoMore: "మీరు సరేనంటే కుటుంబానికి వేరే లింక్ ఇవ్వొచ్చు. ఆ లింక్ ఉన్న ఎవరైనా మీ కథ విని, తమ భాషలో చదవొచ్చు. కింద ఏది నొక్కినా మీ కథ వెళ్తుంది.",
  whoYes: "అవును, వినొచ్చు",
  whoNo: "వద్దు, పంచకండి",
  sending: "పంపుతున్నాం",
  sent: "మీ కథ పంపాం. ధన్యవాదాలు!",
  sentMore: "ఇప్పుడు ఈ పేజీ మూసేయొచ్చు.",
  denied: "ఈ పేజీకి మైక్ వాడే అనుమతి లేదు. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతి ఇచ్చి మళ్లీ ప్రయత్నించండి.",
  noMic: "మైక్ పని చేయడం లేదు. మరోసారి ప్రయత్నించండి.",
  tooShort: "మూడు సెకన్ల కంటే తక్కువే రికార్డ్ అయింది. ఇంకాస్త సేపు మాట్లాడండి.",
  sendFailed: "పంపడం కుదరలేదు. ఇంటర్నెట్ ఉందో చూసి, కింద మీకు కావాల్సిన బటన్ మళ్లీ నొక్కండి.",
  approveFailed: "మీ రికార్డింగ్ చేరింది కానీ, పంపడం పూర్తి కాలేదు. కింద మళ్లీ నొక్కండి.",
  sendAgain: "మళ్లీ పంపండి",
  linkUsed: "ఈ లింక్ ఇప్పుడు పని చేయడం లేదు. మీకు పంపినవాళ్లని కొత్త లింక్ అడగండి.",
  badLink: "లింక్ మొత్తం రాలేదు. పంపినవాళ్లని మళ్లీ పంపమని అడగండి.",
};

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function ElderRecorder({ storyId }: { storyId: string }) {
  const r = useElderRecorder(storyId);
  const { phase, problem, capped } = r.state;
  const lid = useRef<LidHandle | null>(null);
  /** She has pressed send, and is asked who may hear it. */
  const [asking, setAsking] = useState(false);
  useStepFocus(r.token === undefined ? null : r.closed ? "closed" : phase === "asking" ? "intro" : asking && phase === "review" ? "consent" : phase);
  useFrame(() => lid.current?.level(r.level()), phase === "recording");
  useEffect(() => {
    if (phase !== "recording") lid.current?.level(0);
  }, [phase]);

  if (r.token === undefined) return <div className={styles.page} data-theme="mari" lang="te" />;

  const problemText =
    problem === "denied" ? T.denied
    : problem === "no_mic" ? T.noMic
    : problem === "too_short" ? T.tooShort
    : problem === "send_failed" ? T.sendFailed
    : problem === "approve_failed" ? T.approveFailed
    : problem === "link_used" ? T.linkUsed
    : null;
  const alert = problemText ? (
    <p className={styles.problem} role="alert">
      {problemText}
    </p>
  ) : null;
  const painted = [{ key: "a", colour: "pea" }, { key: "b", colour: "aub" }] as const;
  const recording = phase === "recording";
  /** It reached Tiffin, her choice is kept, and only the last step has to be tried again. */
  const unsent = problem === "approve_failed";
  const intro = !!r.token && !r.closed && (phase === "intro" || phase === "asking");

  return (
    <div className={styles.page} data-theme={recording ? "brick" : "mari"} lang="te">
      <Rays center="middle" />
      <div className="grain" aria-hidden="true" />
      <main className={styles.main}>
        {!r.token ? (
          <h1 className={styles.say}>{T.badLink}</h1>
        ) : r.closed ? (
          <>
            <h1 className={styles.say}>
              {T.linkUsed}
            </h1>
            <Carrier className={styles.carrier} tiers={[...painted]} />
          </>
        ) : phase === "sent" ? (
          <>
            <div>
              <h1 className={styles.say}>{T.sent}</h1>
              <p className={styles.text}>{T.sentMore}</p>
            </div>
            <Carrier className={styles.carrier} tiers={[...painted]} />
          </>
        ) : intro ? (
          <>
            <div>
              <h1 className={styles.say}>{T.ask}</h1>
              {alert}
            </div>
            <Carrier
              className={styles.carrier}
              top={<LidButton mode="tap" lang="te" label={phase === "asking" ? T.starting : T.start} onTap={() => void r.start()} disabled={phase === "asking"} />}
              tiers={[painted[0]]}
            />
          </>
        ) : recording ? (
          <>
            <div>
              <h1 className={styles.say}>
                {T.recording}
              </h1>
              <p className={styles.clock} lang="en">
                {clock(r.elapsedMs)} <span>/ 3:00</span>
              </p>
              {r.secondsLeft !== null ? (
                <p className={styles.problem} role="alert">
                  {T.left(r.secondsLeft)}
                </p>
              ) : null}
            </div>
            <Carrier className={styles.carrier} top={<LidButton ref={lid} mode="tap" lang="te" label={T.stop} active onTap={r.stop} />} tiers={[painted[0]]} />
          </>
        ) : r.clipUrl ? (
          <>
            <div>
              <h1 className={styles.say}>{unsent ? T.sendAgain : asking ? T.who : T.review}</h1>
              {asking && !unsent ? <p className={styles.text}>{T.whoMore}</p> : null}
              {unsent ? null : <button
                type="button"
                className={`txt ${styles.again}`}
                onClick={() => {
                  setAsking(false);
                  if (!asking) void r.start();
                }}
                disabled={phase === "sending"}
              >
                {asking ? T.back : T.again}
              </button>}
              {capped && !asking ? <p className={styles.problem}>{T.capped}</p> : null}
              {alert}
            </div>
            <audio ref={r.audioRef} src={r.clipUrl} onEnded={r.onPlaybackEnded} preload="auto" />
            <Carrier
              className={styles.carrier}
              tiers={
                phase === "sending"
                  ? [painted[0], { key: "send", colour: "pink", te: T.sending }]
                  : unsent
                    ? [painted[0], { key: "send", colour: "pink", te: T.sendAgain, onClick: () => void r.retrySend() }]
                  : asking
                    ? [
                        { key: "yes", colour: "pea", te: T.whoYes, onClick: () => void r.send(true) },
                        { key: "no", colour: "pink", te: T.whoNo, onClick: () => void r.send(false) },
                      ]
                    : [
                        { key: "listen", colour: "pea", te: r.playing ? T.pause : T.listen, onClick: r.togglePlay },
                        { key: "send", colour: "pink", te: T.send, onClick: () => setAsking(true) },
                      ]
              }
            />
          </>
        ) : null}
      </main>

      {intro ? (
        <section className={styles.notice}>
          {T.notice.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <details lang="en">
            <summary>In English, for whoever is helping</summary>
            <p>
              Your story is sent after you tap Send and choose who can hear it. The person who created this link for you can listen and delete it from Tiffin. If you allow sharing, anyone with the family link can listen and read a translation. Sarvam receives the recording to write down and translate your words and may keep it for a while. Tiffin won&apos;t imitate your voice. You can decline by closing this page before sending.
            </p>
          </details>
        </section>
      ) : null}
    </div>
  );
}
