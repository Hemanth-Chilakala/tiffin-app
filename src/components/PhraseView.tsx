import type { Phrase } from "@/lib/contracts";
import styles from "./PhraseView.module.css";

type Props = {
  phrase: Phrase;
  /** "large" for the one thing to say right now. */
  size?: "large" | "medium";
};

/** A sentence to say: the English-letter reading first and large, then what it means, then the Telugu script. */
export function PhraseView({ phrase, size = "large" }: Props) {
  return (
    <div className={[styles.phrase, size === "large" ? styles.large : styles.medium].join(" ")}>
      <p className={styles.roman}>{phrase.roman}</p>
      <p className={styles.en}>{phrase.en}</p>
      <p className={styles.te} lang="te">
        {phrase.te}
      </p>
    </div>
  );
}
