"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Question, Story } from "@/lib/contracts";
import { useCallLinks, useStory, useStoryPlayback, WORKING_STATUSES } from "@/lib/client/hooks/use-story";
import { CaptionLines } from "../CaptionLines";
import { PhraseView } from "../PhraseView";
import { PracticeBox } from "../PracticeBox";
import { Tier } from "../Tier";
import styles from "./private.module.css";

const STEPS: { status: Story["status"]; text: string }[] = [
  { status: "transcribing", text: "Writing down her words" },
  { status: "translating", text: "Translating into English" },
  { status: "checking", text: "Checking the translation against her words" },
];

export function StoryView({ storyId }: { storyId: string }) {
  const s = useStory(storyId);

  if (s.token === undefined) return <div className={styles.wrap} />;
  if (s.deleted)
    return (
      <div className={styles.wrap}>
        <h1>Deleted</h1>
        <p>Her recording and everything made from it have been removed from Tiffin.</p>
        <Link href="/start">Ask for another story</Link>
      </div>
    );
  if (!s.token)
    return (
      <div className={styles.wrap}>
        <h1>This link is incomplete</h1>
        <p>Open the full story link you saved when you made it. The part after # is the key, and Tiffin does not keep a copy you can recover.</p>
      </div>
    );
  if (!s.story)
    return <div className={styles.wrap}>{s.error ? <p className="note note-bad">{s.error}</p> : <p className="muted">Opening her story</p>}</div>;

  const story = s.story;
  return (
    <div className={styles.wrap}>
      <h1>{story.titleEn ?? `${story.elder.roman}'s story`}</h1>
      {s.error ? <p className="note note-bad">{s.error}</p> : null}
      {story.status === "ready" ? (
        <Ready story={story} token={s.token} />
      ) : (
        <Waiting story={story} busy={s.busy} onUpload={(f) => void s.upload(f)} onSend={() => void s.sendForProcessing()} />
      )}
      <DeleteStory name={story.elder.roman} busy={s.busy} error={s.error} onConfirm={s.remove} />
    </div>
  );
}

function Waiting({ story, busy, onUpload, onSend }: { story: Story; busy: boolean; onUpload: (f: File) => void; onSend: () => void }) {
  const name = story.elder.roman;

  if (story.status === "failed")
    return (
      <p className="note note-bad">
        Tiffin could not finish this story{story.failure ? `: ${story.failure}` : "."} You can delete it below and try again.
      </p>
    );

  if (WORKING_STATUSES.includes(story.status)) {
    const at = STEPS.findIndex((s) => s.status === story.status);
    return (
      <Tier n={1} label={`Getting ${name}'s story ready`} current>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s.status}>
              {i < at ? <span className={styles.done}>Done</span> : i === at ? <span className={styles.spinner} aria-hidden="true" /> : <span className="muted">Next</span>}
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
        <p className="small muted" style={{ marginTop: "1rem" }}>
          This usually takes a few minutes. You can leave this page and come back with your link.
        </p>
      </Tier>
    );
  }

  return (
    <Tier n={1} label={story.status === "awaiting_audio" ? `Waiting for ${name}` : "A recording is here"} current>
      {story.status === "awaiting_audio" ? (
        <>
          <p>Nothing has arrived yet. When {name} sends her recording, it will appear here.</p>
          <p className="small muted">Already have a voice note of hers? You can add it yourself, if she is happy for you to.</p>
          <label className="btn btn-quiet" style={{ cursor: busy ? "progress" : "pointer" }}>
            {busy ? "Adding" : "Add a voice note"}
            <input type="file" accept="audio/*" className="visually-hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
          </label>
        </>
      ) : (
        <>
          <p>A recording has been added but not sent for processing yet. Only send it if {name} has agreed.</p>
          <button type="button" className="btn" onClick={onSend} disabled={busy}>
            Send it for processing
          </button>
        </>
      )}
    </Tier>
  );
}

