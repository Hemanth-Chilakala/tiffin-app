"use client";

import { forwardRef, type KeyboardEvent, type PointerEvent } from "react";
import type { HoldPhase } from "@/lib/client/hold-machine";
import styles from "./HoldButton.module.css";

type Props = {
  phase: HoldPhase;
  name: string;
  onPress: () => void;
  onRelease: () => void;
  disabled?: boolean;
};

function labels(phase: HoldPhase, name: string): { main: string; sub: string } {
  switch (phase) {
    case "off":
      return { main: `Hold while ${name} speaks`, sub: "The first time, your browser asks for the microphone" };
    case "asking":
      return { main: "Allow the microphone", sub: `Then hold again while ${name} speaks` };
    case "ready":
      return { main: `Hold while ${name} speaks`, sub: "Let go when the sentence ends" };
    case "recording":
      return { main: "Listening", sub: "Let go when the sentence ends" };
    case "sending":
      return { main: "Finding a question", sub: "One moment" };
  }
}

/** The one very large button. Seen from above, it is the lid of the carrier. Works with touch, mouse and keyboard. */
export const HoldButton = forwardRef<HTMLButtonElement, Props>(function HoldButton({ phase, name, onPress, onRelease, disabled }, ref) {
  const label = labels(phase, name);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onPress();
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    onRelease();
  };
  const keyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) onPress();
  };
  const keyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    onRelease();
  };

  return (
    <button
      ref={ref}
      type="button"
      className={[styles.lid, styles[phase]].join(" ")}
      aria-pressed={phase === "recording"}
      aria-describedby="hold-help"
      disabled={disabled || phase === "sending"}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keyDown}
      onKeyUp={keyUp}
      onBlur={() => phase === "recording" && onRelease()}
      onContextMenu={(e) => e.preventDefault()}
      // Click is handled by pointer and key events; this stops a stray click from submitting anything.
      onClick={(e) => e.preventDefault()}
    >
      <span className={styles.rings} aria-hidden="true" />
      <span className={styles.knob} aria-hidden="true" />
      <span className={styles.text}>
        <span className={styles.main}>{label.main}</span>
        <span className={styles.sub}>{label.sub}</span>
      </span>
    </button>
  );
});
