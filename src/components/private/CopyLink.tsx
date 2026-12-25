"use client";

import { useState } from "react";

/** Copies a link. If the browser will not allow it, the link appears, ready to select. */
export function CopyLink({ id, label, url }: { id: string; label: string; url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "blocked">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("blocked");
    }
  };
  return (
    <>
      <button type="button" className="txt" onClick={() => void copy()}>
        {state === "copied" ? "Copied" : label}
      </button>
      {state === "blocked" ? (
        <div className="field">
          <label htmlFor={id}>Copy this link</label>
          <input id={id} readOnly value={url} autoFocus onFocus={(e) => e.currentTarget.select()} />
        </div>
      ) : null}
    </>
  );
}
