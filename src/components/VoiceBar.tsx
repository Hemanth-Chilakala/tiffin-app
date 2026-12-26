import type { Demo } from "@/lib/contracts";
import styles from "./VoiceBar.module.css";

const TEXT: Record<Demo["voice"], { main: string; more: string }> = {
  synthetic: { main: "Synthetic voice, fictional family", more: ". Made in advance, not live" },
  real_family_recording: { main: "Real family recording, shared with permission", more: ". Played back, not live" },
};

/** The bar at the foot of every demo screen. It always says what her voice is, and never suggests she is live. */
export function VoiceBar({ voice, practiceLive = false, before = false }: { voice: Demo["voice"]; practiceLive?: boolean; /** The first screen, where nothing has played yet. */ before?: boolean }) {
  return (
    <p className={[styles.voice, practiceLive ? styles.dark : ""].join(" ")} role="note">
      {practiceLive ? (
        <span>Your practice is live. Her voice is not</span>
      ) : (
        <span>
          {TEXT[voice].main}
          {before ? null : <span className={styles.more}>{TEXT[voice].more}</span>}
        </span>
      )}
    </p>
  );
}
