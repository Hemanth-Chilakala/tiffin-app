"use client";

import { useEffect, useRef, useState } from "react";
import type { Story } from "@/lib/contracts";
import { useHerMotion } from "@/lib/client/hooks/use-her-motion";
import { isGrandmother } from "@/lib/client/text-fit";
import { Carrier } from "./Carrier";
import { Her } from "./Her";
import styles from "./Figure.module.css";

const silent = { current: 0 };

/** Who the page is about: Ammamma for a grandmother, the tiffin with their name on it for anyone else. */
export function Figure({ elder, talking = false }: { elder: Story["elder"]; talking?: boolean }) {
  const her = useRef<SVGSVGElement | null>(null);
  const [wide, setWide] = useState(true);
  useEffect(() => setWide(window.innerWidth > 760 && window.innerWidth / window.innerHeight > 0.9), []);
  useHerMotion(her, { mood: talking ? "curious" : "rest", open: talking, levelRef: silent, wide });
  if (isGrandmother(elder)) return <Her ref={her} label={elder.te} className={styles.her} />;
  return (
    <Carrier
      className={styles.carrier}
      tiers={[
        { key: "name", colour: "pea", te: elder.te },
        { key: "flowers", colour: "aub" },
      ]}
    />
  );
}
