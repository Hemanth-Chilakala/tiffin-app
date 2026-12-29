"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Carrier } from "@/components/art/Carrier";
import { Her } from "@/components/art/Her";
import { LidButton, type LidHandle } from "@/components/art/LidButton";
import { Rays } from "@/components/art/Rays";
import demo from "@/components/demo/DemoExperience.module.css";
import { CopyLink } from "@/components/private/CopyLink";
import { useStepFocus } from "@/components/use-step-focus";
import bar from "@/components/VoiceBar.module.css";
import { BUSY, SHORT_LINE, STARTERS, YOUNG } from "@/content/talk";
import type { TalkState, TalkTurn } from "@/lib/contracts";
import { useFrame } from "@/lib/client/frame-loop";
import { useHerMotion, type Mood } from "@/lib/client/hooks/use-her-motion";
import { captionSize, isGrandmother, sayLineSize } from "@/lib/client/text-fit";
import type { TalkPhone } from "./phone";
import styles from "./YoungTalk.module.css";

type Look = "read" | "wait" | "talk" | "hear" | "over";
const THEME: Record<Look, string> = { read: "aub", wait: "mari", talk: "aub", hear: "pea", over: "mari" };
/** Shared layout names from the demo, so her size and place follow the same rules. */
const AS: Record<Look, string> = { read: "say", wait: "next", talk: "say", hear: "next", over: "next" };
const MOOD: Record<Look, Mood> = { read: "listen", wait: "rest", talk: "listen", hear: "talk", over: "rest" };

