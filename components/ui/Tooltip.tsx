import type { ReactNode } from "react";

interface TooltipProps {
  /** Short text shown on hover and keyboard focus. */
  label: string;
  /** Where the bubble sits relative to the control. */
  position?: "right" | "bottom";
  className?: string;
  children: ReactNode;
}

const positionClasses: Record<NonNullable<TooltipProps["position"]>, string> =
  {
    right: "left-full top-1/2 ml-2 -translate-y-1/2",
    // Right-aligned under the trigger, not centred on it: the only
    // bottom tooltip sits on the TopBar toggle at the screen's right
    // edge, and a centred bubble would hang past the viewport.
    bottom: "right-0 top-full mt-2",
  };

/*
 * Shared tooltip for icon-only controls (collapsed sidebar, theme
 * toggle, palette button). The bubble appears on hover and on
 * keyboard focus, and the wrapped control still carries its own
 * aria-label, so the tooltip is a visual aid, not the only name.
 *
 * Hidden means display: none, not just invisible: an invisible
 * absolute bubble still counts toward the page's scrollable area,
 * which stretched the page past the viewport on narrow screens.
 * The visible bubble is capped below the viewport width and wraps,
 * so it can never hang off the edge either.
 */
export function Tooltip({
  label,
  position = "right",
  className = "",
  children,
}: TooltipProps) {
  return (
    <span
      className={`group/tooltip relative ${className === "" ? "inline-flex" : className}`}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 hidden max-w-[calc(100vw-1rem)] whitespace-normal rounded-md border border-line bg-plate px-2 py-1 font-display text-xs font-bold text-on-plate shadow-lg group-hover/tooltip:block group-focus-within/tooltip:block ${positionClasses[position]}`}
      >
        {label}
      </span>
    </span>
  );
}
