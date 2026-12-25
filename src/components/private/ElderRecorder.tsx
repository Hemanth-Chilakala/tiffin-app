"use client";

import { useElderRecorder } from "@/lib/client/hooks/use-elder-recorder";
import { Carrier } from "../Carrier";
import styles from "./ElderRecorder.module.css";

/*
 * Every Telugu sentence on this page needs a check by a fluent speaker before real use.
 * One sentence, one button, and a three-line notice that keeps every fact she should know:
 * who gets it, that nothing goes before "send", that it can be removed from Tiffin,
 * that it is sent to Sarvam and may be kept there for a while, that her voice is never copied,
 * and that she can simply say no.
 */
const T = {
  ask: "మీకు గుర్తున్న ఒక కథ, మూడు నిమిషాల వరకు, మీ గొంతులో చెప్పండి.",
  notice: [
    "ఇది మీ మనవడికి లేదా మనవరాలికి మాత్రమే. మీరు “పంపండి” నొక్కాకే వెళ్తుంది. వాళ్ళు దీన్ని టిఫిన్ నుంచి ఎప్పుడైనా తీసేయవచ్చు.",
    "రాసి, ఇంగ్లీష్‌లోకి మార్చడానికి ఇది సర్వం (Sarvam) అనే కంపెనీకి వెళ్తుంది. వాళ్ళు కొంత కాలం దాచుకోవచ్చు. మీ గొంతును మేము నకలు చేయము.",
    "ఇష్టం లేకపోతే, ఈ పేజీ మూసేయండి. ఫర్వాలేదు.",
  ],
  start: "రికార్డ్ మొదలుపెట్టండి",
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
  sent: "పంపాం. ధన్యవాదాలు!",
  sentMore: "ఇప్పుడు ఈ పేజీ మూసేయవచ్చు.",
  denied: "మైక్రోఫోన్‌కి అనుమతి లేదు. పైన ఉన్న తాళం గుర్తు నొక్కి, మైక్రోఫోన్‌ను అనుమతించండి. తర్వాత మళ్ళీ నొక్కండి.",
  noMic: "మైక్రోఫోన్ పని చేయలేదు. వేరే ఫోన్‌లో ప్రయత్నించండి.",
  tooShort: "రికార్డింగ్ చాలా చిన్నగా ఉంది. మళ్ళీ ప్రయత్నించండి.",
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

  if (r.token === undefined) return <div className={styles.page} lang="te" />;

  const problemText =
    problem === "denied" ? T.denied
    : problem === "no_mic" ? T.noMic
    : problem === "too_short" ? T.tooShort
    : problem === "send_failed" ? T.sendFailed
    : problem === "link_used" ? T.linkUsed
    : null;
  const reached = phase === "sent" ? 3 : phase === "review" || phase === "sending" ? 2 : phase === "recording" ? 1 : 0;

  return (
    <div className={styles.page} lang="te">
      <div className={styles.mark}>
        <Carrier tiers={3} width={64} open={phase === "sent"} reached={reached} />
      </div>
      <h1 className={styles.title}>{phase === "sent" ? T.sent : T.ask}</h1>

      {!r.token ? (
        <p className={styles.problem}>{T.badLink}</p>
      ) : phase === "sent" ? (
        <p className={styles.big}>{T.sentMore}</p>
      ) : (
        <>
          {problemText ? (
            <p className={styles.problem} role="alert">
              {problemText}
            </p>
          ) : null}

          {phase === "intro" || phase === "asking" ? (
            <>
              <button type="button" className={styles.record} onClick={() => void r.start()} disabled={phase === "asking"}>
                <span className={styles.dot} aria-hidden="true" />
                {phase === "asking" ? T.starting : T.start}
              </button>
              <div className={styles.notice}>
                {T.notice.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </>
          ) : null}

          {phase === "recording" ? (
            <div className={styles.block}>
              <p className={styles.big} role="status">
                {T.recording}
              </p>
              <p className={styles.clock}>
                {clock(r.elapsedMs)} <span className={styles.of}>/ 3:00</span>
              </p>
              {r.secondsLeft !== null ? (
                <p className={styles.warn} role="alert">
                  {T.left(r.secondsLeft)}
                </p>
              ) : null}
              <button type="button" className={`${styles.record} ${styles.stop}`} onClick={r.stop}>
                <span className={styles.square} aria-hidden="true" />
                {T.stop}
              </button>
            </div>
          ) : null}

          {(phase === "review" || phase === "sending") && r.clipUrl ? (
            <div className={styles.block}>
              {capped ? <p className={styles.problem}>{T.capped}</p> : null}
              <p className={styles.big}>{T.review}</p>
              <audio ref={r.audioRef} src={r.clipUrl} onEnded={r.onPlaybackEnded} preload="auto" />
              <button type="button" className={styles.secondary} onClick={r.togglePlay} disabled={phase === "sending"}>
                {r.playing ? T.pause : T.listen}
              </button>
              <div className={styles.choices}>
                <button type="button" className={styles.record} onClick={() => void r.send()} disabled={phase === "sending"}>
                  {phase === "sending" ? T.sending : T.send}
                </button>
                <button type="button" className={styles.secondary} onClick={() => void r.start()} disabled={phase === "sending"}>
                  {T.again}
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <p className={styles.helper} lang="en">
        For whoever is helping: the notice says the story goes only to her grandchild and only after she presses send; it is sent to Sarvam, a speech company, to be processed and may be kept there for some time; her voice is never copied; it can be deleted from Tiffin; and she can say no by closing the page.
      </p>
    </div>
  );
}
