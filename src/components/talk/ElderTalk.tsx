"use client";

import { useRef, useState } from "react";
import { Carrier, type CarrierTier } from "@/components/art/Carrier";
import { LidButton, type LidHandle } from "@/components/art/LidButton";
import { Rays } from "@/components/art/Rays";
import page from "@/components/private/ElderRecorder.module.css";
import { useStepFocus } from "@/components/use-step-focus";
import { BUSY, ELDER as T, SHORT_LINE } from "@/content/talk";
import { useFrame } from "@/lib/client/frame-loop";
import { teluguName } from "@/lib/client/telugu-name";
import type { JoinPhone, TalkPhone } from "./phone";
import styles from "./ElderTalk.module.css";

/** The elder's phone, all in Telugu: one sentence, one lid to hold, and the words they just heard, very large. */
export function ElderTalk({ phone }: { phone: TalkPhone }) {
  const { state, doing } = phone;
  const lid = useRef<LidHandle | null>(null);
  const [sure, setSure] = useState(false);
  const recording = doing === "recording" || doing === "reading";
  useFrame(() => lid.current?.level(phone.level()), recording);

  const gone = phone.connection !== "ok" && phone.connection !== "trying";
  const young = state ? teluguName(state.young.name) || state.young.name : "";
  // What is being heard comes first: the words on the screen are always the words in the ear.
  const heard = phone.playing ? state?.turns.find((t) => t.id === phone.playing?.turnId) : null;
  const last = heard ?? state?.turns.at(-1) ?? null;
  const reading = doing === "needs_voice" || (doing === "asking_mic" && !state?.elder.voiceReady) || doing === "reading" || doing === "checking_voice";
  // Moving the focus would let go of a lid held with the keyboard.
  useStepFocus(doing === "recording" || doing === "asking_mic" ? null : gone ? "over" : sure ? "sure" : state ? `${reading ? "read" : "talk"}-${last?.id ?? ""}-${last?.status ?? ""}` : null);

  const trouble = phone.trouble ? <p className={page.problem} role="alert">{reading && phone.trouble === "too_short" ? SHORT_LINE.te : T.trouble[phone.trouble]}</p> : null;
  const left = phone.secondsLeft !== null ? <p className={page.problem} role="status">{T.left(phone.secondsLeft)}</p> : null;
  const plain: CarrierTier[] = [{ key: "a", colour: "pea" }];

  if (gone || !state)
    return (
      <Page theme="mari">
        <div>
          <h1 className={page.say}>{phone.connection === "invalid" ? T.closed : gone ? T.over : T.loading}</h1>
          {phone.endedHere ? <p className={page.text}>{T.removed}</p> : null}
          {gone && phone.connection !== "invalid" ? <p className={page.text}>{T.overMore}</p> : null}
          {gone ? null : trouble}
        </div>
        <Carrier className={page.carrier} tiers={[...plain, { key: "b", colour: "aub" }]} />
      </Page>
    );

  const end = sure ? null : <button type="button" className={`txt ${styles.end}`} onClick={() => setSure(true)}>{T.end}</button>;
  const confirm: CarrierTier[] = [
    { key: "yes", colour: "pink", te: T.endYes, onClick: phone.end },
    { key: "no", colour: "pea", te: T.endNo, onClick: () => setSure(false) },
  ];

  // Saying no has to be as easy here as saying yes.
  if (reading && sure)
    return (
      <Page theme="mari">
        <div>
          <h1 className={page.say}>{T.endSure}</h1>
          {trouble}
        </div>
        <Carrier className={page.carrier} tiers={confirm} />
      </Page>
    );

  // A recording that never got through can go again as it is, before anyone is asked to read twice.
  const retry = phone.canRetry && phone.retry;
  if (reading)
    return (
      <Page
        theme={doing === "reading" ? "brick" : "mari"}
        after={
          doing === "reading" ? null : (
            <section className={page.notice}>
              {T.notice.map((n) => <p key={n}>{n}</p>)}
              {end}
              <details lang="en">
                <summary>In English, for whoever is helping</summary>
                <p>{T.noticeEn}</p>
              </details>
            </section>
          )
        }
      >
        <div>
          {state.line ? (
            <div className={styles.line}>
              <h1 className={styles.first}>{T.readFirst}</h1>
              <p className={styles.read}>{state.line.text}</p>
            </div>
          ) : null}
          {doing === "asking_mic" ? <p className={page.problem} role="status">{T.allowMic}</p> : null}
          {trouble}
          {left}
        </div>
        <Carrier
          className={page.carrier}
          top={
            <LidButton
              ref={lid}
              mode="tap"
              lang="te"
              label={doing === "reading" ? T.stop : doing === "checking_voice" ? T.checking : T.read}
              active={doing === "reading"}
              disabled={doing === "checking_voice" || doing === "asking_mic"}
              onTap={doing === "reading" ? phone.stopReading : phone.startReading}
            />
          }
          tiers={doing === "needs_voice" && retry ? [{ key: "retry", colour: "pink", te: T.sendAgain, onClick: retry }] : doing === "needs_voice" ? [{ key: "hear", colour: "pea", te: T.hearFirst, onClick: phone.playLine }] : plain}
        />
      </Page>
    );

  const waiting = doing === "waiting_for_them" && !last;
  const mine = last?.from === "elder";
  const theirs = last?.from === "young" && last.status === "ready" ? last : mine ? (state.turns.filter((t) => t.from === "young" && t.status === "ready").at(-1) ?? null) : null;
  const words = theirs ? ((theirs.own ? theirs.heard : theirs.said) ?? theirs.heard) : null;
  const heading = doing === "recording" ? T.listening
    : waiting ? T.waiting(young)
    : doing === "sending" || (mine && last.status === "working") ? T.sending
    : mine && last.status === "again" ? T.again[last.reason ?? "failed"]
    : mine ? T.heard
    : last?.status === "working" ? T.theyTalk(young)
    : words ? words.text
    : T.start;
  const tiers: CarrierTier[] = sure
    ? confirm
    : retry && !phone.tapToHear
      ? [{ key: "retry", colour: "pink", te: T.sendAgain, onClick: retry }]
    : theirs
      ? [{ key: "again", colour: "pea", te: phone.tapToHear ? T.play : T.playAgain, disabled: BUSY.has(doing), onClick: phone.tapToHear ? phone.resume : () => phone.replay(theirs.id, "voice") }]
      : plain;

  return (
    <Page theme={doing === "recording" ? "brick" : "mari"}>
      <div>
        <h1 className={page.say} data-long={[...heading].length > 70 ? "" : undefined}>{sure ? T.endSure : heading}</h1>
        {doing === "asking_mic" ? <p className={page.problem} role="status">{T.allowMic}</p> : null}
        {trouble}
        {left}
        {doing === "recording" ? null : end}
      </div>
      <Carrier
        className={page.carrier}
        top={
          <LidButton
            ref={lid}
            mode="hold"
            lang="te"
            label={doing === "recording" ? T.letGo : T.hold}
            active={doing === "recording"}
            disabled={waiting || doing === "sending" || sure}
            onPress={phone.press}
            onRelease={phone.release}
            onCancel={phone.cancel}
          />
        }
        tiers={tiers}
      />
    </Page>
  );
}

