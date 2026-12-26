"use client";

import Link from "next/link";
import { useCreateStory } from "@/lib/client/hooks/use-create-story";
import { SAMPLE_ID } from "@/content/family";
import { Figure } from "../art/Figure";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { Scene } from "../Scene";
import { useStepFocus } from "../use-step-focus";
import { CopyLink } from "./CopyLink";
import styles from "./StartFlow.module.css";

const ABOUT_THE_RECORDING =
  "To write it down and translate it, the recording is sent to Sarvam, a speech company, to be processed. Sarvam may keep it for some time. Their page tells them this in Telugu before they record, and they can say no.";

/** Asking for a story, one thing at a time: who, then the link to send. */
export function StartFlow() {
  const c = useCreateStory();
  const pick = useElderPick((elder) => void c.create(elder));
  const { created, mine, busy, error } = c;
  useStepFocus(created ? "links" : "who");

  const problem = error ? (
    <p className="mid" role="alert">
      {error}
      {c.sampleFailed ? (
        <>
          {" "}
          <Link href={`/family/${SAMPLE_ID}`}>Or open the finished sample</Link>
        </>
      ) : null}
    </p>
  ) : null;

  if (created)
    return (
      <Scene theme="mari" figure={<Figure elder={created.elder} />} bar={ABOUT_THE_RECORDING}>
        <h1 className="big">Send {created.elder.roman} this link.</h1>
        <div className={styles.row}>
          <a className="tier go" style={{ ["--c" as string]: "var(--pea)" }} href={c.whatsappHref ?? undefined} target="_blank" rel="noopener noreferrer">
            <b>Send on WhatsApp</b>
          </a>
          <CopyLink id="elder-link" label="Copy the link" url={c.elderUrl ?? ""} />
        </div>
        <div className={styles.yours}>
          <p>
            <strong>Your own page</strong> is where the story will arrive. Keep that link to yourself: it can also delete the story.
          </p>
          <div className={styles.row}>
            <Link className="txt" href={c.ownerPath ?? "/start"}>
              Open your page
            </Link>
            <CopyLink id="owner-link" label="Copy your link" url={c.ownerUrl ?? ""} />
          </div>
        </div>
      </Scene>
    );

  if (pick.own)
    return (
      <Scene theme="mari">
        <OwnName pick={pick} submitLabel={busy ? "Making the link" : "Make the link"} />
        {problem}
      </Scene>
    );

  return (
    <Scene theme="mari" figure={<ElderPick pick={pick} />}>
      <h1 className="big">Who do you want to hear from?</h1>
      <p className={`mid ${styles.how}`}>They get a private link, tell you something from their life, and send it only if they are happy.</p>
      <button type="button" className="txt" onClick={pick.openOwn}>
        Someone else
      </button>
      <button type="button" className="txt" onClick={() => void c.createSample()} disabled={busy}>
        {busy ? "Getting it ready" : "Try a sample voice note"}
      </button>
      {problem}
      {mine.length > 0 ? (
        <section aria-labelledby="mine-title" className={styles.mine}>
          <h2 id="mine-title">Saved in this browser</h2>
          {mine.map((s) => (
            <Link key={s.id} className="txt" href={`/story/${encodeURIComponent(s.id)}#${s.ownerToken}`}>
              {s.elder.roman}, {new Date(s.savedAt).toLocaleDateString()}
            </Link>
          ))}
        </section>
      ) : null}
    </Scene>
  );
}
