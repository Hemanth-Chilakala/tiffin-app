"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Question, Story } from "@/lib/contracts";
import { storyAudioPath } from "@/lib/client/api";
import type { FamilyControl } from "@/lib/client/family-control";
import { useStory, useStoryPlayback, WORKING_STATUSES } from "@/lib/client/hooks/use-story";
import { captionSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { Figure } from "../art/Figure";
import { saveElder } from "@/lib/client/saved-elder";
import { Band } from "../Band";
import { CallNow } from "../CallNow";
import { SayBand } from "../SayBand";
import { Scene } from "../Scene";
import { useStepFocus } from "../use-step-focus";
import { CopyLink } from "./CopyLink";
import band from "../Band.module.css";
import styles from "./StoryView.module.css";

const STEPS: { status: Story["status"]; text: string }[] = [
  { status: "transcribing", text: "Writing down the words" },
  { status: "translating", text: "Translating into English" },
  { status: "checking", text: "Checking the translation" },
];
const COLOURS = ["var(--pink)", "var(--pea)"];

function Another() {
  return (
    <p>
      <Link className="txt" href="/start">
        Ask for another story
      </Link>
    </p>
  );
}

/** A family's own story: a first screen like the demo's, then the whole story, the questions, saying one, and the call. */
export function StoryView({ storyId }: { storyId: string }) {
  const s = useStory(storyId);
  useStepFocus(s.deleted ? "deleted" : s.story?.status ?? null);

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
        <Another />
      </Scene>
    );
  if (!s.story)
    return (
      <Scene theme="pea">
        <h1 className="big" role="status" data-size={s.error ? "s" : undefined}>
          {s.error ?? "Opening the story"}
        </h1>
        {s.error ? (
          <button type="button" className="tier go" onClick={() => void s.reload()}>
            <b>Try again</b>
          </button>
        ) : null}
        {s.error ? <Another /> : null}
      </Scene>
    );

  const { story, token } = s;
  const share = <FamilyBand sample={!!story.sample} name={story.elder.roman} family={story.family ?? "not_allowed"} url={s.familyUrl} control={s.family} onShare={() => void s.shareWithFamily()} onStop={() => void s.stopSharing()} onCheck={() => void s.checkFamily()} />;
  const remove = <DeleteStory name={story.elder.roman} busy={s.busy} error={s.error} onConfirm={s.remove} />;
  if (story.status === "ready") return <Ready story={story} token={token} error={s.error} share={share} remove={remove} />;
  return (
    <Scene theme="pea" figure={<Figure elder={story.elder} />}>
      <Waiting story={story} canSend={s.ownerCanSend} canAllowFamily={s.ownerCanAllowFamily} busy={s.busy} onUpload={(f) => void s.upload(f)} onSend={(family) => void s.sendForProcessing(family)} />
      {s.error ? (
        <p className="mid" role="alert">
          {s.error}
        </p>
      ) : null}
      <div className={styles.removeEarly}>{remove}</div>
    </Scene>
  );
}

function Waiting({ story, canSend, canAllowFamily, busy, onUpload, onSend }: { story: Story; canSend: boolean; canAllowFamily: boolean; busy: boolean; onUpload: (f: File) => void; onSend: (family: boolean) => void }) {
  const name = story.elder.roman;
  const [family, setFamily] = useState(false);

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
          <input
            type="file"
            accept="audio/*"
            className="visually-hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onUpload(file);
            }}
          />
        </label>
      </>
    );

  // The one who recorded it is the one who sends it, and who says who may hear it.
  if (!canSend)
    return (
      <>
        <h1 className="big">{name} has recorded something.</h1>
        <p className="mid">It is not sent yet. It will appear here when {name} presses send on their own page.</p>
      </>
    );

  return (
    <>
      <h1 className="big">Has {name} said yes?</h1>
      <p className="mid">Tiffin has the recording. Send it only if {name} agrees that Sarvam, a speech company, may write it down and translate it. Sarvam may keep it for some time.</p>
      {canAllowFamily ? (
        <label className={styles.check}>
          <input type="checkbox" checked={family} onChange={(e) => setFamily(e.target.checked)} />
          <span>{name} also agrees to share it with the family by link. Anyone with that link can listen and read along.</span>
        </label>
      ) : null}
      <button type="button" className="tier go" onClick={() => onSend(family)} disabled={busy}>
        <b>Send it for processing</b>
      </button>
    </>
  );
}