function Ready({ story, token }: { story: Story; token: string }) {
  const p = useStoryPlayback(story, token);
  const [chosen, setChosen] = useState<Question | null>(null);
  const name = story.elder.roman;
  const doubtful = story.segments.filter((s) => s.support.status === "listen").length;

  return (
    <>
      <Tier n={1} label={`Hear ${name}`} current={!chosen}>
        <div className={styles.player}>
          <button type="button" className="btn" disabled={!p.ready} onClick={p.toggle}>
            {p.playing ? "Pause" : p.ready ? "Play her story" : "Loading her voice"}
          </button>
          <div className={styles.progress} aria-hidden="true">
            <span style={{ width: `${p.progress * 100}%` }} />
          </div>
        </div>
        {p.problem ? <p className="note note-bad">{p.problem}</p> : null}
        {doubtful > 0 ? (
          <p className="small muted">
            {doubtful === 1 ? "One line is" : `${doubtful} lines are`} marked: the translation there may be wrong, so listen to her own words.
          </p>
        ) : null}
        <p className="small muted">Tap any line to hear that moment.</p>
        <CaptionLines segments={story.segments} timeMs={p.timeMs} onSeek={p.seek} reveal="all" showSupport label={`${name}'s story, line by line`} />
      </Tier>

      {story.questions.length > 0 ? (
        <Tier n={2} label="What would you ask her?" current={!chosen}>
          <div className={styles.steps} role="list">
            {story.questions.map((q) => (
              <div role="listitem" key={q.id}>
                <button type="button" className={styles.question} aria-pressed={chosen?.id === q.id} onClick={() => setChosen(q)}>
                  <strong>{q.roman}</strong>
                  <span>{q.en}</span>
                  <span className="small muted">{q.whyEn}</span>
                </button>
              </div>
            ))}
          </div>
        </Tier>
      ) : (
        <p className="note">No question passed the checks for this story, so Tiffin is not suggesting one.</p>
      )}

      {chosen ? (
        <Tier n={3} label="Practise saying it" current>
          <PhraseView phrase={chosen} />
          <div className="row" style={{ margin: "1rem 0" }}>
            {chosen.slowAudioUrl ? (
              <button type="button" className="btn btn-quiet" onClick={() => void p.playSlow(chosen)}>
                Hear it slowly
              </button>
            ) : null}
          </div>
          <PracticeBox key={chosen.id} target={{ target: { te: chosen.te, roman: chosen.roman, en: chosen.en } }} live={p.live} />
        </Tier>
      ) : null}

      <CallTier storyId={story.id} name={name} n={chosen ? 4 : 3} />
    </>
  );
}

function CallTier({ storyId, name, n }: { storyId: string; name: string; n: number }) {
  const c = useCallLinks(storyId);
  return (
    <Tier n={n} label={`Call ${name}`}>
      <div className="field">
        <label htmlFor="phone">Her number</label>
        <input id="phone" type="tel" inputMode="tel" autoComplete="off" value={c.phone} onChange={(e) => c.setPhone(e.target.value)} placeholder="98480 12345" />
        <span className="small muted">Stays in this browser. Tiffin does not send it anywhere.</span>
      </div>
      <div className="row">
        <a className="btn" href={c.telHref ?? undefined} aria-disabled={!c.telHref} onClick={(e) => !c.telHref && e.preventDefault()}>
          Phone call
        </a>
        <a className="btn btn-quiet" href={c.whatsappHref ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!c.whatsappHref} onClick={(e) => !c.whatsappHref && e.preventDefault()}>
          WhatsApp
        </a>
      </div>
    </Tier>
  );
}

function DeleteStory({ name, busy, error, onConfirm }: { name: string; busy: boolean; error: string | null; onConfirm: () => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  return (
    <section className={styles.danger} aria-labelledby="delete-title">
      <h2 id="delete-title" style={{ fontSize: "1.15rem" }}>
        Delete this story
      </h2>
      <p className="small muted">Removes {name}&apos;s recording, the transcript, the translation and the questions from Tiffin.</p>
      <button type="button" className={`btn btn-quiet ${styles.dangerBtn}`} onClick={() => dialog.current?.showModal()}>
        Delete this story
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="delete-confirm-title">
        <h2 id="delete-confirm-title">Delete {name}&apos;s story for good?</h2>
        <p>Her recording and everything made from it will be removed from Tiffin. This cannot be undone. Copies anyone saved elsewhere are not affected.</p>
        {error ? <p className="note note-bad">{error}</p> : null}
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={async () => (await onConfirm()) && dialog.current?.close()}>
            {busy ? "Deleting" : "Yes, delete it"}
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()} autoFocus>
            Keep it
          </button>
        </div>
      </dialog>
    </section>
  );
}
