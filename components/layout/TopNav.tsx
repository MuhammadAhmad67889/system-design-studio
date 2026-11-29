"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { SearchBox } from "@/components/ui/SearchBox";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { NAV_LINKS } from "@/lib/nav-links";

export function TopNav() {
  const pathname = usePathname();
  const { toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <>
      {/*
       * Skip link: jumps to the page content. It only becomes visible
       * when focused, so keyboard users can bypass the nav. The target
       * id lives on the layout's <main> (see app/layout.tsx).
       */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:border-[1.5px] focus:border-line focus:bg-surface focus:px-4 focus:py-2 focus:font-display focus:text-sm focus:font-bold focus:text-ink"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b-[1.5px] border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-line bg-surface text-ink lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>

          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-baseline gap-2 whitespace-nowrap"
          >
            <span className="font-display text-base font-bold tracking-tight text-ink sm:text-lg">
              SYSTEM DESIGN
            </span>
            <span className="rounded-md bg-leaf px-1.5 py-0.5 font-display text-xs font-bold text-ink">
              Studio
            </span>
          </Link>

          <nav
            aria-label="Main"
            className="ml-2 hidden items-center gap-0.5 lg:flex"
          >
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-lg px-2 py-2 font-display text-sm font-bold transition-colors ${
                    active
                      ? "bg-leaf text-ink"
                      : "text-muted hover:bg-surface hover:text-ink"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto hidden w-full max-w-[160px] xl:block">
            <SearchBox placeholder="Search" />
          </div>

          {/* Both icons render and CSS picks the visible one: the
              button must look identical on the server render and the
              first client render, or dark-mode visitors get a
              hydration mismatch. The .dark class on <html> decides. */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Switch theme"
            className="ml-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-line bg-surface text-ink xl:ml-0"
          >
            <Sun className="hidden h-5 w-5 dark:block" aria-hidden />
            <Moon className="h-5 w-5 dark:hidden" aria-hidden />
          </button>
        </div>
      </header>

      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}
