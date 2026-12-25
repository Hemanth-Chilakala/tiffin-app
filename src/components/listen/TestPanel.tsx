"use client";

import { useState } from "react";
import { formatLog, summarise, type TurnLog } from "@/lib/client/test-log";
import styles from "./TestPanel.module.css";

type Props = {
  turns: TurnLog[];
  onMark: (n: number, key: "meaning" | "question", value: TurnLog["meaning"] | TurnLog["question"]) => void;
  onClear: () => void;
  settings: string;
  mode: string;
};

/** Opened with ?test=1. Everything stays on this device; nothing here is sent anywhere. */
export function TestPanel({ turns, onMark, onClear, settings, mode }: Props) {
  const [copied, setCopied] = useState<"idle" | "done" | "manual">("idle");
  const text = formatLog(turns);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("done");
    } catch {
      setCopied("manual");
    }
  };

  return (
    <section className={styles.panel} aria-labelledby="test-panel-title">
      <h2 id="test-panel-title">Test log</h2>
      <p className={styles.small}>Kept on this device only. Nothing in this panel is sent anywhere. Times run from letting go of the button.</p>
      <p className={styles.small}>
        <strong>Audio:</strong> {mode}. <strong>Applied:</strong> {settings}
      </p>
      <pre className={styles.summary}>{summarise(turns)}</pre>

      {turns.length === 0 ? (
        <p className={styles.small}>No turns yet.</p>
      ) : (
        <ol className={styles.turns} reversed>
          {[...turns].reverse().map((t) => (
            <li key={t.n} className={styles.turn}>
              <p className={styles.head}>
                <strong>Turn {t.n}</strong> at {t.at} &middot;{" "}
                {t.releaseToShownMs === null ? "not sent" : `${Math.round(t.releaseToShownMs)} ms to screen`}
                {t.serverMs ? ` (server ${Math.round(t.serverMs.total)} ms)` : ""} &middot; clip {(t.clipMs / 1000).toFixed(1)} s &middot; {t.outcome}
              </p>
              {t.heardEn || t.heardTe ? (
                <p className={styles.small}>
                  Heard: {t.heardEn || "-"} <span lang="te">{t.heardTe}</span>
                </p>
              ) : null}
              {t.questionRoman ? (
                <p className={styles.small}>
                  Question: {t.questionRoman} ({t.questionEn})
                </p>
              ) : null}
              <div className={styles.marks}>
                <Mark label="Meaning" options={["right", "wrong"]} value={t.meaning} onPick={(v) => onMark(t.n, "meaning", v as TurnLog["meaning"])} />
                <Mark label="Question" options={["good", "bad"]} value={t.question} onPick={(v) => onMark(t.n, "question", v as TurnLog["question"])} />
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className={styles.row}>
        <button type="button" className={styles.btn} onClick={copy} disabled={turns.length === 0}>
          Copy results as text
        </button>
        <button
          type="button"
          className={styles.btn}
          disabled={turns.length === 0}
          onClick={() => {
            if (window.confirm("Clear every turn in this log?")) onClear();
          }}
        >
          Clear log
        </button>
        <span role="status" className={styles.small}>
          {copied === "done" ? "Copied." : ""}
        </span>
      </div>
      {copied === "manual" ? (
        <div className={styles.field}>
          <label htmlFor="test-log-text">Copying was blocked. Select this text and copy it:</label>
          <textarea id="test-log-text" className={styles.text} readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} />
        </div>
      ) : null}
    </section>
  );
}

function Mark({ label, options, value, onPick }: { label: string; options: string[]; value: string | null; onPick: (v: string | null) => void }) {
  return (
    <div className={styles.mark} role="group" aria-label={label}>
      <span className={styles.small}>{label}</span>
      {options.map((o) => (
        <button key={o} type="button" className={styles.markBtn} aria-pressed={value === o} onClick={() => onPick(value === o ? null : o)}>
          {o}
        </button>
      ))}
    </div>
  );
}
