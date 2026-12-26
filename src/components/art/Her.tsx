import { forwardRef, useMemo } from "react";
import { herMarkup, type Motif } from "./art";

/** Prefix of the ids her moving parts carry. Only one figure is drawn per page. */
export const HER_ID = "h-";

type Props = {
  /** The name painted on the green tier, in Telugu. */
  label: string;
  motif?: Motif;
  className?: string;
};

/** Ammamma holding her tiffin carrier. Moved by useHerMotion through refs. */
export const Her = forwardRef<SVGSVGElement, Props>(function Her({ label, motif = "flowers", className }, ref) {
  const markup = useMemo(() => herMarkup(HER_ID, label, motif), [label, motif]);
  return (
    <svg
      ref={ref}
      className={className}
      viewBox="0 0 760 900"
      preserveAspectRatio="xMidYMax meet"
      role="img"
      aria-label="Ammamma holding a tiffin carrier"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});