/** The young one's phone: read a line, send the link, then talk. The newest thing said is always the biggest thing on the screen. */
export function YoungTalk({ phone, invite }: { phone: TalkPhone; invite: { url: string; whatsapp: string } | null }) {
  const { state, doing } = phone;
  const lid = useRef<LidHandle | null>(null);
  const her = useRef<SVGSVGElement | null>(null);
  const [wide, setWide] = useState(true);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 761px)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  const gone = phone.connection !== "ok" && phone.connection !== "trying";
  const name = state?.elder.roman ?? "Ammamma";
  const alone = state?.mode === "alone";
  const last = state?.turns.at(-1) ?? null;
  const hearing = phone.playing ? (state?.turns.find((t) => t.id === phone.playing?.turnId) ?? null) : null;
  const shown = hearing ?? last;
  const look: Look = gone ? "over"
    : doing === "needs_voice" || (doing === "asking_mic" && !state?.young.voiceReady) || doing === "reading" || doing === "checking_voice" ? "read"
    : doing === "waiting_for_them" && !state?.turns.length ? "wait"
    : hearing ? "hear"
    : "talk";
  const recording = doing === "recording" || doing === "reading";
  useFrame(() => lid.current?.level(phone.level()), recording);
  useHerMotion(her, { mood: hearing?.from === "young" ? "curious" : MOOD[look], open: look === "hear" || look === "talk", levelRef: phone.voiceLevel, wide });
  // Moving the focus would let go of a lid held with the keyboard.
  useStepFocus(doing === "recording" || doing === "asking_mic" ? null : state || gone ? `${look}-${shown?.id ?? ""}-${shown?.status ?? ""}` : null);

  const trouble = phone.trouble ? (phone.message ?? (look === "read" && phone.trouble === "too_short" ? SHORT_LINE.en : YOUNG.trouble[phone.trouble])) : null;
  const figure = !state || isGrandmother(state.elder) ? (
    <Her ref={her} className={demo.her} label={state?.elder.te ?? "అమ్మమ్మ"} motif="flowers" />
  ) : (
    <div className={`${demo.her} ${styles.other}`}>
      <Carrier className={styles.carrier} tiers={[{ key: "n", colour: "pea", te: state.elder.te }, { key: "f", colour: "brick" }]} />
    </div>
  );

  let body: ReactNode;
  if (gone) body = <Over state={state} connection={phone.connection} />;
  else if (!state)
    body = (
      <>
        <h1 className="big" data-size="m">Finding your talk.</h1>
        {trouble ? <p className="mid" role="alert">{trouble}</p> : null}
      </>
    );
  else if (look === "read")
    body = (
      <>
        <h1 className={`sm ${styles.kicker}`}>Read this aloud, as you would at home</h1>
        <p className={`big ${styles.line}`} data-size="xs">{state.line?.text ?? "Listening to how you sound."}</p>
        <div className={`${demo.row} ${styles.readRow}`}>
          <LidButton
            ref={lid}
            mode="tap"
            label={doing === "reading" ? "Stop when done" : doing === "checking_voice" || doing === "asking_mic" ? "One moment" : "Start reading"}
            active={doing === "reading"}
            disabled={doing === "checking_voice" || doing === "asking_mic"}
            onTap={doing === "reading" ? phone.stopReading : phone.startReading}
            describedBy="talk-note"
          />
          {doing === "needs_voice" && phone.canRetry && phone.retry ? <button type="button" className="txt" onClick={phone.retry}>Send it again</button> : null}
        </div>
        <Note text={trouble ?? (phone.secondsLeft !== null ? `${phone.secondsLeft} seconds left` : doing === "asking_mic" ? "Say yes to the microphone, then read." : doing === "checking_voice" ? "Learning how you sound." : "Reading it aloud is your yes to a copy of your voice, for this talk only.")} alert={!!trouble} />
      </>
    );
  else if (look === "wait")
    body = (
      <>
        <h1 className="big" data-size="m">{state.elder.joined ? `${name} is here.` : `Now bring ${name} in.`}</h1>
        <p className="mid" role="status">
          {state.elder.joined ? "They read one line too, so you can hear them in their own voice. You can talk as soon as that is done." : "Send this link. It opens in Telugu, with no app and no sign in. Keep this page open."}
        </p>
        {invite && !state.elder.joined ? (
          <>
            <a className="tier go" style={{ ["--c" as string]: "var(--pea)" }} href={invite.whatsapp} target="_blank" rel="noopener noreferrer">
              <b>Send on WhatsApp</b>
            </a>
            <CopyLink id="talk-link" label="Copy the link" url={invite.url} />
          </>
        ) : null}
        {trouble ? <Note text={trouble} alert /> : null}
      </>
    );
  else
    body = (
      <>
        {/* Only the words change with each turn. The lid stays the same button, so a finger already on it keeps its hold. */}
        <div key={`${shown?.id ?? ""}-${shown?.status ?? ""}`} className={demo.st}>
          <Latest turn={shown} phone={phone} name={name} alone={!!alone} />
        </div>
        <div className={demo.row}>
          <LidButton
            ref={lid}
            mode="hold"
            label={doing === "recording" ? "Let go when done" : doing === "sending" ? "One moment" : "Hold and talk"}
            active={doing === "recording"}
            disabled={doing === "sending" || doing === "waiting_for_them" || (alone && !!last && last.status === "working")}
            onPress={phone.press}
            onRelease={phone.release}
            onCancel={phone.cancel}
            describedBy={look === "hear" || (doing === "ready" && shown?.question) ? undefined : "talk-note"}
          />
          <div>
            {phone.canRetry && phone.retry ? <button type="button" className="txt" onClick={phone.retry}>Send it again</button> : null}
            {phone.tapToHear ? <button type="button" className="txt" onClick={phone.resume}>Tap to hear</button> : null}
            {look === "talk" && shown?.status === "ready" ? (
              <button type="button" className="txt" disabled={BUSY.has(doing)} onClick={() => phone.replay(shown.id, "voice")}>
                {shown.from === "young" ? "Hear yourself" : "Hear it again"}
              </button>
            ) : null}
            {look === "talk" && shown?.from === "elder" && shown.status === "ready" && !shown.own ? (
              <button type="button" className="txt" disabled={BUSY.has(doing)} onClick={() => phone.replay(shown.id, "original")}>
                {isGrandmother(state.elder) ? "Hear her Telugu" : "Hear the Telugu"}
              </button>
            ) : null}
          </div>
        </div>
        {/* While someone is heard, their words and the lid are enough. */}
        {(look === "hear" || (look === "talk" && doing === "ready" && shown?.question)) && !trouble ? null : <Note
          alert={!!trouble}
          text={trouble ?? (phone.secondsLeft !== null ? `${phone.secondsLeft} seconds left` : doing === "asking_mic" ? "Say yes to the microphone, then hold the lid again." : doing === "sending" ? "Putting it in Telugu, in your voice." : `English is fine. If you say it in Telugu, ${name} hears you, not a copy.`)}
        />}
      </>
    );

  return (
    <div className={demo.scene} data-theme={THEME[look]} data-s={AS[look]}>
      <Rays />
      <Link className="brand" href="/">Tiffin</Link>
      {state && !gone ? (
        <div className={styles.end}>
          {sure ? (
            <>
              <button type="button" className="txt" onClick={() => setSure(false)}>Keep talking</button>
              <button type="button" className="txt" onClick={phone.end}>End and delete</button>
            </>
          ) : (
            <button type="button" className="txt" onClick={() => setSure(true)}>End</button>
          )}
        </div>
      ) : null}
      <main className={demo.main}>
        <section key={look === "hear" ? "talk" : look} className={look === "hear" || look === "talk" ? undefined : demo.st}>{body}</section>
      </main>
      {figure}
      <div className="grain" aria-hidden="true" />
      <p className={`${bar.voice} ${look === "talk" || look === "read" ? bar.dark : ""}`} role="note">
        <span>
          {phone.endedHere ? `Deleted from Tiffin. Sarvam, the speech company, may keep it for some time${alone ? ". Ammamma is made up" : ""}` : alone ? "Ammamma is made up. Sarvam, a speech company, may keep your voice for some time" : "Copied voices. Sarvam, a speech company, may keep recordings for some time"}
        </span>
      </p>
    </div>
  );
}

