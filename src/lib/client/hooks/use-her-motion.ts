"use client";

import { useEffect, useRef, type RefObject } from "react";
import { mouthPath, steamPaths } from "@/components/art/art";
import { HER_ID } from "@/components/art/Her";
import { prefersReducedMotion, useFrame } from "../frame-loop";

export type Mood = "rest" | "talk" | "curious" | "listen";

type Options = {
  mood: Mood;
  /** Lid lifted off the carrier, with steam rising. */
  open: boolean;
  /** Her loudness right now, 0 to 1. Read every frame; never React state. */
  levelRef: RefObject<number>;
  /** Wide layouts look across at the words; narrow ones look up at them. */
  wide: boolean;
};

const BLINK_EVERY = 4.3;

/**
 * Moves Ammamma in one shared animation frame: mouth, brow and steam follow her voice; head sways a little; she blinks.
 * Reduced motion: no sway, no blinking, no moving steam, but the mouth still opens with her voice.
 */
export function useHerMotion(svgRef: RefObject<SVGSVGElement | null>, { mood, open, levelRef, wide }: Options) {
  const parts = useRef<Record<string, Element | null>>({});
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = prefersReducedMotion();
    const svg = svgRef.current;
    if (!svg) return;
    for (const id of ["mouth", "head", "bun", "brow", "eyes", "shut", "pup", "steam", "lid"]) parts.current[id] = svg.querySelector(`#${HER_ID}${id}`);
  });

  // The lid moves by a CSS transition when the step changes, not per frame.
  useEffect(() => {
    const lid = parts.current.lid as SVGGElement | null;
    if (lid) lid.style.transform = open ? "translate(58px,-26px) rotate(34deg)" : "";
  }, [open]);

  useFrame((now) => {
    const p = parts.current;
    if (!p.mouth) return;
    const T = now / 1000;
    const still = reduced.current;
    const talk = mood === "talk";
    const o = talk ? (levelRef.current ?? 0) : 0;
    p.mouth.setAttribute("d", mouthPath(o));
    const sway = still ? 0 : Math.sin(T * 1.3) * (talk ? 1.8 : 0.8);
    const tilt = mood === "listen" ? -5 : sway;
    p.head?.setAttribute("transform", `rotate(${tilt.toFixed(2)} 380 460)`);
    p.bun?.setAttribute("transform", `rotate(${tilt.toFixed(2)} 380 460)`);
    p.brow?.setAttribute("transform", `translate(0 ${(mood === "curious" || mood === "listen" ? -9 : -o * 7).toFixed(1)})`);
    const blink = !still && T % BLINK_EVERY < 0.13;
    p.eyes?.setAttribute("opacity", blink ? "0" : "1");
    p.shut?.setAttribute("opacity", blink ? "1" : "0");
    p.pup?.setAttribute("transform", mood === "rest" ? "" : wide ? "translate(-7 0)" : "translate(0 -5)");
    const steam = p.steam;
    if (steam) {
      steam.setAttribute("opacity", open ? "0.9" : "0");
      if (open) {
        const so = still ? 0 : o;
        const paths = steamPaths(still ? 0 : T, so);
        Array.from(steam.children).forEach((el, k) => {
          el.setAttribute("d", paths[k] ?? "");
          el.setAttribute("stroke-width", String(9 + so * 6));
        });
      }
    }
  });
}
