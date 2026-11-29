interface EstimateLabelProps {
  className?: string;
}

/*
 * One short label that sits next to every derived number on the
 * Playground page, so a simulated figure is never mistaken for a
 * measured benchmark. Sentence case, muted, no uppercase tracking.
 */
export function EstimateLabel({ className = "" }: EstimateLabelProps) {
  return (
    <p className={`text-xs leading-relaxed text-muted ${className}`}>
      Educational estimate: illustrative numbers, not benchmarks
    </p>
  );
}
