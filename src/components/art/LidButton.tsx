"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { prefersReducedMotion } from "@/lib/client/frame-loop";
import { lidButtonMarkup, steamPaths } from "./art";
import styles from "./LidButton.module.css";

type Common = {
  label: string;
  /** Shown while recording: the lid lifts and steam rises with her voice. */
  active?: boolean;
  disabled?: boolean;
  lang?: string;
  className?: string;
  describedBy?: string;
  /** Read out instead of the short words on the lid. */
  ariaLabel?: string;
};

type Props =
  | (Common & { mode: "hold"; onPress: () => void; onRelease: () => void; onCancel?: () => void })
  | (Common & { mode: "tap"; onTap: () => void });

/** Lets the page feed loudness to the lid without React state: call `level(0..1)` every frame. */
export type LidHandle = { level: (value: number) => void };

const STEAM_BASE = 704;

/** The tiffin lid as a button. "hold": press and hold to speak (touch, mouse, space or enter). "tap": a plain button. */
export const LidButton = forwardRef<LidHandle, Props>(function LidButton(props, ref) {
  const lid = useRef<HTMLSpanElement | null>(null);
  const steam = useRef<SVGGElement | null>(null);
  /** When a finger, mouse or key last touched the lid. A click with none of them comes from a screen reader or a switch. */
  const touched = useRef(-Infinity);
  const pointer = useRef<number | null>(null);

  useImperativeHandle(ref, () => ({
    level: (value: number) => {
      const v = Math.max(0, Math.min(1, value));
      const still = prefersReducedMotion();
      lid.current?.style.setProperty("--lift", String(still ? 0 : v));
      const g = steam.current;
      if (!g) return;
      g.setAttribute("opacity", props.active ? String(0.35 + v * 0.65) : "0");
      const paths = steamPaths(still ? 0 : performance.now() / 1000, v);
      Array.from(g.children).forEach((el, k) => {
        el.setAttribute("d", paths[k] ?? "");
        el.setAttribute("stroke-width", String(9 + v * 6));
      });
    },
  }));

  // Steam belongs to listening only: gone the moment it stops, however it stopped.
  useEffect(() => {
    if (props.active) return;
    steam.current?.setAttribute("opacity", "0");
    lid.current?.style.setProperty("--lift", "0");
  }, [props.active]);

  const cancelPointer = (e: PointerEvent<HTMLButtonElement>) => {
    if (props.mode !== "hold" || pointer.current !== e.pointerId) return;
    pointer.current = null;
    // The permission question also ends the touch. Letting go then keeps "The microphone is ready. Hold again."
    (props.active && props.onCancel ? props.onCancel : props.onRelease)();
  };
  const hold =
    props.mode === "hold"
      ? {
          onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
            if (e.button !== 0 || pointer.current !== null) return;
            e.preventDefault();
            pointer.current = e.pointerId;
            touched.current = performance.now();
            e.currentTarget.setPointerCapture(e.pointerId);
            props.onPress();
          },
          onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
            if (pointer.current !== e.pointerId) return;
            pointer.current = null;
            touched.current = performance.now();
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            props.onRelease();
          },
          onPointerCancel: cancelPointer,
          onLostPointerCapture: cancelPointer,
          onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            if (!e.repeat) props.onPress();
          },
          onKeyUp: (e: KeyboardEvent<HTMLButtonElement>) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            props.onRelease();
          },
          // Focus can leave before microphone permission arrives. The key-up then goes to another control.
          onBlur: props.onRelease,
          onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
          onClick: (e: { preventDefault: () => void }) => {
            e.preventDefault();
            if (performance.now() - touched.current < 700) return;
            if (props.active) props.onRelease();
            else props.onPress();
          },
        }
      : { onClick: props.onTap };

  return (
    <button
      type="button"
      className={[styles.lid, props.mode === "hold" ? styles.hold : "", props.active ? styles.active : "", props.className ?? ""].join(" ")}
      disabled={props.disabled}
      aria-pressed={props.mode === "hold" ? !!props.active : undefined}
      aria-describedby={props.describedBy}
      aria-label={props.ariaLabel}
      lang={props.lang}
      {...hold}
    >
      <svg className={styles.steam} viewBox="268 520 224 200" aria-hidden="true">
        <g ref={steam} fill="none" stroke="#fff4d9" strokeLinecap="round" opacity="0" transform={`translate(-6 ${STEAM_BASE - 704})`}>
          <path />
          <path />
          <path />
        </g>
      </svg>
      <span ref={lid} className={styles.art}>
        <svg viewBox="0 0 300 190" aria-hidden="true" dangerouslySetInnerHTML={{ __html: lidButtonMarkup }} />
        <span className={styles.label} data-len={[...props.label].length > 26 ? "xl" : [...props.label].length > 15 ? "l" : undefined}>
          {props.label}
        </span>
      </span>
    </button>
  );
});
