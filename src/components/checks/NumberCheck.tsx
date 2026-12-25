"use client";

import { useState } from "react";
import { checkNumbers } from "@/lib/client/number-check";
import styles from "./NumberCheck.module.css";

/** One line from the demo story. The number check is the same code the server runs on every line. */
const TE = "యాభై రూపాయలకి ఇచ్చేశారు.";
const ROMAN = "Yaabhai roopaayalaki ichcheshaaru.";
const EN = "They let us have it for fifty rupees.";

const list = (values: number[]) => (values.length ? values.join(", ") : "none");

export function NumberCheck() {
  const [en, setEn] = useState(EN);
  const { inTelugu: te, inEnglish: found, leftOut: lost, added, flagged } = checkNumbers(TE, en);

  return (
    <div className={styles.box}>
      <p className={styles.label}>What she said</p>
      <p lang="te" className={styles.te}>
        {TE}
      </p>
      <p className={styles.roman}>{ROMAN}</p>

      <label htmlFor="english" className={styles.label}>
        The English. Try &ldquo;forty&rdquo;.
      </label>
      <textarea id="english" className={styles.input} rows={2} value={en} onChange={(e) => setEn(e.target.value)} autoComplete="off" spellCheck={false} />

      <div className={[styles.result, flagged ? styles.flagged : styles.agrees].join(" ")} role="status" aria-live="polite">
        <p className={styles.verdict}>{flagged ? "Flagged: listen to her" : "No number problem found"}</p>
        <p>
          Her words: {list(te)}. The English: {list(found)}.{" "}
          {flagged
            ? `${lost.length ? `It leaves out ${list(lost)}. ` : ""}${added.length ? `It adds ${list(added)}.` : ""}`
            : "That does not mean the translation is right."}
        </p>
      </div>
      <button type="button" className={`txt ${styles.back}`} onClick={() => setEn(EN)} disabled={en === EN}>
        Put it back
      </button>
    </div>
  );
}
