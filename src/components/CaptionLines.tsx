"use client";

import type { Segment } from "@/lib/contracts";
import { activeSegmentIndex } from "@/lib/client/captions";
import styles from "./CaptionLines.module.css";

type Props = {
  segments: Segment[];
  /** Null when this clip is not the one playing. */
  timeMs: number | null;
  onSeek: (segment: Segment) => void;
  /** "started": only lines she has reached appear, like subtitles. "all": the whole transcript. */
  reveal: "started" | "all";
  /** Story pages show where the translation may be wrong. */
  showSupport?: boolean;
  label: string;
};

/** Her words, line by line, lit in step with her voice. Tapping a line plays that moment. */
export function CaptionLines({ segments, timeMs, onSeek, reveal, showSupport = false, label }: Props) {
  const active = timeMs === null ? -1 : activeSegmentIndex(segments, timeMs);
  const visible = reveal === "all" ? segments : segments.slice(0, Math.max(active + 1, 0));
  return (
    <ol className={[styles.lines, reveal === "started" ? styles.subtitles : ""].join(" ")} aria-label={label}>
      {visible.map((s, i) => {
        const current = i === active;
        const doubtful = showSupport && s.support.status === "listen";
        return (
          <li key={s.id} className={[styles.line, current ? styles.current : "", i < active ? styles.past : ""].join(" ")}>
            <button type="button" className={styles.seek} onClick={() => onSeek(s)} aria-current={current ? "true" : undefined}>
              <span className={styles.en}>{s.en}</span>
              <span className={styles.te} lang="te">
                {s.te}
              </span>
              <span className="visually-hidden">Play this moment</span>
            </button>
            {doubtful ? (
              <p className={styles.doubt}>
                The translation of this line may be wrong.{" "}
                <button type="button" className="btn-plain" onClick={() => onSeek(s)}>
                  Listen to her say it
                </button>
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
