"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FAMILY_LANGUAGES, FAMILY_WORDS } from "@/content/family";
import type { FamilyLanguage, FamilyStory } from "@/lib/contracts";
import { describeFailure, getFamilyStory } from "@/lib/client/api";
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
      try {
        const s = await getFamilyStory(storyId, key, next);
        if (turn.current === mine) setPage(s);
      } catch (err) {
        if (turn.current === mine) setError(describeFailure(err));
      }
    },
    [storyId],
  );

  useEffect(() => {
    const key = tokenFromHash(window.location.hash);
    setToken(key);
    const known = firstLanguage();
    if (key && known) void open(known, key);
    return () => void turn.current++;
  }, [open]);

  if (token === undefined) return <Scene theme="pea">{null}</Scene>;
  if (!token)
    return (
      <Scene theme="pea">
        <h1 className="big">This link is incomplete</h1>
        <p className="mid">Ask whoever sent it to send the whole link again.</p>
      </Scene>
    );

  if (!lang)
    return (
      <Scene theme="mari">
        <h1 className="big">A story from the family.</h1>
        <p className="mid">In their own voice. Which language do you read?</p>
        <Languages onPick={(l) => void open(l, token)} />
      </Scene>
    );

  const words = FAMILY_WORDS[lang];
  if (!page)
    return (
      <Scene theme="pea">
        <h1 className="big" role="status" lang={error ? undefined : lang} data-size={error ? "s" : undefined}>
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
      </Scene>
    );
  return <Ready page={page} token={token} onLanguage={() => setLang(null)} />;
}

function Languages({ onPick }: { onPick: (l: FamilyLanguage) => void }) {
  return (
    <div className={styles.languages}>
      {FAMILY_LANGUAGES.map((l) => (
        <button key={l} type="button" lang={l} className={styles.language} onClick={() => onPick(l)}>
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
    <div lang={page.lang} className={styles.page}>
      <Scene theme="pea" figure={<Figure elder={page.elder} talking={p.playing} />}>
        {line ? (
          <>
            <p className="big" data-size={captionSize(line.text || w.doubt)}>
              {line.text || w.justListen}
            </p>
            {line.text && line.support === "listen" ? <p className={story.doubt}>{w.doubt}</p> : null}
          </>
        ) : (
          <h1 className="big" data-size={page.title ? captionSize(page.title) : undefined}>
            {page.title ?? page.elder.roman}
          </h1>
        )}
        <button type="button" className="tier go" disabled={!p.ready} onClick={p.toggle}>
          <b>{p.playing ? w.pause : !p.ready ? w.loading : line ? w.goOn : w.play}</b>
        </button>
        <div className={story.progress} aria-hidden="true" data-idle={line ? undefined : ""}>
          <span ref={(el) => void (p.progressRef.current = el)} />
        </div>
        {p.problem ? (
          <p className="mid" role="alert" lang="en">
            {p.problem}
          </p>
        ) : null}
        <button type="button" className={`txt ${styles.switch}`} lang="en" onClick={onLanguage}>
          {w.name === "English" ? "Another language" : `${w.name} / Another language`}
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
        <p className={band.lead}>{w.tapLine}</p>
        <ol className={band.lines}>
          {page.lines.map((l, i) => (
            <li key={l.id}>
              <button type="button" className={band.line} aria-current={i === p.line ? "true" : undefined} onClick={() => p.seek(l)}>
                <span className={band.en}>{l.text || w.justListen}</span>
                {l.text && l.support === "listen" ? <span className={band.flag}>{w.doubt}</span> : null}
              </button>
            </li>
          ))}
        </ol>
      </Band>

      <Band theme="pea" id="tiffin-title" title="Every call home starts with “Tinnava?”">
        <p className={band.lead} lang="en">
          Tiffin helps families ask the next thing, in their own voice.
        </p>
        <Link className="tier go" href="/" lang="en">
          <b>See how it works</b>
        </Link>
      </Band>
    </div>
  );
}
