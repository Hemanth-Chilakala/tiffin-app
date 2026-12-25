"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion, useFrame } from "@/lib/client/frame-loop";
import { rainDrop } from "./art";
import styles from "./Rays.module.css";

type Props = {
  /** Where the rays meet: behind the figure at the side ("her"), or in the middle of the page ("middle"). */
  center?: "her" | "middle";
  rain?: boolean;
};

const RAYS = 24;

function raysPath(w: number, h: number, center: Props["center"]): string {
  const phone = w <= 760 || w / h <= 0.9;
  const cx = center === "middle" || phone ? w / 2 : w * 0.75;
  const cy = phone || center === "middle" ? h * 0.72 : h * 0.42;
  const R = w + h;
  let d = "";
  for (let i = 0; i < RAYS; i++) {
    const a = (i * Math.PI) / 12 + 0.06;
    const b = a + Math.PI / 24;
    d += `M${cx.toFixed(0)} ${cy.toFixed(0)}L${(cx + R * Math.cos(a)).toFixed(0)} ${(cy + R * Math.sin(a)).toFixed(0)}L${(cx + R * Math.cos(b)).toFixed(0)} ${(cy + R * Math.sin(b)).toFixed(0)}Z`;
  }
  return d;
}

function rainMarkup(w: number, h: number): string {
  const q = (i: number, n: number) => {
    const z = Math.sin((i + 1) * n) * 43758.5;
    return z - Math.floor(z);
  };
  let r = "";
  for (let i = 0; i < 70; i++) r += rainDrop(Math.round(q(i, 12.99) * w), Math.round(q(i, 78.23) * h));
  return r;
}

/** The sunburst behind every screen, drawn to the window size, with optional rain falling through it. */
export function Rays({ center = "her", rain = false }: Props) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const drops = useRef<SVGGElement | null>(null);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = prefersReducedMotion();
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useFrame((now) => {
    const g = drops.current;
    if (!g || !size || reduced.current) return;
    const y = ((now / 1000) * 230) % size.h;
    (g.children[0] as SVGGElement | undefined)?.setAttribute("transform", `translate(0 ${y.toFixed(1)})`);
    (g.children[1] as SVGGElement | undefined)?.setAttribute("transform", `translate(0 ${(y - size.h).toFixed(1)})`);
  }, rain);

  if (!size) return <svg className={styles.back} aria-hidden="true" />;
  const drop = rainMarkup(size.w, size.h);
  return (
    <svg className={styles.back} viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className={styles.ray} d={raysPath(size.w, size.h, center)} />
      <g ref={drops} className={[styles.rain, rain ? styles.raining : ""].join(" ")}>
        <g dangerouslySetInnerHTML={{ __html: drop }} />
        <g dangerouslySetInnerHTML={{ __html: drop }} />
      </g>
    </svg>
  );
}
