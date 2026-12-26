"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LetterLine, LetterResponse } from "@/lib/contracts";
import { describeFailure, getStatus, readLetter } from "@/lib/client/api";
import { useSlowVoice } from "@/lib/client/hooks/use-slow-voice";
import { markUnsure, preparePhoto } from "@/lib/client/photo";
import { savedElder, saveElder, type Elder } from "@/lib/client/saved-elder";
import { captionSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { Band } from "../Band";
import band from "../Band.module.css";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { SayBand } from "../SayBand";
import { Scene } from "../Scene";
import styles from "./LetterScreen.module.css";

const NOTICE = "The photo is sent to Sarvam, a speech and language company, to be read. Sarvam may keep it for some time. Tiffin keeps no copy.";
const SAMPLE = { url: "/demo/recipe.jpg", elder: { te: "అమ్మమ్మ", roman: "Ammamma" } };

type Stage =
  | { at: "choose"; problem: string | null }
  | { at: "reading"; photo: string }
  | { at: "read"; photo: string; page: LetterResponse; sample: boolean };

/** A photo of a handwritten page in, the words in English letters out, and a reason to ring whoever wrote it. */
export function LetterScreen() {
  const [elder, setElder] = useState<Elder | null | undefined>(undefined);
  const [stage, setStage] = useState<Stage>({ at: "choose", problem: null });
  const [live, setLive] = useState(true);
  const turn = useRef(0);
  const urls = useRef<string[]>([]);
  const pick = useElderPick((e) => {
    saveElder(e);
    setElder(e);
  });

  useEffect(() => {
    setElder(savedElder());
    getStatus().then((s) => setLive(s.live), () => setLive(false));
    return () => {
      turn.current++;
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const read = async (file: Blob, who: Elder, sample: boolean) => {
    const mine = ++turn.current;
    let photo: Blob;
    try {
      photo = await preparePhoto(file);
    } catch {
      return setStage({ at: "choose", problem: "That picture could not be opened. Try a photo in JPEG or PNG." });
    }
    if (turn.current !== mine) return;
    const url = URL.createObjectURL(photo);
    urls.current.push(url);
    setStage({ at: "reading", photo: url });
    try {
      const page = await readLetter(photo, who);
      if (turn.current !== mine) return;
      if (page.kind === "none" || page.lines.length === 0) {
        return setStage({ at: "choose", problem: "No Telugu handwriting came through. Try again in good light, with the page filling the picture." });
      }
      setStage({ at: "read", photo: url, page, sample });
      window.scrollTo({ top: 0 });
    } catch (error) {
      if (turn.current === mine) setStage({ at: "choose", problem: describeFailure(error).message });
    }
  };

  const sample = async () => {
    try {
      const res = await fetch(SAMPLE.url);
      if (!res.ok) throw new Error("sample missing");
      await read(await res.blob(), SAMPLE.elder, true);
    } catch {
      setStage({ at: "choose", problem: "The sample did not load. Try your own page." });
    }
  };

  if (elder === undefined) return <Scene theme="mari">{null}</Scene>;

  if (stage.at === "read") return <Read stage={stage} elder={stage.sample ? SAMPLE.elder : (elder ?? SAMPLE.elder)} live={live} onAnother={() => setStage({ at: "choose", problem: null })} />;

  if (stage.at === "reading")
    return (
      <Scene theme="aub" bar={NOTICE} figure={<Photo src={stage.photo} reading />}>
        <h1 className="big" role="status">
          Reading the handwriting.
        </h1>
        <p className="mid">This takes about ten seconds.</p>
      </Scene>
    );

  if (elder === null)
    return (
      <Scene theme="mari" figure={pick.own ? undefined : <ElderPick pick={pick} />}>
        {pick.own ? (
          <OwnName pick={pick} submitLabel="Go on" />
        ) : (
          <>
            <h1 className="big">Whose handwriting is it?</h1>
            <p className="mid">A recipe in the kitchen drawer, or an old letter. Take a photo, and read it at last.</p>
            <button type="button" className="txt" onClick={pick.openOwn}>
              Someone else
            </button>
            <button type="button" className="txt" onClick={() => void sample()} disabled={!live}>
              Try a sample recipe
            </button>
            {stage.problem ? (
              <p className="mid" role="alert">
                {stage.problem}
              </p>
            ) : null}
          </>
        )}
      </Scene>
    );

  return (
    <Scene
      theme="mari"
      bar={NOTICE}
      figure={
        <Carrier
          className={styles.carrier}
          tiers={[
            { key: "who", colour: "pea", te: elder.te, label: <span className={styles.change}>change</span>, onClick: () => setElder(null), ariaLabel: `Written by ${elder.roman}. Change` },
            { key: "flowers", colour: "aub" },
          ]}
        />
      }
    >
      <h1 className="big">Read what {elder.roman} wrote.</h1>
      <p className="mid">Take a photo of one page, a recipe or a letter. Please leave out bank papers and ID cards.</p>
      {live ? (
        <>
          <label className={`tier go ${styles.pick}`}>
            <b>Take or choose a photo</b>
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void read(file, elder, false);
              }}
            />
          </label>
          <button type="button" className="txt" onClick={() => void sample()}>
            Try a sample recipe
          </button>
        </>
      ) : (
        <p className="mid">Reading is resting right now. Please try again later.</p>
      )}
      {stage.problem ? (
        <p className="mid" role="alert">
          {stage.problem}
        </p>
      ) : null}
    </Scene>
  );
}

function Photo({ src, reading = false }: { src: string; reading?: boolean }) {
  return (
    <div className={styles.photo} data-reading={reading ? "" : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL */}
      <img src={src} alt="The page in your photo" />
    </div>
  );
}

function Read({ stage, elder, live, onAnother }: { stage: Extract<Stage, { at: "read" }>; elder: Elder; live: boolean; onAnother: () => void }) {
  const { page, photo } = stage;
  const slow = useSlowVoice();
  const unsure = page.lines.reduce((n, l) => n + l.unsure.length, 0);
  const title = page.titleEn ?? (page.kind === "recipe" ? `${elder.roman}'s recipe` : `${elder.roman}'s letter`);
  const question = page.question;
  return (
    <>
      <Scene theme="pea" bar={stage.sample ? "This sample recipe is made up. The reading is live" : NOTICE} figure={<Photo src={photo} />}>
        <h1 className="big" data-size={captionSize(title)}>
          {title}
        </h1>
        <p className="mid">
          {unsure === 0
            ? "Every word came through. Check it against the page all the same."
            : unsure === 1
              ? "One word was hard to read. It is marked below."
              : `${unsure} words were hard to read. They are marked below.`}
        </p>
        <button type="button" className="txt" onClick={onAnother}>
          Read another page
        </button>
      </Scene>
      <Band theme="milk" id="page-title" title={page.kind === "recipe" ? "The recipe, line by line" : "The page, line by line"} split>
        <p className={band.lead}>The English comes from the words as they were read. A marked word may be wrong, so ask before you cook with it or act on it.</p>
        <ol className={band.lines}>
          {page.lines.map((l, i) => (
            <Line key={i} line={l} />
          ))}
        </ol>
      </Band>
      {question ? (
        <SayBand
          phrase={question}
          live={live}
          slow={{ play: () => slow.play(question), blocked: slow.blocked, busy: slow.busy }}
          intro={unsure > 0 ? `Only ${elder.roman} knows for sure. Ask on your next call.` : `Ask ${elder.roman} about it on your next call.`}
        />
      ) : null}
      <Band theme="pea" id="more-title" title="Keep the call going.">
        <div className={styles.links}>
          <Link className="txt" href="/say" onClick={() => saveElder(elder)}>
            Say something of your own
          </Link>
          <Link className="txt" href="/listen" onClick={() => saveElder(elder)}>
            Use Tiffin on the call
          </Link>
        </div>
      </Band>
    </>
  );
}

function Line({ line }: { line: LetterLine }) {
  return (
    <li className={styles.line}>
      <span className={band.en}>{line.roman ? markUnsure(line.roman, line.unsure).map((p, i) => (p.unsure ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>)) : line.te}</span>
      <span className={band.teLine}>{line.en}</span>
    </li>
  );
}
