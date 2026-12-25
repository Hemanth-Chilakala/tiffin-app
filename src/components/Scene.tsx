import Link from "next/link";
import type { ReactNode } from "react";
import { Rays } from "./art/Rays";
import styles from "./Scene.module.css";

export type Theme = "mari" | "pea" | "aub" | "brick" | "milk";

type Props = {
  theme: Theme;
  /** Ammamma, or the tiffin. It stands on the bar at the foot of the screen. */
  figure?: ReactNode;
  /** One quiet line along the foot: what happens to the recording. */
  bar?: ReactNode;
  rain?: boolean;
  /** Exactly one screen tall: the words scroll if they must, and the figure never moves. For use during a call. */
  fixed?: boolean;
  children: ReactNode;
};

/** One screen, the way the demo does it: words on one side, one thing to look at or press on the other. */
export function Scene({ theme, figure, bar, rain = false, fixed = false, children }: Props) {
  return (
    <div className={[styles.scene, fixed ? styles.fixed : "", figure ? "" : styles.wordsOnly].join(" ")} data-theme={theme}>
      <Rays rain={rain} />
      <div className="grain" aria-hidden="true" />
      <Link className="brand" href="/">
        Tiffin
      </Link>
      <main className={styles.words}>{children}</main>
      {figure ? <div className={styles.figure}>{figure}</div> : null}
      {bar ? <p className={styles.bar}>{bar}</p> : null}
    </div>
  );
}
