"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Story } from "@/lib/contracts";
import { useCreateStory } from "@/lib/client/hooks/use-create-story";
import { ElderName } from "../ElderName";
import { Tier } from "../Tier";
import { CopyLink } from "./CopyLink";
import styles from "./private.module.css";

export function StartFlow() {
  const c = useCreateStory();
  const [elder, setElder] = useState<Story["elder"] | null>(null);
  const [invite, setInvite] = useState("");
  const { created, mine, busy, error } = c;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (elder) void c.create(invite, elder);
  };

  return (
    <div className={styles.wrap}>
      <h1>Ask for a story</h1>
      <p className={styles.lede}>
        Send your grandmother a private link. She presses one button, tells a story for up to three minutes, listens back, and sends it only if she is happy. You get her voice with a transcript and an English translation, and two questions you could ask her next.
      </p>
      <p className="small muted" style={{ maxWidth: "38rem", marginTop: "-1.25rem", marginBottom: "2rem" }}>
        To write it down and translate it, her recording is sent to Sarvam, a speech company, to be processed. Sarvam may keep it for some time. Her page tells her this in Telugu before she records, and she can say no.
      </p>

      {!created ? (
        <>
          <Tier n={1} label="Who will tell the story?" current={!elder}>
            {elder ? (
              <p>
                <strong>{elder.roman}</strong> <span lang="te">({elder.te})</span>{" "}
                <button type="button" className="btn-plain" onClick={() => setElder(null)}>
                  change
                </button>
              </p>
            ) : (
              <ElderName initial={null} onSave={setElder} submitLabel="Next" />
            )}
          </Tier>
          {elder ? (
            <Tier n={2} label="Your invite code" current>
              <form onSubmit={submit}>
                <p className="muted small">Tiffin is in testing, so new stories need an invite code.</p>
                <div className="field">
                  <label htmlFor="invite">Invite code</label>
                  <input id="invite" value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
                </div>
                {error ? <p className="note note-bad">{error}</p> : null}
                <button type="submit" className="btn" disabled={busy || !invite.trim()}>
                  {busy ? "Making the link" : "Make her link"}
                </button>
              </form>
            </Tier>
          ) : null}
        </>
      ) : (
        <>
          <Tier n={1} label={`Send this to ${created.elder.roman}`} current>
            <CopyLink id="elder-link" label="Her recording link" url={c.elderUrl ?? ""} />
            <div className="row">
              <a className="btn" href={c.whatsappHref ?? undefined} target="_blank" rel="noopener noreferrer">
                Send on WhatsApp
              </a>
            </div>
            <p className="small muted" style={{ marginTop: "1rem" }}>
              The page she opens is in Telugu, in large letters. It tells her what happens to her voice before she records. The link works until she sends a recording.
            </p>
          </Tier>
          <Tier n={2} label="Keep your own link" current={false}>
            <CopyLink id="owner-link" label="Your story page" url={c.ownerUrl ?? ""} />
            <p className="small">
              This link opens her story and lets you delete it. Do not share it. It is also saved in this browser.
            </p>
            <Link className="btn btn-quiet" href={c.ownerPath ?? "/start"}>
              Open the story page
            </Link>
          </Tier>
        </>
      )}

      {mine.length > 0 && !created ? (
        <section className={styles.mine} aria-labelledby="mine-title">
          <h2 id="mine-title">Stories saved in this browser</h2>
          <ul>
            {mine.map((s) => (
              <li key={s.id}>
                <Link href={`/story/${encodeURIComponent(s.id)}#${s.ownerToken}`}>{s.elder.roman}&apos;s story</Link>{" "}
                <span className="small muted">started {new Date(s.savedAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
