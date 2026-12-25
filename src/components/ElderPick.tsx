"use client";

import { useState, type FormEvent } from "react";
import type { Story } from "@/lib/contracts";
import { teluguName } from "@/lib/client/telugu-name";
import { Carrier } from "./art/Carrier";
import styles from "./ElderPick.module.css";

type Elder = Story["elder"];

/** Common names, one per tier. The family picks; Tiffin never guesses. Telugu here needs a fluent check. */
const COMMON = [
  { roman: "Ammamma", te: "అమ్మమ్మ", colour: "pink" },
  { roman: "Nanamma", te: "నానమ్మ", colour: "brick" },
  { roman: "Thatayya", te: "తాతయ్య", colour: "aub" },
] as const;

/** Which way the name is being given: from the tiers, or typed. */
export function useElderPick(onPick: (elder: Elder) => void) {
  const [own, setOwn] = useState(false);
  return {
    own,
    openOwn: () => setOwn(true),
    closeOwn: () => setOwn(false),
    choose: (elder: Elder) => {
      setOwn(false);
      onPick(elder);
    },
  };
}
type Pick = ReturnType<typeof useElderPick>;

/** The tiffin with one name on each tier. Tap yours. */
export function ElderPick({ pick }: { pick: Pick }) {
  return (
    <Carrier
      className={styles.pick}
      tiers={COMMON.map(({ roman, te, colour }) => ({ key: roman, colour, te, label: roman, onClick: () => pick.choose({ roman, te }) }))}
    />
  );
}

/** Any other name, typed as the family says it. The Telugu is worked out, because many who speak it cannot write it. */
export function OwnName({ pick, submitLabel }: { pick: Pick; submitLabel: string }) {
  const [roman, setRoman] = useState("");
  const [te, setTe] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = roman.trim();
    if (name) pick.choose({ roman: name, te: te.trim() || teluguName(name) || name });
  };
  return (
    <form onSubmit={submit} className={styles.own}>
      <h1 className="big">What do you call them?</h1>
      <div className="field">
        <label htmlFor="elder-roman">In English letters, like Bamma or Babai</label>
        <input id="elder-roman" value={roman} onChange={(e) => setRoman(e.target.value)} autoComplete="off" required autoFocus />
      </div>
      <details className={styles.write}>
        <summary>I can write it in Telugu</summary>
        <div className="field">
          <label htmlFor="elder-te">In Telugu</label>
          <input id="elder-te" lang="te" value={te} onChange={(e) => setTe(e.target.value)} placeholder={teluguName(roman)} autoComplete="off" />
        </div>
      </details>
      <button type="submit" className="tier go">
        <b>{submitLabel}</b>
      </button>
      <button type="button" className="txt" onClick={pick.closeOwn}>
        Back to the names
      </button>
    </form>
  );
}
