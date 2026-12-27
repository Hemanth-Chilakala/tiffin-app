"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Carrier } from "@/components/art/Carrier";
import { ElderPick, OwnName, useElderPick } from "@/components/ElderPick";
import { Scene } from "@/components/Scene";
import { useStepFocus } from "@/components/use-step-focus";
import type { Story, TalkCreateResponse } from "@/lib/contracts";
import { useCreateTalk } from "@/lib/client/talk/use-create-talk";
import styles from "./TalkStart.module.css";

const VOICES = "Each person reads a line aloud to say yes before their voice is copied. Recordings go to Sarvam, a speech company, which may keep them for some time.";
const path = (t: TalkCreateResponse) => `/talk/${encodeURIComponent(t.talkId)}#${encodeURIComponent(t.youngToken)}`;

/** Alone or together. Alone is one press away: nobody else needed, no names to fill in. */
export function TalkStart({ together = false }: { together?: boolean }) {
  const router = useRouter();
  const c = useCreateTalk();
  const [step, setStep] = useState<"choose" | "who" | "you">(together ? "who" : "choose");
  const [elder, setElder] = useState<Story["elder"] | null>(null);
  const [young, setYoung] = useState("");
  const pick = useElderPick((e) => {
    setElder(e);
    setStep("you");
  });
  useStepFocus(pick.own ? "own" : step);
  useEffect(() => router.prefetch("/talk/x"), [router]);

  const go = async (input: Parameters<typeof c.create>[0]) => {
    const talk = await c.create(input);
    if (talk) router.push(path(talk));
  };
  const problem = c.error ? <p className="mid" role="alert">{c.error}</p> : null;

  if (step === "choose")
    return (
      <Scene
        theme="pea"
        bar={VOICES}
        figure={
          <Carrier
            className={styles.pick}
            tiers={[
              { key: "alone", colour: "pink", disabled: c.busy, onClick: () => void go({ mode: "alone", young: "Kanna" }), label: <Two title={c.busy ? "Getting ready" : "Try it alone"} more="Hear yourself speak Telugu. A made-up Ammamma answers." /> },
              { key: "with", colour: "brick", disabled: c.busy, onClick: () => setStep("who"), label: <Two title="Talk with someone" more="Two phones and one link. No app, no sign in." /> },
            ]}
          />
        }
      >
        <h1 className="big">You speak English. They hear Telugu, in your voice.</h1>
        <p className="mid">And you hear them in English, in theirs. Hold, talk, let go.</p>
        {c.saved ? <a className="txt" href={path(c.saved)}>Go back to your talk</a> : null}
        {problem}
      </Scene>
    );

  if (step === "who" && pick.own)
    return (
      <Scene theme="mari">
        <OwnName pick={pick} submitLabel="Next" />
      </Scene>
    );
  if (step === "who")
    return (
      <Scene theme="mari" figure={<ElderPick pick={pick} />} bar={VOICES}>
        <h1 className="big">Who do you want to talk with?</h1>
        <p className="mid">Someone who is at home in Telugu.</p>
        <button type="button" className="txt" onClick={pick.openOwn}>Someone else</button>
      </Scene>
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (elder && young.trim()) void go({ mode: "together", young: young.trim(), elder });
  };
  return (
    <Scene theme="mari" bar={VOICES}>
      <form onSubmit={submit} className={styles.you}>
        <h1 className="big">What does {elder?.roman} call you?</h1>
        <div className="field">
          <label htmlFor="young">Your name, the way they say it</label>
          <input id="young" value={young} onChange={(e) => setYoung(e.target.value)} maxLength={40} autoComplete="given-name" required autoFocus />
        </div>
        <button type="submit" className="tier go" disabled={c.busy}>
          <b>{c.busy ? "Getting ready" : "Start the talk"}</b>
        </button>
        <button type="button" className="txt" onClick={() => setStep("who")}>Back</button>
        {problem}
      </form>
    </Scene>
  );
}

function Two({ title, more }: { title: string; more: string }) {
  return (
    <>
      <b className={styles.title}>{title}</b>
      <span className={styles.more}>{more}</span>
    </>
  );
}
