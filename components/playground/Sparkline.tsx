/*
 * Sparkline: a hand-rolled SVG line over a series of numbers.
 * No charting library — the points are scaled into a 120x36
 * viewBox and drawn as one polyline. The card's value text carries
 * the number for screen readers, so the chart itself is hidden.
 */

interface SparklineProps {
  values: number[];
  label: string;
}

export function Sparkline({ values, label }: SparklineProps) {
  const width = 120;
  const height = 36;
  const pad = 2;

  // One point is a flat line; an empty history draws nothing.
  if (values.length === 0) {
    return <div className="h-9" aria-hidden="true" />;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;

  const points = values
    .map((value, i) => {
      const x =
        values.length === 1
          ? width / 2
          : pad + (i / (values.length - 1)) * (width - pad * 2);
      // A flat series sits in the middle instead of at the top.
      const y =
        range === 0
          ? height / 2
          : height - pad - ((value - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-9 w-full"
      aria-hidden="true"
      focusable="false"
    >
      <title>{label}</title>
      <polyline
        points={points}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