function Note({ text, alert }: { text: string; alert: boolean }) {
  return (
    <p id="talk-note" className={`sm ${demo.result} ${alert ? styles.alert : ""}`} role={alert ? "alert" : "status"}>
      {text}
    </p>
  );
}

/** The newest turn, from the young one's side. */
function Latest({ turn, phone, name, alone }: { turn: TalkTurn | null; phone: TalkPhone; name: string; alone: boolean }) {
  if (!turn)
    return (
      <>
        <h1 className="big" data-size="m">Say something to {name}, in English.</h1>
        {alone ? <p className="mid">Like “{STARTERS[0]}” You will hear yourself say it in Telugu.</p> : <p className="mid">{name} hears it in Telugu, in your voice.</p>}
      </>
    );
  if (turn.from === "young") {
    if (turn.status === "working") return <h1 className="big" data-size="m">Putting it in Telugu.</h1>;
    if (turn.status === "again" || !turn.heard || (!turn.said && !turn.own))
      return (
        <>
          <h1 className="big" data-size="m">Say that once more.</h1>
          <p className="mid">{YOUNG.again[turn.reason ?? "failed"]}</p>
          {turn.heard ? <p className={`sm ${styles.was}`}>Heard: {turn.heard.text}</p> : null}
        </>
      );
    const telugu = turn.own ? turn.heard : turn.said;
    const words = telugu?.roman ?? telugu?.text ?? "";
    return (
      <>
        <h1 className={`sm ${styles.kicker}`}>{turn.own ? `You said it yourself, so ${name} hears your real voice` : phone.playing ? "This is you, in Telugu" : `${name} hears you say`}</h1>
        <p className="big" data-size={captionSize(words)}>{words}</p>
        <p className="mid">{turn.own ? (turn.said?.text ?? "The meaning was not certain, so only your voice is played.") : (turn.backEn ?? turn.heard.text)}</p>
      </>
    );
  }
  if (turn.status === "working") return <h1 className="big" data-size="m">{alone ? "She is thinking." : `${name} is talking.`}</h1>;
  if (turn.status === "again" || !turn.heard || (!turn.said && !turn.own))
    return (
      <>
        <h1 className="big" data-size="m">That one did not come across.</h1>
        <p className="mid">{alone ? "Her answer got lost. Say something else to her." : `${turn.reason === "not_sure" ? "Tiffin was not sure of the meaning" : turn.reason === "not_heard" ? "Tiffin could not make out the words" : "Something went wrong on the way"}, so it asked ${name} to say it again.`}</p>
      </>
    );
  const english = (turn.own ? turn.heard : turn.said) ?? turn.heard;
  return (
    <>
      <p className="big" data-size={captionSize(english.text)}>{english.text}</p>
      {turn.heard.roman ? <p className="mid">{turn.heard.roman}</p> : null}
      {turn.question && !phone.playing ? (
        <div className={styles.ask}>
          <p className="sm">Or ask back in Telugu, yourself:</p>
          <p className={styles.askLine} data-size={sayLineSize(turn.question.roman)}>{turn.question.roman}</p>
          <p className="sm">{turn.question.en}</p>
        </div>
      ) : null}
    </>
  );
}

function Over({ state, connection }: { state: TalkState | null; connection: TalkPhone["connection"] }) {
  const ready = state?.turns.filter((t) => t.status === "ready") ?? [];
  const own = ready.filter((t) => t.from === "young" && t.own).length;
  const alone = state?.mode === "alone";
  return (
    <>
      <h1 className="big" data-size="m">
        {ready.length === 0 ? (connection === "invalid" ? "This link does not open a talk." : "This talk is over.") : own > 0 ? `${own === 1 ? "One line" : `${own} lines`} of that ${own === 1 ? "was" : "were"} your own Telugu.` : alone ? "That was you, in Telugu." : "You two really talked."}
      </h1>
      <p className="mid">
        {ready.length === 0
          ? "Talks close when someone ends them, or after two hours."
          : alone ? "Ammamma is made up. Yours is one link away, and they will hear you like that too."
          : `${ready.length} ${ready.length === 1 ? "message" : "messages"}, each in both languages. ${own > 0 ? "Next time, one more." : "Next time, say one line in Telugu yourself."}`}
      </p>
      <Link className="tier go" href="/talk?with" style={{ ["--c" as string]: "var(--pink)" }}>
        <b>{alone ? "Now talk with yours" : ready.length ? "Talk again" : "Start a new talk"}</b>
      </Link>
      <Link className="txt" href="/call">Practise your Telugu with Ammamma</Link>
    </>
  );
}
