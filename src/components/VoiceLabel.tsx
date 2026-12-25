import type { Demo } from "@/lib/contracts";
import styles from "./VoiceLabel.module.css";

const TEXT: Record<Demo["voice"], { main: string; sub: string }> = {
  real_family_recording: { main: "Real family recording", sub: "not live" },
  synthetic: { main: "Synthetic voice, fictional family", sub: "not live" },
};

/** Always on screen during the demo. Says what the voice is, and that it was recorded, never live. */
export function VoiceLabel({ voice }: { voice: Demo["voice"] }) {
  return (
    <p className={styles.label} role="note">
      <span className={styles.dot} aria-hidden="true" />
      <span>
        <strong>{TEXT[voice].main}</strong>
        <span className={styles.sub}> &middot; {TEXT[voice].sub}</span>
      </span>
    </p>
  );
}
