"use client";

import { useRouter } from "next/navigation";
import { Carrier, type CarrierTier } from "../art/Carrier";
import { Scene } from "../Scene";
import styles from "./Ways.module.css";

const WAYS: { href: string; colour: CarrierTier["colour"]; title: string; more: string }[] = [
  { href: "/call", colour: "pink", title: "Practise a call", more: "Ammamma is made up. She hears you and answers." },
  { href: "/listen", colour: "pea", title: "Get help on a real call", more: "What they said, and one thing to ask back." },
  { href: "/say", colour: "brick", title: "Say your own news", more: "Type it in English, say it in Telugu." },
  { href: "/start", colour: "aub", title: "Ask for a story", more: "A voice note you can understand, and share with the family." },
  { href: "/letter", colour: "pink", title: "Read their handwriting", more: "Old recipes and letters, in English letters." },
];

/** Everything Tiffin does, one tier for each. */
export function Ways() {
  const router = useRouter();
  return (
    <Scene
      theme="mari"
      figure={
        <Carrier
          className={styles.ways}
          tiers={WAYS.map((w) => ({
            key: w.href,
            colour: w.colour,
            label: (
              <>
                <b>{w.title}</b>
                <span>{w.more}</span>
              </>
            ),
            onClick: () => router.push(w.href),
          }))}
        />
      }
    >
      <h1 className="big">What is in the tiffin?</h1>
      <p className="mid">Five ways to get past “Tinnava?” Pick one and open it.</p>
    </Scene>
  );
}
