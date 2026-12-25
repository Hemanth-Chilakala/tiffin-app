import type { ReactNode } from "react";
import styles from "./Tier.module.css";

type Props = {
  n: number;
  label: string;
  /** The tier being used now gets the warm rim. */
  current?: boolean;
  children: ReactNode;
  id?: string;
  /** Telugu label, for the elder's page. */
  lang?: string;
};

/** One tier of the carrier: a steel rim with its number stamped on, and what is inside. */
export function Tier({ n, label, current = false, children, id, lang }: Props) {
  return (
    <section className={[styles.tier, current ? styles.current : ""].join(" ")} aria-labelledby={`${id ?? `tier-${n}`}-label`} id={id} lang={lang}>
      <div className={styles.rim}>
        <span className={styles.stamp} aria-hidden="true">
          {n}
        </span>
        <h2 className={styles.label} id={`${id ?? `tier-${n}`}-label`}>
          {label}
        </h2>
      </div>
      <div className={styles.inside}>{children}</div>
    </section>
  );
}
