import type { ReactNode } from "react";
import styles from "./Band.module.css";
import type { Theme } from "./Scene";

/** One full-width band of colour: a part of a longer page. `split` keeps the heading beside a long list on wide screens. */
export function Band({ theme, id, title, split = false, titleLang, children }: { theme: Theme; id: string; title: string; split?: boolean; titleLang?: string; children: ReactNode }) {
  return (
    <section className={styles.band} data-theme={theme} aria-labelledby={id}>
      <div className={split ? `${styles.inner} ${styles.split}` : styles.inner}>
        <h2 id={id} className={styles.title} lang={titleLang}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}
