"use client";

import { useId, type FormEvent } from "react";
import { OWN_WORDS_MAX, type useOwnWords } from "@/lib/client/hooks/use-own-words";
import styles from "./OwnWordsForm.module.css";

const IDEAS = ["I got a new job!", "I miss your cooking.", "I am coming home for Sankranti."];

/** The box for their own words, in English. Ideas are there for whoever faces an empty box. */
export function OwnWordsForm({ own, ideas = true }: { own: ReturnType<typeof useOwnWords>; ideas?: boolean }) {
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    own.submit();
  };
  return (
    <form onSubmit={submit} className={styles.form}>
      <div className="field">
        <label htmlFor={id}>Type it in English</label>
        <textarea
          id={id}
          rows={2}
          maxLength={OWN_WORDS_MAX}
          value={own.text}
          onChange={(e) => own.setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            own.submit();
          }}
          enterKeyHint="go"
          autoComplete="off"
          disabled={own.working}
        />
      </div>
      {ideas && !own.text ? (
        <div className={styles.ideas}>
          {IDEAS.map((idea) => (
            <button key={idea} type="button" className={styles.idea} onClick={() => own.setText(idea)}>
              {idea}
            </button>
          ))}
        </div>
      ) : null}
      {/* The lid is the thing to press until something is written. */}
      {own.text.trim() || own.working ? (
        <button type="submit" className={`tier go ${styles.go}`} disabled={own.working}>
          <b>{own.working ? "Finding the Telugu" : "Put it in Telugu"}</b>
        </button>
      ) : null}
      <p className={`sm ${styles.note}`} role="status">
        {own.problem ?? "What you type or say goes to Sarvam, a speech company, which may keep it for some time."}
      </p>
    </form>
  );
}
