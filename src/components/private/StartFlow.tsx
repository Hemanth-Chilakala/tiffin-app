"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Story } from "@/lib/contracts";
import { useCreateStory } from "@/lib/client/hooks/use-create-story";
import { Figure } from "../art/Figure";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { Scene } from "../Scene";
import { CopyLink } from "./CopyLink";
import styles from "./StartFlow.module.css";

const ABOUT_THE_RECORDING =
  "To write it down and translate it, her recording is sent to Sarvam, a speech company, to be processed. Sarvam may keep it for some time. Her page tells her this in Telugu before she records, and she can say no.";

/** Asking for a story, one thing at a time: who, the invite code, then the link to send. */
export function StartFlow() {
  const c = useCreateStory();
  const [elder, setElder] = useState<Story["elder"] | null>(null);
  const [invite, setInvite] = useState("");
  const pick = useElderPick(setElder);
  const { created, mine, busy, error } = c;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (elder && invite.trim()) void c.create(invite, elder);
  };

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

  if (elder)
    return (
      <Scene theme="mari" figure={<Figure elder={elder} />}>
        <form onSubmit={submit} className={styles.form}>
          <h1 className="big">Your invite code</h1>
          <p className="mid">Tiffin is in testing, so new stories need one.</p>
          <div className="field">
            <label htmlFor="invite" className="visually-hidden">
              Invite code
            </label>
            <input id="invite" value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
          </div>
          {error ? (
            <p className="mid" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="tier go" disabled={busy}>
            <b>{busy ? "Making the link" : "Make the link"}</b>
          </button>
          <button type="button" className="txt" onClick={() => setElder(null)}>
            Not {elder.roman}?
          </button>
        </form>
      </Scene>
    );

  if (pick.own)
    return (
      <Scene theme="mari">
        <OwnName pick={pick} submitLabel="Next" />
      </Scene>
    );

  return (
    <Scene theme="mari" figure={<ElderPick pick={pick} />}>
      <h1 className="big">Who do you want to hear from?</h1>
      <p className={`mid ${styles.how}`}>They get a private link, tell you something from their life, and send it only if they are happy.</p>
      <button type="button" className="txt" onClick={pick.openOwn}>
        Someone else
      </button>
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
