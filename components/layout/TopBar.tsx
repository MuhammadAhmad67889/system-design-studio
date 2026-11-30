"use client";

import Link from "next/link";
import { Menu, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { Tooltip } from "@/components/ui/Tooltip";

interface TopBarProps {
  onOpenMenu: () => void;
  onOpenPalette: () => void;
}

/*
 * Top bar: menu button on small screens, search trigger that opens
 * the command palette, and the theme toggle. The brand lives in the
 * sidebar on desktop and here on small screens.
 */
export function TopBar({ onOpenMenu, onOpenPalette }: TopBarProps) {
  const { toggleTheme } = useTheme();

  return (
    <header className="sticky top-0 z-40 border-b-[1.5px] border-line bg-bg/95 backdrop-blur">
      <div className="flex h-16 w-full items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-line bg-surface text-ink lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>

        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-baseline gap-2 whitespace-nowrap lg:hidden"
        >
          <span className="font-display text-base font-bold tracking-tight text-ink">
            SYSTEM DESIGN
          </span>
          <span className="rounded-md bg-leaf px-1.5 py-0.5 font-display text-xs font-bold text-ink">
            Studio
          </span>
        </Link>

        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Search (Ctrl+K)"
          className="ml-auto flex h-10 min-w-0 items-center gap-2 rounded-lg border-[1.5px] border-line bg-surface px-3 text-sm text-muted hover:text-ink lg:ml-0 lg:w-full lg:max-w-xs"
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden />
          <span className="hidden min-w-0 flex-1 truncate text-left sm:inline">
            Search lessons, cheatsheets…
          </span>
          <kbd className="ml-auto hidden shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted sm:inline">
            Ctrl K
          </kbd>
        </button>

        {/* Both icons render and CSS picks the visible one: the
            button must look identical on the server render and the
            first client render, or dark-mode visitors get a
            hydration mismatch. The .dark class on <html> decides. */}
        <Tooltip label="Switch theme" position="bottom">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Switch theme"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-line bg-surface text-ink"
          >
            <Sun className="hidden h-5 w-5 dark:block" aria-hidden />
            <Moon className="h-5 w-5 dark:hidden" aria-hidden />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
