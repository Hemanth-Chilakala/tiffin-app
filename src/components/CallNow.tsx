"use client";

import type { ReactNode } from "react";
import type { Phrase } from "@/lib/contracts";
import { useCallLinks } from "@/lib/client/hooks/use-story";
import { Band } from "./Band";
import band from "./Band.module.css";
import styles from "./CallNow.module.css";

/** Where every page should end: the real person's number, with the line to say kept in sight. */
export function CallNow({ title, remember, who = null, line, children }: { title: string; remember: string; /** Their name for the reminder, when Tiffin knows it. */ who?: string | null; line?: Pick<Phrase, "roman" | "en"> | null; children?: ReactNode }) {
  const c = useCallLinks(remember);
  return (
    <Band theme="pea" id="call-now" title={title}>
      {line ? (
        <p className={styles.line}>
          <b>{line.roman}</b>
          <span>{line.en}</span>
        </p>
      ) : null}
      <div className={`field ${styles.phone}`}>
        <label htmlFor="phone">Their number. It stays in this browser.</label>
        <input id="phone" type="tel" inputMode="tel" autoComplete="off" value={c.phone} onChange={(e) => c.setPhone(e.target.value)} />
      </div>
      {c.telHref || c.whatsappHref ? (
        <div className={band.row}>
          {c.telHref ? (
            <a className="tier go" href={c.telHref}>
              <b>Phone</b>
            </a>
          ) : null}
          {c.whatsappHref ? (
            <a className="tier go" style={{ ["--c" as string]: "var(--aub)" }} href={c.whatsappHref} target="_blank" rel="noopener noreferrer">
              <b>WhatsApp</b>
            </a>
          ) : null}
        </div>
      ) : null}
      <form method="post" action="/calendar" className={styles.remind}>
        {who ? <input type="hidden" name="who" value={who} /> : null}
        {line ? <input type="hidden" name="roman" value={line.roman} /> : null}
        {line ? <input type="hidden" name="en" value={line.en} /> : null}
        <button type="submit" className="txt">
          Remind me every Sunday
        </button>
        <span>{line ? "Goes in your calendar, with this line to start with." : "Goes in your calendar, at ten in the morning."}</span>
      </form>
      {children}
    </Band>
  );
}
