import { forwardRef, useMemo } from "react";
import { herMarkup, tiffinMarkup, type Motif } from "./art";

/** Prefix of the ids her moving parts carry. Only one figure is drawn per page. */
export const HER_ID = "h-";

type Props = {
  /** The name painted on the green tier, in Telugu. */
  label: string;
  motif?: Motif;
  /** Draw the tiffin alone, for anyone who is not a grandmother. */
  alone?: boolean;
  className?: string;
};

/** Ammamma holding her tiffin carrier, or the carrier alone. Moved by useHerMotion through refs, never by React state. */
export const Her = forwardRef<SVGSVGElement, Props>(function Her({ label, motif = "flowers", alone = false, className }, ref) {
  const markup = useMemo(() => (alone ? tiffinMarkup(HER_ID, label, motif) : herMarkup(HER_ID, label, motif)), [alone, label, motif]);
  return (
    <svg
      ref={ref}
      className={className}
      viewBox={alone ? "200 560 360 360" : "0 0 760 900"}
      preserveAspectRatio="xMidYMax meet"
      role="img"
      aria-label={alone ? `A tiffin carrier with ${label} written on it` : "Ammamma holding a tiffin carrier"}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});
