"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@/lib/client/frame-loop";
import { useElderRecorder } from "@/lib/client/hooks/use-elder-recorder";
import { Carrier } from "../art/Carrier";
import { LidButton, type LidHandle } from "../art/LidButton";
import { Rays } from "../art/Rays";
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
  ask: "మీకు గుర్తున్న ఒక కథ చెప్పండి. మూడు నిమిషాల వరకు చెప్పవచ్చు.",
  notice: [
    "ఇది ఈ లింక్ పంపిన వాళ్ళకే వెళ్తుంది, అదీ మీరు “పంపండి” నొక్కాకే. కుటుంబంలో మిగతా వాళ్ళు వినవచ్చో లేదో మీరే చెప్పండి. వాళ్ళు దీన్ని ఈ యాప్ నుంచి ఎప్పుడైనా తీసేయవచ్చు.",
    "రాసి, ఇంగ్లీష్‌లోకి మార్చడానికి ఇది సర్వం (Sarvam) అనే కంపెనీకి వెళ్తుంది. వాళ్ళు కొంత కాలం దాన్ని ఉంచుకోవచ్చు. మీ గొంతును మేము కాపీ చేయము.",
    "ఇష్టం లేకపోతే, ఈ పేజీ మూసేయండి. ఫర్వాలేదు.",
  ],
  start: "రికార్డింగ్ మొదలుపెట్టండి",
  starting: "ఒక్క క్షణం",
  stop: "ఆపండి",
  recording: "రికార్డ్ అవుతోంది. మాట్లాడండి.",
  left: (s: number) => `ఇంకా ${s} సెకన్లు మాత్రమే`,
  capped: "మూడు నిమిషాలు అయిపోయాయి. రికార్డింగ్ ఆగింది.",
  review: "ఒకసారి వినండి",
  listen: "వినండి",
  pause: "ఆపండి",
  send: "పంపండి",
  again: "మళ్ళీ రికార్డ్ చేయండి",
  back: "వెనక్కి",
  who: "కుటుంబంలో మిగతా వాళ్ళు కూడా వినవచ్చా?",
  whoMore: "మీరు సరే అంటే, వాళ్ళు కూడా మీ గొంతు విని, మీ కథను తమ భాషలో చదవవచ్చు.",
  whoYes: "అవును, వినవచ్చు",
  whoNo: "వద్దు, తనకి మాత్రమే",
  sending: "పంపుతున్నాం",
  sent: "మీ కథ పంపాం. చాలా ధన్యవాదాలు!",
  sentMore: "ఇప్పుడు ఈ పేజీ మూసేయవచ్చు.",
  denied: "మైక్రోఫోన్ వాడటానికి అనుమతి లేదు. పైన ఉన్న తాళం గుర్తు నొక్కి, అనుమతి ఇవ్వండి. తర్వాత మళ్ళీ నొక్కండి.",
  noMic: "మైక్రోఫోన్ పని చేయలేదు. వేరే ఫోన్‌లో ప్రయత్నించండి.",
  tooShort: "చాలా కొద్దిసేపే రికార్డ్ అయింది. మళ్ళీ ప్రయత్నించండి.",
  sendFailed: "పంపడం కుదరలేదు. ఇంటర్నెట్ ఉందో చూసి, మళ్ళీ “పంపండి” నొక్కండి.",
  linkUsed: "ఈ లింక్ ఇప్పటికే వాడేశారు. పంపిన వాళ్ళని కొత్త లింక్ అడగండి.",
  badLink: "ఈ లింక్ పూర్తిగా లేదు. పంపిన వాళ్ళని మళ్ళీ పంపమని అడగండి.",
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
    : problem === "link_used" ? T.linkUsed
    : null;
  const alert = problemText ? (
    <p className={styles.problem} role="alert">
      {problemText}
    </p>
  ) : null;
  const painted = [{ key: "a", colour: "pea" }, { key: "b", colour: "aub" }] as const;
  const recording = phase === "recording";
  const intro = !!r.token && (phase === "intro" || phase === "asking");

  return (
    <div className={styles.page} data-theme={recording ? "brick" : "mari"} lang="te">
      <Rays center="middle" />
      <div className="grain" aria-hidden="true" />
      <main className={styles.main}>
        {!r.token ? (
          <h1 className={styles.say}>{T.badLink}</h1>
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
              <h1 className={styles.say} role="status">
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
              <h1 className={styles.say}>{asking ? T.who : T.review}</h1>
              {asking ? <p className={styles.text}>{T.whoMore}</p> : null}
              <button
                type="button"
                className={`txt ${styles.again}`}
                onClick={() => {
                  setAsking(false);
                  if (!asking) void r.start();
                }}
                disabled={phase === "sending"}
              >
                {asking ? T.back : T.again}
              </button>
              {capped && !asking ? <p className={styles.problem}>{T.capped}</p> : null}
              {alert}
            </div>
            <audio ref={r.audioRef} src={r.clipUrl} onEnded={r.onPlaybackEnded} preload="auto" />
            <Carrier
              className={styles.carrier}
              tiers={
                phase === "sending"
                  ? [painted[0], { key: "send", colour: "pink", te: T.sending }]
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
              The notice says the story goes only to whoever sent her this link, and only after she presses send; she then decides whether the rest of the family may hear it and read it in their own languages; it is sent to Sarvam, a speech company, to be processed and may be kept there for some time; her voice is never copied; it can be deleted from Tiffin; and she can say no by closing the page.
            </p>
          </details>
        </section>
      ) : null}
    </div>
  );
}
