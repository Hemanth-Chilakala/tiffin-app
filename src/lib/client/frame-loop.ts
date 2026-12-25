"use client";

import { useEffect, useRef } from "react";

/**
 * One requestAnimationFrame loop for the whole page. Everything that moves subscribes to it,
 * so there is never more than one loop, and it stops while the tab is hidden.
 */
type Tick = (now: number) => void;

const ticks = new Set<Tick>();
let frame = 0;

function run(now: number) {
  ticks.forEach((t) => t(now));
  frame = ticks.size && !document.hidden ? requestAnimationFrame(run) : 0;
}

function wake() {
  if (!frame && ticks.size && !document.hidden) frame = requestAnimationFrame(run);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else wake();
  });
}

export function subscribeFrame(tick: Tick): () => void {
  ticks.add(tick);
  wake();
  return () => {
    ticks.delete(tick);
    if (!ticks.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

/** Runs `tick` every frame while `active`. The latest `tick` is always used, without resubscribing. */
export function useFrame(tick: Tick, active = true): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!active) return;
    return subscribeFrame((now) => ref.current(now));
  }, [active]);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
