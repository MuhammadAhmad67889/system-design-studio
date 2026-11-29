import Link from "next/link";
import { NAV_LINKS } from "@/lib/nav-links";

export function Footer() {
  return (
    <footer className="border-t-[1.5px] border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="whitespace-nowrap font-display text-sm font-bold">
          SYSTEM DESIGN{" "}
          <span className="rounded bg-leaf px-1 py-0.5 text-xs">Studio</span>
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm text-muted hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-muted">
          Learn how systems scale, one lesson at a time.
        </p>
      </div>
    </footer>
  );
}
