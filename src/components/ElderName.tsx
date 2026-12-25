"use client";

import { useState, type FormEvent } from "react";
import type { Story } from "@/lib/contracts";

type Elder = Story["elder"];

/** Common names, offered as a shortcut. The family picks; Tiffin never guesses. Telugu here needs a fluent check. */
const COMMON: Elder[] = [
  { roman: "Ammamma", te: "అమ్మమ్మ" },
  { roman: "Nanamma", te: "నానమ్మ" },
  { roman: "Thatayya", te: "తాతయ్య" },
];

type Props = {
  initial: Elder | null;
  onSave: (elder: Elder) => void;
  submitLabel?: string;
};

export function ElderName({ initial, onSave, submitLabel = "Save" }: Props) {
  const [roman, setRoman] = useState(initial?.roman ?? "");
  const [te, setTe] = useState(initial?.te ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (roman.trim() && te.trim()) onSave({ roman: roman.trim(), te: te.trim() });
  };

  return (
    <form onSubmit={submit}>
      <p className="muted small" style={{ marginBottom: "0.5rem" }}>
        What do you call them? Pick one or type your own.
      </p>
      <div className="row" style={{ marginBottom: "1rem" }}>
        {COMMON.map((c) => (
          <button
            key={c.roman}
            type="button"
            className="btn btn-quiet"
            aria-pressed={roman === c.roman && te === c.te}
            onClick={() => {
              setRoman(c.roman);
              setTe(c.te);
            }}
          >
            {c.roman} <span lang="te">{c.te}</span>
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="elder-roman">In English letters</label>
        <input id="elder-roman" value={roman} onChange={(e) => setRoman(e.target.value)} autoComplete="off" required />
      </div>
      <div className="field">
        <label htmlFor="elder-te">In Telugu</label>
        <input id="elder-te" lang="te" value={te} onChange={(e) => setTe(e.target.value)} autoComplete="off" required />
      </div>
      <button type="submit" className="btn" disabled={!roman.trim() || !te.trim()}>
        {submitLabel}
      </button>
    </form>
  );
}
