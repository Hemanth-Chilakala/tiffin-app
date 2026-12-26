import Link from "next/link";
import type { ReactNode } from "react";
import { closedLidMarkup, flowerRowMarkup } from "./art";
import styles from "./Carrier.module.css";

export type CarrierTier = {
  key: string;
  colour: "pink" | "pea" | "aub" | "brick" | "mari";
  /** The big word on the tier, usually Telugu. */
  te?: string;
  /** A smaller second line. */
  label?: ReactNode;
  onClick?: () => void;
  /** A tier that opens a page is a link, so it can also be opened in a new tab. */
  href?: string;
  disabled?: boolean;
  /** Read out instead of the words, when they are not enough on their own. */
  ariaLabel?: string;
};

type Props = {
  tiers: CarrierTier[];
  /** What sits on top: the lid button on pages where she or you speak. A closed lid otherwise. */
  top?: ReactNode;
  className?: string;
};

/**
 * The tiffin as a working thing: its lid can be the button you hold, its tiers can be the choices.
 * Tiers with no words carry the painted flowers.
 */
export function Carrier({ tiers, top, className }: Props) {
  return (
    <div className={[styles.carrier, className ?? ""].join(" ")}>
      <span className={styles.handle} aria-hidden="true" />
      <div className={top ? styles.button : styles.closed}>
        {top ?? <svg viewBox="243 634 274 88" aria-hidden="true" dangerouslySetInnerHTML={{ __html: closedLidMarkup }} />}
      </div>
      {tiers.map((t) => {
        const inside =
          t.te || t.label ? (
            <>
              {t.te ? (
                <span className={styles.te} lang="te" data-long={[...t.te].length > 9 ? "" : undefined}>
                  {t.te}
                </span>
              ) : null}
              {t.label ? <span className={styles.label}>{t.label}</span> : null}
            </>
          ) : (
            <svg viewBox="0 0 240 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: flowerRowMarkup }} />
          );
        const cls = [styles.tier, styles[t.colour], t.te || t.label ? "" : styles.painted].join(" ");
        if (t.href)
          return (
            <Link key={t.key} href={t.href} className={`${cls} ${styles.press}`} aria-label={t.ariaLabel}>
              {inside}
            </Link>
          );
        return t.onClick ? (
          <button key={t.key} type="button" className={`${cls} ${styles.press}`} onClick={t.onClick} disabled={t.disabled} aria-label={t.ariaLabel}>
            {inside}
          </button>
        ) : (
          <div key={t.key} className={cls}>
            {inside}
          </div>
        );
      })}
    </div>
  );
}
