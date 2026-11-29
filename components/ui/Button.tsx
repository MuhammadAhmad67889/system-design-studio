import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "md" | "sm" | "icon";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** md is the standard 48px button; sm for toolbars, icon for square icon buttons. */
  size?: ButtonSize;
  href?: string;
  /* Optional: step dots are labelled buttons with no visible content. */
  children?: ReactNode;
}

/*
 * One radius for every button, from the token scale in globals.css.
 */
const RADIUS = "rounded-md";

const variantClasses: Record<ButtonVariant, string> = {
  // Cobalt is the live/primary signal in the new direction.
  primary: "bg-accent text-accent-ink border-accent",
  secondary: "bg-transparent text-ink border-ink hover:bg-surface",
  ghost: "bg-transparent text-ink border-transparent hover:underline",
};

const sizeClasses: Record<ButtonSize, string> = {
  md: "h-12 px-5",
  sm: "h-9 px-3",
  icon: "h-10 w-10 p-0",
};

/*
 * Tailwind has no built-in way to let a call site override a base
 * class, so two height or radius classes would both apply and the
 * winner would depend on stylesheet order. This keeps the last class
 * in each conflicting group (height, width, padding, radius, colours)
 * and drops the earlier ones, so e.g. className="h-auto" really does
 * replace the default h-12. Classes with a variant prefix (sm:, lg:,
 * hover:) are kept apart from the unprefixed ones, because the
 * cascade — not this function — decides those.
 */
function groupKey(token: string): string {
  const variantEnd = token.lastIndexOf(":");
  const prefix = variantEnd >= 0 ? token.slice(0, variantEnd + 1) : "";
  const core = variantEnd >= 0 ? token.slice(variantEnd + 1) : token;
  if (/^h-/.test(core)) return `${prefix}h`;
  if (/^w-/.test(core)) return `${prefix}w`;
  if (/^px-/.test(core)) return `${prefix}px`;
  if (/^py-/.test(core)) return `${prefix}py`;
  if (/^p-/.test(core)) return `${prefix}p`;
  if (/^rounded/.test(core)) return `${prefix}rounded`;
  if (/^text-(xs|sm|base|lg|xl|2xl|3xl|4xl)/.test(core))
    return `${prefix}text-size`;
  if (/^text-/.test(core)) return `${prefix}text-color`;
  if (/^bg-/.test(core)) return `${prefix}bg`;
  if (/^border-([0-9]|$)/.test(core)) return `${prefix}border-width`;
  if (/^border-/.test(core)) return `${prefix}border-color`;
  if (/^gap-/.test(core)) return `${prefix}gap`;
  if (/^justify-/.test(core)) return `${prefix}justify`;
  if (/^items-/.test(core)) return `${prefix}items`;
  if (/^font-(display|mono|sans|serif)/.test(core))
    return `${prefix}font-family`;
  if (/^font-/.test(core)) return `${prefix}font-weight`;
  if (/^shadow/.test(core)) return `${prefix}shadow`;
  return token;
}

export function mergeClasses(...lists: (string | undefined)[]): string {
  const seen = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const token of list.split(/\s+/).filter(Boolean)) {
      seen.set(groupKey(token), token);
    }
  }
  return [...seen.values()].join(" ");
}

/*
 * The one button for the whole app. A link-styled button is the same
 * component with an href, so hover and focus stay consistent.
 * No transitions: state changes are instant, including focus.
 */
export function Button({
  variant = "primary",
  size = "md",
  href,
  children,
  className = "",
  ...rest
}: ButtonProps) {
  const classes = mergeClasses(
    "inline-flex items-center justify-center gap-2 border-2 font-display text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50",
    RADIUS,
    variantClasses[variant],
    sizeClasses[size],
    className,
  );

  if (href) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" className={classes} {...rest}>
      {children}
    </button>
  );
}
