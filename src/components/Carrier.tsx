import styles from "./Carrier.module.css";

type Props = {
  /** How many tiers to draw, one per step. */
  tiers: number;
  /** Tiers already reached light up, top first. */
  reached?: number;
  /** Lid lifted, with a little steam. The one opening motion. */
  open?: boolean;
  /** Pixel width; height follows. */
  width?: number;
  className?: string;
  title?: string;
};

const TIER_H = 34;
const GAP = 5;
const TOP = 96;

/** A steel tiffin carrier, drawn by hand in SVG: handle, lid, stacked tiers and the two side rods. */
export function Carrier({ tiers, reached = 0, open = false, width = 200, className, title }: Props) {
  const bottom = TOP + tiers * (TIER_H + GAP);
  const height = bottom + 12;
  const gradId = `steel-${tiers}-${width}`;
  return (
    <svg
      className={[styles.carrier, open ? styles.open : "", className ?? ""].join(" ")}
      viewBox={`0 0 200 ${height}`}
      width={width}
      height={(width / 200) * height}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={gradId} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#8a8378" />
          <stop offset="0.16" stopColor="#d6d1c9" />
          <stop offset="0.3" stopColor="#f6f4f0" />
          <stop offset="0.5" stopColor="#c3bdb3" />
          <stop offset="0.78" stopColor="#8f887d" />
          <stop offset="1" stopColor="#bab4aa" />
        </linearGradient>
        <linearGradient id={`${gradId}-lit`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#9a6a1f" />
          <stop offset="0.2" stopColor="#e2ad52" />
          <stop offset="0.32" stopColor="#f8dfa6" />
          <stop offset="0.55" stopColor="#d39227" />
          <stop offset="0.82" stopColor="#a5711f" />
          <stop offset="1" stopColor="#c9902f" />
        </linearGradient>
      </defs>

      <g className={styles.steam} fill="none" stroke="#8f887d" strokeWidth="2.2" strokeLinecap="round">
        <path d="M78 74 C70 62 86 54 78 42 C72 33 80 26 78 20" />
        <path d="M100 70 C92 58 108 50 100 38 C94 29 102 22 100 14" />
        <path d="M122 74 C114 62 130 54 122 42 C116 33 124 26 122 20" />
      </g>

      {/* Side rods and handle: lift together when the carrier opens. */}
      <g className={styles.handle}>
        <rect x="17" y="40" width="5" height={bottom - 40} rx="2.5" fill={`url(#${gradId})`} stroke="#5f5951" strokeWidth="0.8" />
        <rect x="178" y="40" width="5" height={bottom - 40} rx="2.5" fill={`url(#${gradId})`} stroke="#5f5951" strokeWidth="0.8" />
        <path d="M19.5 44 V30 Q19.5 22 28 22 H172 Q180.5 22 180.5 30 V44" fill="none" stroke="#6f695f" strokeWidth="5" strokeLinecap="round" />
        <rect x="74" y="13" width="52" height="16" rx="8" fill="#3d2a1e" />
        <path d="M80 17.5 H120" stroke="#6b4a35" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      <g className={styles.lid}>
        <path d="M36 88 Q100 50 164 88 Z" fill={`url(#${gradId})`} stroke="#5f5951" strokeWidth="1" />
        <rect x="31" y="86" width="138" height="8" rx="3" fill={`url(#${gradId})`} stroke="#5f5951" strokeWidth="1" />
        <circle cx="100" cy="66" r="5" fill="#d6d1c9" stroke="#5f5951" strokeWidth="1" />
      </g>

      {Array.from({ length: tiers }, (_, i) => {
        const y = TOP + i * (TIER_H + GAP);
        const lit = i < reached;
        return (
          <g key={i} className={styles.tier} style={{ ["--i" as string]: i }}>
            <rect x="22" y={y + 9} width="13" height="9" rx="2" fill="#8f887d" />
            <rect x="165" y={y + 9} width="13" height="9" rx="2" fill="#8f887d" />
            <rect
              x="34"
              y={y}
              width="132"
              height={TIER_H}
              rx="5"
              fill={`url(#${lit ? `${gradId}-lit` : gradId})`}
              stroke="#5f5951"
              strokeWidth="1"
            />
            <rect x="32" y={y} width="136" height="5" rx="2" fill={lit ? "#b97d22" : "#a59e93"} />
            {/* A hand-scratched line, as on a carrier that has been used for years. */}
            <path d={`M48 ${y + 22} q30 -2 58 1 t44 -1`} stroke={lit ? "#8a5a12" : "#7d766c"} strokeWidth="0.8" fill="none" opacity="0.5" />
          </g>
        );
      })}
    </svg>
  );
}
