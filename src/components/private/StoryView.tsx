"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Question, Story } from "@/lib/contracts";
import { useFrame } from "@/lib/client/frame-loop";
import { useCallLinks, useStory, useStoryPlayback, WORKING_STATUSES } from "@/lib/client/hooks/use-story";
import { usePractice } from "@/lib/client/hooks/use-practice";
import { captionSize, sayLineSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { Figure } from "../art/Figure";
import { LidButton, type LidHandle } from "../art/LidButton";
import { Scene, type Theme } from "../Scene";
import styles from "./StoryView.module.css";

const STEPS: { status: Story["status"]; text: string }[] = [
  { status: "transcribing", text: "Writing down the words" },
  { status: "translating", text: "Translating into English" },
  { status: "checking", text: "Checking the translation" },
];
const COLOURS = ["var(--pink)", "var(--pea)"];

/** A family's own story: a first screen like the demo's, then the whole story, the questions, saying one, and the call. */
export function StoryView({ storyId }: { storyId: string }) {
  const s = useStory(storyId);

  if (s.token === undefined) return <Scene theme="pea">{null}</Scene>;
  if (s.deleted)
    return (
      <Scene theme="pea" figure={<Carrier className={styles.carrier} tiers={[{ key: "a", colour: "pink" }, { key: "b", colour: "aub" }]} />}>
        <h1 className="big">Deleted.</h1>
        <p className="mid">The recording and everything made from it have been removed from Tiffin.</p>
        <Link className="tier go" href="/start">
          <b>Ask for another story</b>
        </Link>
      </Scene>
    );
  if (!s.token)
    return (
      <Scene theme="pea">
        <h1 className="big">This link is incomplete</h1>
        <p className="mid">Open the full story link you saved when you made it. The part after # is the key, and Tiffin does not keep a copy you can recover.</p>
      </Scene>
    );
  if (!s.story)
    return (
      <Scene theme="pea">
        <h1 className="big" role="status" data-size={s.error ? "s" : undefined}>
          {s.error ?? "Opening the story"}
        </h1>
      </Scene>
    );

  const { story, token } = s;
  const remove = <DeleteStory name={story.elder.roman} busy={s.busy} error={s.error} onConfirm={s.remove} />;
  if (story.status === "ready") return <Ready story={story} token={token} error={s.error} remove={remove} />;
  return (
    <Scene theme="pea" figure={<Figure elder={story.elder} />}>
      <Waiting story={story} busy={s.busy} onUpload={(f) => void s.upload(f)} onSend={() => void s.sendForProcessing()} />
      {s.error ? (
        <p className="mid" role="alert">
          {s.error}
        </p>
      ) : null}
      <div className={styles.removeEarly}>{remove}</div>
    </Scene>
  );
}

function Waiting({ story, busy, onUpload, onSend }: { story: Story; busy: boolean; onUpload: (f: File) => void; onSend: () => void }) {
  const name = story.elder.roman;

  if (story.status === "failed")
    return (
      <>
        <h1 className="big">Tiffin could not finish this story.</h1>
        <p className="mid">{story.failure ? `${story.failure} ` : ""}You can delete it below and try again.</p>
      </>
    );

  if (WORKING_STATUSES.includes(story.status)) {
    const at = STEPS.findIndex((s) => s.status === story.status);
    return (
      <>
        <h1 className="big">{name}&apos;s story is here.</h1>
        <ol className={styles.steps} aria-label="Getting it ready">
          {STEPS.map((s, i) => (
            <li key={s.status} className={i === at ? "now" : undefined} data-state={i < at ? "done" : i === at ? "now" : "later"}>
              {s.text}
              <span className="visually-hidden">{i < at ? ", done" : i === at ? ", now" : ", not yet"}</span>
            </li>
          ))}
        </ol>
        <p className="mid">This usually takes a few minutes. You can leave and come back with your link.</p>
      </>
    );
  }

  if (story.status === "awaiting_audio")
    return (
      <>
        <h1 className="big">Waiting for {name}.</h1>
        <p className="mid">The story will appear here once {story.elder.roman} sends it. Already have a voice note from them? Add it, if they are happy for you to.</p>
        <label className="tier go" style={{ cursor: busy ? "progress" : "pointer" }}>
          <b>{busy ? "Adding" : "Add a voice note"}</b>
          <input type="file" accept="audio/*" className="visually-hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
        </label>
      </>
    );

  return (
    <>
      <h1 className="big">Has {name} said yes?</h1>
      <p className="mid">The recording is added but not sent for processing yet. Only send it if {name} has agreed.</p>
      <button type="button" className="tier go" onClick={onSend} disabled={busy}>
        <b>Send it for processing</b>
      </button>
    </>
  );
}

function Band({ theme, id, title, split = false, children }: { theme: Theme; id: string; title: string; split?: boolean; children: ReactNode }) {
  return (
    <section className={styles.band} data-theme={theme} aria-labelledby={id}>
      <div className={split ? `${styles.inner} ${styles.split}` : styles.inner}>
        <h2 id={id} className={styles.title}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

function Ready({ story, token, error, remove }: { story: Story; token: string; error: string | null; remove: ReactNode }) {
  const p = useStoryPlayback(story, token);
  const [chosen, setChosen] = useState<Question | null>(null);
  const sayRef = useRef<HTMLDivElement | null>(null);
  const name = story.elder.roman;
  const line = p.playing || p.line >= 0 ? story.segments[p.line] : undefined;
  const problem = p.problem ?? error;

  useEffect(() => {
    if (chosen) sayRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [chosen]);

  return (
    <>
      <Scene theme="pea" figure={<Figure elder={story.elder} talking={p.playing} />}>
        {line ? (
          <>
            <p className="big" data-size={captionSize(line.en)}>
              {line.en}
            </p>
            <p className="mid">
              {line.roman || line.te}
            </p>
            {line.support.status === "listen" ? <p className={styles.doubt}>This translation may be wrong. Trust the voice.</p> : null}
          </>
        ) : (
          <h1 className="big">{story.titleEn ?? `${name}'s story`}</h1>
        )}
        <button type="button" className="tier go" disabled={!p.ready} onClick={p.toggle}>
          <b>{p.playing ? "Pause" : !p.ready ? "Loading the voice" : line ? "Go on" : "Play the story"}</b>
        </button>
        <div className={styles.progress} aria-hidden="true" data-idle={line ? undefined : ""}>
          <span ref={(el) => void (p.progressRef.current = el)} />
        </div>
        {problem ? (
          <p className="mid" role="alert">
            {problem}
          </p>
        ) : null}
      </Scene>

      <Band theme="milk" id="lines-title" title="The story, line by line" split>
        <p className={styles.lead}>Tap a line to hear that moment in their own voice.</p>
        <ol className={styles.lines}>
          {story.segments.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={styles.line} aria-current={i === p.line ? "true" : undefined} onClick={() => p.seek(s)}>
                <span className={styles.en}>{s.en}</span>
                <span className={styles.teLine}>
                  {s.roman || s.te}
                </span>
                {s.support.status === "listen" ? <span className={styles.flag}>This translation may be wrong. Listen to this line.</span> : null}
              </button>
            </li>
          ))}
        </ol>
      </Band>

      <Band theme="mari" id="ask-title" title="What would you ask next?">
        {story.questions.length > 0 ? (
          <div className={styles.questions}>
            {story.questions.map((q, i) => (
              <button key={q.id} type="button" className="tier" style={{ ["--c" as string]: COLOURS[i % 2] }} aria-pressed={chosen?.id === q.id} onClick={() => {
                  setChosen(q);
                  p.prepareSlow(q);
                }}>
                <span style={{ margin: 0 }}>
                  <b>{q.en}</b>
                  <span>
                    {q.roman}
                  </span>
                  <span>{q.whyEn}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.lead}>No question passed the checks for this story, so Tiffin is not suggesting one.</p>
        )}
      </Band>

      <div ref={sayRef}>{chosen ? <SayIt key={chosen.id} q={chosen} live={p.live} slowBlocked={p.slowBlocked} onSlow={() => void p.playSlow(chosen)} /> : null}</div>

      <CallBand storyId={story.id} name={name} remove={remove} />
    </>
  );
}

function SayIt({ q, live, slowBlocked, onSlow }: { q: Question; live: boolean; slowBlocked: boolean; onSlow: () => void }) {
  const pr = usePractice({ target: { te: q.te, roman: q.roman, en: q.en } });
  const lid = useRef<LidHandle | null>(null);
  useFrame(() => lid.current?.level(pr.level()), pr.recording);
  useEffect(() => {
    if (!pr.recording) lid.current?.level(0);
  }, [pr.recording]);
  const st = pr.state;
  const result =
    st.phase === "result"
      ? st.verdict === "match"
        ? "The words we heard match your question."
        : st.verdict === "try_again"
          ? "Not quite the same words. Try again, a little slower."
          : "We could not hear that. Hold the lid and try again."
      : st.phase === "problem"
        ? st.problem === "denied"
          ? "The microphone is blocked for this page."
          : st.message || "That did not work."
        : st.phase === "checking"
          ? "Listening to what you said."
          : "Your recording is sent to Sarvam, a speech company, to be checked. Sarvam may keep it for some time.";
  return (
    <section className={styles.band} data-theme="aub" aria-labelledby="say-title">
      <div className={`${styles.inner} ${styles.sayGrid}`}>
        <div>
          <h2 id="say-title" className="big" data-size={sayLineSize(q.roman)}>
            {q.roman}
          </h2>
          <p className="mid te" lang="te">
            {q.te}
          </p>
          {q.slowAudioUrl ? (
            <button type="button" className="txt" onClick={onSlow}>
              {slowBlocked ? "Tap again to hear it" : "Hear it slowly"}
            </button>
          ) : null}
          <p id="practice-result" className={styles.lead} role="status">
            {live ? result : "Saying it aloud is resting right now. You can still ask it on the call."}
          </p>
        </div>
        {live ? (
          <Carrier
            className={styles.sayCarrier}
            top={<LidButton ref={lid} mode="hold" label={pr.recording ? "Let go when done" : "Hold and say it"} active={pr.recording} disabled={st.phase === "checking"} onPress={pr.press} onRelease={pr.release} describedBy="practice-result" />}
            tiers={[{ key: "flowers", colour: "pea" }]}
          />
        ) : null}
      </div>
    </section>
  );
}

function CallBand({ storyId, name, remove }: { storyId: string; name: string; remove: ReactNode }) {
  const c = useCallLinks(storyId);
  const ready = !!(c.telHref || c.whatsappHref);
  return (
    <Band theme="pea" id="call-title" title={`Now call ${name}.`}>
      <div className={`field ${styles.phone}`}>
        <label htmlFor="phone">Their number. It stays in this browser.</label>
        <input id="phone" type="tel" inputMode="tel" autoComplete="off" value={c.phone} onChange={(e) => c.setPhone(e.target.value)} />
      </div>
      {ready ? (
        <div className={styles.callRow}>
          {c.telHref ? (
            <a className="tier go" href={c.telHref}>
              <b>Phone</b>
            </a>
          ) : null}
          {c.whatsappHref ? (
            <a className="tier go" style={{ ["--c" as string]: "var(--aub)" }} href={c.whatsappHref} target="_blank" rel="noopener noreferrer">
              <b>WhatsApp</b>
            </a>
          ) : null}
        </div>
      ) : null}
      <div className={styles.remove}>{remove}</div>
    </Band>
  );
}

function DeleteStory({ name, busy, error, onConfirm }: { name: string; busy: boolean; error: string | null; onConfirm: () => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  return (
    <>
      <button type="button" className={`txt ${styles.quiet}`} onClick={() => dialog.current?.showModal()}>
        Delete this story
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="delete-confirm-title" data-theme="milk">
        <h2 id="delete-confirm-title" className={styles.title}>
          Delete {name}&apos;s story for good?
        </h2>
        <p className={styles.lead}>
          The recording and everything made from it will be removed from Tiffin. This cannot be undone. Copies anyone saved elsewhere are not affected.
        </p>
        {error ? (
          <p className={styles.lead} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.callRow}>
          <button type="button" className="tier go" disabled={busy} onClick={async () => (await onConfirm()) && dialog.current?.close()}>
            <b>{busy ? "Deleting" : "Delete it"}</b>
          </button>
          <button type="button" className="txt" onClick={() => dialog.current?.close()} autoFocus>
            Keep it
          </button>
        </div>
      </dialog>
    </>
  );
}
