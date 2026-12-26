"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LetterLine } from "@/lib/contracts";
import { getStatus } from "@/lib/client/api";
import { useLetter } from "@/lib/client/hooks/use-letter";
import { useSlowVoice } from "@/lib/client/hooks/use-slow-voice";
import type { LetterStage } from "@/lib/client/letter-reader";
import { markUnsure } from "@/lib/client/photo";
import { savedElder, saveElder, type Elder } from "@/lib/client/saved-elder";
import { captionSize } from "@/lib/client/text-fit";
import { Carrier } from "../art/Carrier";
import { Band } from "../Band";
import band from "../Band.module.css";
import { CallNow } from "../CallNow";
import { useStepFocus } from "../use-step-focus";
import { ElderPick, OwnName, useElderPick } from "../ElderPick";
import { SayBand } from "../SayBand";
import { Scene } from "../Scene";
import styles from "./LetterScreen.module.css";

const NOTICE = "The photo is sent to Sarvam, a speech company, to be read. Sarvam may keep it for some time. Tiffin keeps no copy.";
const SAMPLE = { url: "/demo/recipe.jpg", elder: { te: "అమ్మమ్మ", roman: "Ammamma" } };

type ReadStage = Extract<LetterStage, { at: "read" }>;

/** A photo of a handwritten page in, the words in English letters out, and a reason to ring whoever wrote it. */
export function LetterScreen() {
  const [elder, setElder] = useState<Elder | null | undefined>(undefined);
  const { stage, busy, readPhoto, readSample, again } = useLetter();
  const [live, setLive] = useState(true);
  const pick = useElderPick((e) => {
    saveElder(e);
    setElder(e);
  });

  useEffect(() => {
    setElder(savedElder());
    getStatus().then((s) => setLive(s.live), () => setLive(false));
  }, []);
  useEffect(() => {
    if (stage.at === "read") window.scrollTo({ top: 0 });
  }, [stage.at]);

  const sample = () => readSample(SAMPLE.url, SAMPLE.elder);

  useStepFocus(elder === undefined ? null : stage.at === "choose" ? (elder?.te ?? "who") : stage.at === "getting" ? "reading" : stage.at);

  if (elder === undefined) return <Scene theme="mari">{null}</Scene>;

  if (stage.at === "read") return <Read stage={stage} live={live} onAnother={again} />;

  if (stage.at !== "choose")
    return (
      <Scene theme="aub" bar={NOTICE} figure={stage.at === "reading" ? <Photo src={stage.photo} reading /> : undefined}>
        <h1 className="big" role="status">
          {stage.at === "getting" ? "Opening the page." : "Reading the handwriting."}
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
            <p className="mid">A Telugu recipe in the kitchen drawer, or an old letter. Take a photo, and read it at last.</p>
            <button type="button" className="txt" onClick={pick.openOwn}>
              Someone else
            </button>
            <button type="button" className="txt" onClick={sample} disabled={busy}>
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
      <p className="mid">Take a photo of one handwritten Telugu page, a recipe or a letter. Please leave out bank papers and ID cards.</p>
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
                if (file) readPhoto(file, elder);
              }}
            />
          </label>
          <button type="button" className="txt" onClick={sample}>
            Try a sample recipe
          </button>
        </>
      ) : (
        <>
          <p className="mid">Reading is resting right now. Please try again later.</p>
          <button type="button" className="txt" onClick={sample}>
            See a sample recipe instead
          </button>
        </>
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

function Read({ stage, live, onAnother }: { stage: ReadStage; live: boolean; onAnother: () => void }) {
  const { page, photo, elder } = stage;
  const isSample = stage.source === "sample";
  const slow = useSlowVoice();
  const unsure = page.lines.reduce((n, l) => n + l.unsure.length, 0);
  const title = page.titleEn ?? `${elder.roman}'s ${isSample || page.kind === "recipe" ? "recipe" : page.kind === "letter" ? "letter" : "page"}`;
  const question = page.question;
  return (
    <>
      <Scene theme="pea" bar={isSample ? stage.saved ? "Tiffin is busy, so this is a reading it made on 26 December. The sample recipe is made up" : "This sample recipe is made up. The reading is live" : NOTICE} figure={<Photo src={photo} />}>
        <h1 className="big" data-size={captionSize(title)}>
          {title}
        </h1>
        <p className="mid">
          {page.readOnce
            ? "The page was hard to read, so any word may be wrong. Check it against the page."
            : unsure === 0
            ? "No word was marked as hard to read. Check it against the page all the same."
            : unsure === 1
              ? "One word was hard to read. It is marked below."
              : `${unsure} words were hard to read. They are marked below.`}
        </p>
        <a className="tier go" href="#page-title">
          <b>Read it line by line</b>
        </a>
        <div className={styles.links}>
          {question ? (
            <a className="txt" href="#say-title">
              Something to ask {elder.roman}
            </a>
          ) : null}
          <button type="button" className="txt" onClick={onAnother}>
            Read another page
          </button>
        </div>
      </Scene>
      <Band theme="milk" id="page-title" title={isSample || page.kind === "recipe" ? "The recipe, line by line" : "The page, line by line"} split>
        <p className={band.lead}>The English comes from the words as they were read. Tiffin can miss or misread a word, marked or not, so ask before you cook with it or act on it.</p>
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
          slow={{ play: () => slow.play(question), blocked: slow.blocked, busy: slow.busy, problem: slow.problem, stop: slow.stop }}
          intro={unsure > 0 ? `Only ${elder.roman} knows for sure. Ask on your next call.` : `Ask ${elder.roman} about it on your next call.`}
        />
      ) : null}
      <CallNow title={isSample ? "Got a page of your own? Call whoever wrote it." : `Now call ${elder.roman}.`} remember={isSample ? "mine" : elder.te} who={isSample ? null : elder.roman} line={isSample ? null : question}>
        <div className={styles.links}>
          <Link className="txt" href="/say">
            Say something of your own
          </Link>
          <Link className="txt" href="/listen">
            Get help during the call
          </Link>
        </div>
      </CallNow>
    </>
  );
}

function Line({ line }: { line: LetterLine }) {
  return (
    <li className={styles.line}>
      <span className={band.en}>{line.roman ? markUnsure(line.roman, line.unsure).map((p, i) => (p.unsure ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>)) : <span lang="te">{line.te}</span>}</span>
      <span className={band.teLine}>{line.en || "Tiffin is not sure enough of this line to give its meaning."}</span>
    </li>
  );
}
