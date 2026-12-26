import { useEffect, useRef } from "react";

/** When a page moves to its next step, focus goes to the new heading, so keyboard and screen reader users start there. */
export function useStepFocus(step: string | null): void {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (step === null || last.current === step) return;
    const first = last.current === null;
    last.current = step;
    if (first) return;
    const heading = document.querySelector<HTMLElement>("main h1, main .big");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
  }, [step]);
}