/** What the link opens: who is asking, in the elder's own language, and one thing to press. Nothing happens until they press it. */
export function ElderJoin({ phone }: { phone: JoinPhone }) {
  const { status, names } = phone;
  useStepFocus(status);
  const young = names ? teluguName(names.young) || names.young : "";
  const canJoin = (names && (status === "ready" || status === "joining")) || status === "offline";
  const words = names && canJoin ? T.invite(young) : status === "used" ? T.used : status === "closed" ? T.closed : status === "broken" ? T.broken : status === "offline" ? T.offline : T.loading;
  return (
    <Page theme="mari">
      <div>
        <h1 className={page.say}>{words}</h1>
        {names && canJoin ? <><p className={page.text}>{T.how}</p><p className={`${page.text} ${styles.before}`}>{T.before}</p></> : null}
        {names && status === "offline" ? <p className={page.problem} role="alert">{T.offline}</p> : null}
      </div>
      <Carrier
        className={page.carrier}
        top={canJoin ? <LidButton mode="tap" lang="te" label={status === "joining" ? T.loading : T.begin} disabled={status === "joining"} onTap={phone.join} /> : undefined}
        tiers={[{ key: "a", colour: "pea" }, { key: "b", colour: "aub" }]}
      />
    </Page>
  );
}

function Page({ theme, after, children }: { theme: string; after?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={page.page} data-theme={theme} lang="te">
      <Rays center="middle" />
      <div className="grain" aria-hidden="true" />
      <main className={page.main}>{children}</main>
      {after}
    </div>
  );
}
