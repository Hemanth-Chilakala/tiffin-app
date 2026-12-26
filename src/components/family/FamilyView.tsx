"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FAMILY_LANGUAGES, FAMILY_WORDS, SAMPLE_ID } from "@/content/family";
import type { FamilyLanguage, FamilyStory } from "@/lib/contracts";
import { describeFailure, getFamilyStory } from "@/lib/client/api";
import { useStepFocus } from "../use-step-focus";
import { useStoryPlayback } from "@/lib/client/hooks/use-story";
import { tokenFromHash } from "@/lib/client/links";
import { captionSize } from "@/lib/client/text-fit";
import { Figure } from "../art/Figure";
import { Band } from "../Band";
import band from "../Band.module.css";
import { Scene } from "../Scene";
import story from "../private/StoryView.module.css";
import styles from "./FamilyView.module.css";

const LANGUAGE_KEY = "tiffin.family.language";
const TRIES = 4;
const RETRY_MS = 4000;
const SAMPLE_NOTE = "Synthetic voice, fictional family. Translated in advance and edited";

function firstLanguage(): FamilyLanguage | null {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved && saved in FAMILY_WORDS) return saved as FamilyLanguage;
  } catch {
    // Not remembered; the page asks instead.
  }
  return null;
}

/** What a relative sees: their language first, then the voice with words they can read, then a question for a call of their own. */
export function FamilyView({ storyId }: { storyId: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [lang, setLang] = useState<FamilyLanguage | null>(null);
  const [page, setPage] = useState<FamilyStory | null>(null);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const turn = useRef(0);

  const open = useCallback(
    async (next: FamilyLanguage, key: string) => {
      const mine = ++turn.current;
      setLang(next);
      setPage(null);
      setError(null);
      try {
        localStorage.setItem(LANGUAGE_KEY, next);
      } catch {
        // Not remembered; still works for this visit.
      }
      // A long story can take more than one request to translate, and each carries on where the last one stopped.
      for (let tries = 1; turn.current === mine; tries++) {
        try {
          const s = storyId === SAMPLE_ID ? (await import("@/content/family-sample")).sampleStory(next) : await getFamilyStory(storyId, key, next);
          if (turn.current === mine) setPage(s);
          return;
        } catch (err) {
          const failure = describeFailure(err);
          if (!failure.retryable || tries >= TRIES) {
            if (turn.current === mine) setError(failure);
            return;
          }
          await new Promise((done) => setTimeout(done, RETRY_MS));
        }
      }
    },
    [storyId],
  );

  useEffect(() => {
    const key = storyId === SAMPLE_ID ? SAMPLE_ID : tokenFromHash(window.location.hash);
    setToken(key);
    const known = firstLanguage();
    if (key && known) void open(known, key);
    return () => void turn.current++;
  }, [open, storyId]);

  useStepFocus(token === undefined ? null : !lang ? "pick" : page ? page.lang : error ? "error" : "opening");

  if (token === undefined) return <Scene theme="pea">{null}</Scene>;
  if (!token)
    return (
      <Scene theme="pea">
        <h1 className="big">This link is incomplete</h1>
        <p className="mid">Ask whoever sent it to send the whole link again.</p>
        <Link className="txt" href="/ways">
          What is Tiffin?
        </Link>
      </Scene>
    );

  if (!lang)
    return (
      <Scene theme="mari" bar={storyId === SAMPLE_ID ? SAMPLE_NOTE : undefined}>
        <h1 className="big">A story from the family.</h1>
        <p className="mid">Which language would you like to read?</p>
        <Languages onPick={(l) => void open(l, token)} />
      </Scene>
    );

  const words = FAMILY_WORDS[lang];
  if (!page)
    return (
      <Scene theme="pea">
        <h1 className="big" role="status" lang={error ? undefined : htmlLang(lang)} data-size={error ? "s" : undefined}>
          {error ? error.message : words.opening}
        </h1>
        {error?.retryable ? (
          <button type="button" className="tier go" onClick={() => void open(lang, token)}>
            <b>Try again</b>
          </button>
        ) : null}
        {error ? (
          <button type="button" className="txt" onClick={() => setLang(null)}>
            Another language
          </button>
        ) : null}
        {error && !error.retryable ? (
          <p>
            <Link className="txt" href="/ways">
              What is Tiffin?
            </Link>
          </p>
        ) : null}
      </Scene>
    );
  return <Ready page={page} token={token} onLanguage={() => setLang(null)} />;
}

/** Odia is "or" in web pages, and "od" in Sarvam's codes. */
const htmlLang = (l: FamilyLanguage) => (l === "od-IN" ? "or-IN" : l);

function Languages({ onPick }: { onPick: (l: FamilyLanguage) => void }) {
  return (
    <div className={styles.languages}>
      {FAMILY_LANGUAGES.map((l) => (
        <button key={l} type="button" lang={htmlLang(l)} className={styles.language} onClick={() => onPick(l)}>
          {FAMILY_WORDS[l].name}
        </button>
      ))}
    </div>
  );
}

function Ready({ page, token, onLanguage }: { page: FamilyStory; token: string; onLanguage: () => void }) {
  const p = useStoryPlayback({ id: page.id, segments: page.lines, durationMs: page.durationMs, audioPath: page.audioUrl }, token);
  const w = FAMILY_WORDS[page.lang];
  const line = p.line >= 0 ? page.lines[p.line] : undefined;
  return (
    <div lang={htmlLang(page.lang)} className={styles.page}>
      <Scene theme="pea" figure={<Figure elder={page.elder} talking={p.playing} />} bar={page.id === SAMPLE_ID ? SAMPLE_NOTE : page.sample ? "A sample: made-up story, synthetic voice" : undefined}>
        {line ? (
          <>
            <p className="big" data-size={captionSize(line.text || w.doubt)}>
              {line.text || w.justListen}
            </p>
            {line.text && line.support === "listen" ? <p className={story.doubt}>{w.doubt}</p> : null}
          </>
        ) : (
          <h1 className="big" lang={page.title && !/[^\x00-\x7F]/.test(page.title) ? "en" : undefined} data-size={page.title ? captionSize(page.title) : undefined}>
            {page.title ?? page.elder.roman}
          </h1>
        )}
        {p.audioState === "failed" ? (
          <button type="button" className="tier go" onClick={p.retryAudio} lang="en">
            <b>Try again</b>
          </button>
        ) : (
          <button type="button" className="tier go" disabled={!p.ready} onClick={p.toggle}>
            <b>{p.playing ? w.pause : !p.ready ? w.loading : line ? w.goOn : w.play}</b>
          </button>
        )}
        <div className={story.progress} aria-hidden="true" data-idle={line ? undefined : ""}>
          <span ref={(el) => void (p.progressRef.current = el)} />
        </div>
        {p.problem ? (
          <p className="mid" role="alert" lang="en">
            {p.problem}
          </p>
        ) : null}
        <button type="button" className={`txt ${styles.switch}`} onClick={onLanguage}>
          {w.name === "English" ? null : <span>{w.name} / </span>}
          <span lang="en">Another language</span>
        </button>
      </Scene>

      {page.questions.length > 0 ? (
        <Band theme="mari" id="ask-title" title={w.ask}>
          <p className={band.lead}>{w.askMore}</p>
          <ul className={styles.questions}>
            {page.questions.map((q) => (
              <li key={q.id}>
                <span className={styles.say}>{q.say}</span>
                <span className={band.teLine}>{q.text}</span>
              </li>
            ))}
          </ul>
        </Band>
      ) : null}

      <Band theme="milk" id="lines-title" title={w.lines} split>
        <p className={band.lead}>
          {page.id === SAMPLE_ID ? w.sampleNote : page.sample ? w.tapLine : `${w.tapLine} ${w.made}`}
        </p>
        <ol className={band.lines}>
          {page.lines.map((l, i) => (
            <li key={l.id}>
              <button type="button" className={band.line} disabled={!p.ready} aria-current={i === p.line ? "true" : undefined} onClick={() => p.seek(l)}>
                <span className={band.en}>{l.text || w.justListen}</span>
                {l.text && l.support === "listen" ? <span className={band.flag}>{w.doubt}</span> : null}
              </button>
            </li>
          ))}
        </ol>
      </Band>

      <Band theme="pea" id="tiffin-title" titleLang="en" title="Every call home starts with “Tinnava?”">
        <p className={band.lead} lang="en">
          Tiffin helps families ask the next thing, in their own voice.
        </p>
        <Link className="tier go" href="/ways" lang="en">
          <b>See how it works</b>
        </Link>
        <Link className="txt" href="/checks" lang="en">
          How a translation is checked
        </Link>
      </Band>
    </div>
  );
}
