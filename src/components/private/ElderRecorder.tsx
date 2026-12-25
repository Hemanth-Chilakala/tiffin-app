"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@/lib/client/frame-loop";
import { useElderRecorder } from "@/lib/client/hooks/use-elder-recorder";
import { Carrier } from "../art/Carrier";
import { LidButton, type LidHandle } from "../art/LidButton";
import { Rays } from "../art/Rays";
import styles from "./ElderRecorder.module.css";

/*
 * Every Telugu sentence on this page needs a check by a fluent speaker before real use.
 * One sentence, one huge lid button on a tiffin, and a three-line notice that keeps every fact she should know:
 * who gets it, that nothing goes before "send", that it can be removed from Tiffin,
 * that it is sent to Sarvam and may be kept there for a while, that her voice is never copied,
 * and that she can simply say no. After recording, the two tiers are the two choices: listen, or send.
 */
const T = {
  ask: "మీకు గుర్తున్న ఒక కథ చెప్పండి. మూడు నిమిషాల వరకు చెప్పవచ్చు.",
  notice: [
    "ఇది మీ మనవడికి లేదా మనవరాలికి మాత్రమే. మీరు “పంపండి” నొక్కాకే వెళ్తుంది. వాళ్ళు దీన్ని ఈ యాప్ నుంచి ఎప్పుడైనా తీసేయవచ్చు.",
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
              <h1 className={styles.say}>{T.review}</h1>
              <button type="button" className={`txt ${styles.again}`} onClick={() => void r.start()} disabled={phase === "sending"}>
                {T.again}
              </button>
              {capped ? <p className={styles.problem}>{T.capped}</p> : null}
              {alert}
            </div>
            <audio ref={r.audioRef} src={r.clipUrl} onEnded={r.onPlaybackEnded} preload="auto" />
            <Carrier
              className={styles.carrier}
              tiers={[
                { key: "listen", colour: "pea", te: r.playing ? T.pause : T.listen, onClick: r.togglePlay, disabled: phase === "sending" },
                { key: "send", colour: "pink", te: phase === "sending" ? T.sending : T.send, onClick: () => void r.send(), disabled: phase === "sending" },
              ]}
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
              The notice says the story goes only to her grandchild and only after she presses send; it is sent to Sarvam, a speech company, to be processed and may be kept there for some time; her voice is never copied; it can be deleted from Tiffin; and she can say no by closing the page.
            </p>
          </details>
        </section>
      ) : null}
    </div>
  );
}
