"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getStatus } from "@/lib/client/api";
import { useFrame } from "@/lib/client/frame-loop";
import { useOwnWords, type OwnPhrase } from "@/lib/client/hooks/use-own-words";
import { usePractice } from "@/lib/client/hooks/use-practice";
import { useSlowVoice } from "@/lib/client/hooks/use-slow-voice";
import { savedElder, saveElder, type Elder } from "@/lib/client/saved-elder";
import { sayLineSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { LidButton, type LidHandle } from "../art/LidButton";
import { CallNow } from "../CallNow";
import { useStepFocus } from "../use-step-focus";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { practiceNote } from "../SayBand";
import { Scene } from "../Scene";
import { OwnWordsForm } from "./OwnWordsForm";
import styles from "./SayScreen.module.css";

const NOTICE = "What you type or say is sent to Sarvam, a speech company. Sarvam may keep it for some time.";

/** Say it your way, on a page of its own: who, what, then the Telugu to say. */
export function SayScreen() {
  const [elder, setElder] = useState<Elder | null | undefined>(undefined);
  useEffect(() => setElder(savedElder()), []);
  const pick = useElderPick((e) => {
    saveElder(e);
    setElder(e);
  });

  useStepFocus(elder === undefined ? null : (elder?.te ?? "who"));

  if (elder === undefined) return <Scene theme="mari">{null}</Scene>;
  if (elder === null)
    return (
      <Scene theme="mari" figure={pick.own ? undefined : <ElderPick pick={pick} />}>
        {pick.own ? (
          <OwnName pick={pick} submitLabel="Go on" />
        ) : (
          <>
            <h1 className="big">Who do you want to tell?</h1>
            <p className="mid">Then say your news in English. Tiffin gives you Telugu you can say yourself.</p>
            <button type="button" className="txt" onClick={pick.openOwn}>
              Someone else
            </button>
          </>
        )}
      </Scene>
    );
  return <OwnWordsScreen elder={elder} onChangeElder={() => setElder(null)} />;
}

/** The two screens of saying something of your own. `onBack` is there when it was opened from the middle of a call. */
export function OwnWordsScreen({ elder, onChangeElder, onBack }: { elder: Elder; onChangeElder?: () => void; onBack?: () => void }) {
  const [phrase, setPhrase] = useState<OwnPhrase | null>(null);
  useStepFocus(phrase ? "say" : "write");
  const [live, setLive] = useState(true);
  const own = useOwnWords(elder, setPhrase);
  const lid = useRef<LidHandle | null>(null);
  const recording = own.hold.phase === "recording";
  useFrame(() => lid.current?.level(own.hold.level()), recording);
  useEffect(() => {
    getStatus().then((s) => setLive(s.live), () => setLive(false));
  }, []);

  if (phrase) return <SayOwn key={phrase.te} phrase={phrase} live={live} elder={elder} onChange={() => setPhrase(null)} onBack={onBack} />;

  return (
    <Scene
      theme={recording ? "brick" : "mari"}
      figure={
        <Carrier
          className={styles.carrier}
          top={
            <LidButton
              ref={lid}
              mode="hold"
              label={recording ? "Let go when done" : own.working ? "One moment" : "Hold and say it in English"}
              active={recording}
              disabled={own.working || !live}
              onPress={own.hold.press}
              onRelease={own.hold.release}
              onCancel={own.hold.cancel}
            />
          }
          tiers={[
            onChangeElder
              ? { key: "who", colour: "pea", te: elder.te, label: <span className={styles.change}>change</span>, onClick: onChangeElder, ariaLabel: `Talking with ${elder.roman}. Change` }
              : { key: "who", colour: "pea", te: elder.te },
            { key: "flowers", colour: "aub" },
          ]}
        />
      }
    >
      <h1 className="big" data-size="m">
        {recording ? "Say it in English." : `What do you want to tell ${elder.roman}?`}
      </h1>
      {live ? (
        <OwnWordsForm own={own} />
      ) : (
        <>
          <p className="mid">This part is resting right now. Please try again later.</p>
          <Link className="txt" href="/">
            Hear Ammamma&apos;s recorded story instead
          </Link>
        </>
      )}
      {onBack ? (
        <button type="button" className="txt" onClick={onBack}>
          Back to the call
        </button>
      ) : null}
    </Scene>
  );
}

function SayOwn({ phrase, live, elder, onChange, onBack }: { phrase: OwnPhrase; live: boolean; elder: Elder; onChange: () => void; onBack?: () => void }) {
  const pr = usePractice({ target: { te: phrase.te, roman: phrase.roman, en: phrase.en } });
  const slow = useSlowVoice();
  const lid = useRef<LidHandle | null>(null);
  useFrame(() => lid.current?.level(pr.level()), pr.recording);
  return (
    <>
    <Scene
      theme="aub"
      bar={NOTICE}
      figure={
        <Carrier
          className={styles.carrier}
          top={
            <LidButton
              ref={lid}
              mode="hold"
              label={pr.recording ? "Let go when done" : "Hold and say it"}
              active={pr.recording}
              disabled={pr.state.phase === "checking" || !live}
              onPress={() => {
                slow.stop();
                pr.press();
              }}
              onRelease={pr.release}
              onCancel={pr.cancel}
              describedBy="own-note"
            />
          }
          tiers={[{ key: "who", colour: "pea", te: elder.te }, { key: "flowers", colour: "brick" }]}
        />
      }
    >
      <h1 className={`big ${styles.line}`} data-size={sayLineSize(phrase.roman)}>
        {phrase.roman}
      </h1>
      <p className="mid">
        Back in English: {phrase.backEn}
        <br />
        <span className="te" lang="te">
          {phrase.te}
        </span>
      </p>
      <div className={styles.row}>
        <button type="button" className="txt" onClick={() => slow.play(phrase)} disabled={slow.busy}>
          {slow.blocked ? "Tap again to hear it" : "Hear it slowly"}
        </button>
        <button type="button" className="txt" onClick={onChange}>
          Change the words
        </button>
        {onBack ? (
          <button type="button" className="txt" onClick={onBack}>
            Back to the call
          </button>
        ) : (
          <a className="txt" href="#call-now">
            Call {elder.roman}
          </a>
        )}
      </div>
      <p id="own-note" className={`sm ${styles.note}`} role="status">
        {slow.problem ?? (pr.state.phase === "idle" ? `Practise it here, then say it to ${elder.roman} yourself.` : practiceNote(pr.state, live))}
      </p>
    </Scene>
    {onBack ? null : (
      <CallNow title={`Now call ${elder.roman}.`} remember={elder.te} who={elder.roman} line={{ roman: phrase.roman, en: phrase.backEn }}>
        <Link className="txt" href="/listen">
          Get help during the call
        </Link>
      </CallNow>
    )}
    </>
  );
}