function Ready({ story, token, error, share, remove }: { story: Story; token: string; error: string | null; share: ReactNode; remove: ReactNode }) {
  const p = useStoryPlayback({ id: story.id, segments: story.segments, durationMs: story.durationMs, audioPath: storyAudioPath(story.id) }, token);
  const [chosen, setChosen] = useState<Question | null>(null);
  const sayRef = useRef<HTMLDivElement | null>(null);
  const name = story.elder.roman;
  const line = p.playing || p.line >= 0 ? story.segments[p.line] : undefined;
  const problem = p.audioProblem ?? error;

  useEffect(() => {
    if (chosen) sayRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [chosen]);

  return (
    <>
      <Scene theme="pea" figure={<Figure elder={story.elder} talking={p.playing} />} bar={story.sample ? "A sample: made-up story, synthetic voice" : undefined}>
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
        {p.audioState === "failed" ? (
          <button type="button" className="tier go" onClick={p.retryAudio}>
            <b>Load the voice again</b>
          </button>
        ) : (
          <button type="button" className="tier go" disabled={!p.ready} onClick={p.toggle}>
            <b>{p.playing ? "Pause" : !p.ready ? "Loading the voice" : line ? "Go on" : "Play the story"}</b>
          </button>
        )}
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
        <p className={band.lead}>Tap a line to hear that moment in their own voice.</p>
        <ol className={band.lines}>
          {story.segments.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={band.line} disabled={!p.ready} aria-current={i === p.line ? "true" : undefined} onClick={() => p.seek(s)}>
                <span className={band.en}>{s.en}</span>
                <span className={band.teLine}>
                  {s.roman || s.te}
                </span>
                {s.support.status === "listen" ? <span className={band.flag}>This translation may be wrong. Listen to this line.</span> : null}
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
                  p.stop();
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
          <p className={band.lead}>No question passed the checks for this story, so Tiffin is not suggesting one.</p>
        )}
        <Link className="txt" href="/say" onClick={() => saveElder(story.elder)}>
          Or say something of your own
        </Link>
      </Band>

      <div ref={sayRef}>{chosen ? <SayBand key={chosen.id} phrase={chosen} live={p.live} slow={chosen.slowAudioUrl ? { play: () => void p.playSlow(chosen), blocked: p.slowBlocked, busy: false, problem: p.slowProblem, stop: p.stop } : null} /> : null}</div>

      {share}

      <CallNow title={`Now call ${name}.`} remember={story.id} who={name} line={chosen ?? story.questions[0] ?? null}>
        <div className={styles.remove}>{remove}</div>
      </CallNow>
    </>
  );
}

/** Only the person who told the story can open it to the family. The link is shown once, because Tiffin cannot read it back. */
function FamilyBand({ sample, name, family, url, control, onShare, onStop, onCheck }: { sample: boolean; name: string; family: NonNullable<Story["family"]>; url: string | null; control: FamilyControl; onShare: () => void; onStop: () => void; onCheck: () => void }) {
  if (family === "not_allowed") return null;
  const on = family === "on";
  const busy = control.state === "pending";
  const opening = busy && control.action === "open";
  return (
    <Band theme="brick" id="family-title" title="Let the family hear it too.">
      <p className={band.lead}>
        {sample ? "On a real story this appears only if they say yes." : `${name} said yes to this.`} Cousins, uncles and in-laws can hear {sample ? "the voice" : `${name}'s own voice`} and read along in Hindi, Tamil, Kannada and more.{sample ? "" : ` Send it only to people ${name} is happy to share it with.`}
      </p>
      {on && url ? (
        <div className={styles.callRow}>
          <a className="tier go" href={`https://wa.me/?text=${encodeURIComponent(`${sample ? "A sample story from Tiffin, made up." : `${name} told a story.`} Hear it, and read it in your language: ${url}`)}`} target="_blank" rel="noopener noreferrer">
            <b>Send on WhatsApp</b>
          </a>
          <CopyLink id="family-link" label="Copy the family link" url={url} />
        </div>
      ) : (
        <button type="button" className="tier go" onClick={onShare} disabled={busy}>
          <b>{opening ? "Making the link" : on ? "Make a new family link" : "Make a family link"}</b>
        </button>
      )}
      {on ? (
        <>
          <p className={band.lead}>Anyone with the link can listen, and nobody with it can change or delete anything.{url ? "" : " A new link replaces the one you sent before."}</p>
          <button type="button" className={`txt ${styles.quiet}`} onClick={onStop} disabled={busy}>
            {busy && !opening ? "Turning it off" : "Turn the family link off"}
          </button>
        </>
      ) : null}
      {control.state === "done" && control.action === "close" ? (
        <p className={band.lead} role="status">
          The family link is off. It no longer opens for anyone.
        </p>
      ) : null}
      {control.state === "failed" ? (
        <p className={band.lead} role="alert">
          {control.message}{" "}
          {control.uncertain ? (
            <button type="button" className={`txt ${styles.quiet}`} onClick={onCheck}>
              Check again
            </button>
          ) : null}
        </p>
      ) : null}
    </Band>
  );
}

function DeleteStory({ name, busy, error, onConfirm }: { name: string; busy: boolean; error: string | null; onConfirm: () => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const keep = useRef<HTMLButtonElement | null>(null);
  // A second Enter must never delete: the safe button has the focus.
  const ask = () => {
    dialog.current?.showModal();
    keep.current?.focus();
  };
  return (
    <>
      <button type="button" className={`txt ${styles.quiet}`} onClick={ask}>
        Delete this story
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="delete-confirm-title" data-theme="milk">
        <h2 id="delete-confirm-title" className={band.title}>
          Delete {name}&apos;s story for good?
        </h2>
        <p className={band.lead}>
          The recording and everything made from it will be removed from Tiffin. This cannot be undone. Copies anyone saved elsewhere are not affected.
        </p>
        {error ? (
          <p className={band.lead} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.callRow}>
          <button type="button" className="tier go" ref={keep} onClick={() => dialog.current?.close()}>
            <b>Keep it</b>
          </button>
          <button type="button" className="txt" disabled={busy} onClick={async () => (await onConfirm()) && dialog.current?.close()}>
            {busy ? "Deleting" : "Delete it for good"}
          </button>
        </div>
      </dialog>
    </>
  );
}
