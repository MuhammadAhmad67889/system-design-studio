"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { Footer } from "@/components/layout/Footer";
import { CommandPalette } from "@/components/command-palette/CommandPalette";

const COLLAPSED_KEY = "sds-sidebar-collapsed";

/* Client only; the server render always starts expanded. */
function readCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    // Blocked storage just leaves the sidebar expanded.
    return false;
  }
}

/*
 * The app shell: sidebar + top bar around the page content, the
 * mobile drawer under the lg breakpoint, and the command palette.
 * Cmd+K / Ctrl+K opens the palette from anywhere. The collapsed
 * choice is remembered in localStorage and applied after mount
 * (see below); the palette remounts on every open, so each open
 * starts with a blank query.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // The sidebar starts expanded so the first client render matches
  // the server render, which has no localStorage. The stored choice
  // is applied once, after mount, in the effect below; a collapsed
  // visitor sees the sidebar narrow a beat after load, which is the
  // cost of matching the server HTML.
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML. This runs once by design,
    // so the cascading renders the rule below warns about do not apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(readCollapsed());
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setPaletteOpen((current) => !current);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function toggleCollapse() {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(COLLAPSED_KEY, String(next));
      } catch {
        // Blocked storage must not break the toggle.
      }
      return next;
    });
  }

  return (
    <>
      {/*
       * Skip link: jumps to the page content. It only becomes visible
       * when focused, so keyboard users can bypass the nav. The target
       * id lives on the shell's <main> below.
       */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:border-[1.5px] focus:border-line focus:bg-surface focus:px-4 focus:py-2 focus:font-display focus:text-sm focus:font-bold focus:text-ink"
      >
        Skip to main content
      </a>

      <div className="flex min-h-screen">
        <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapse} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            onOpenMenu={() => setDrawerOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
          />
          <main id="main-content" className="min-w-0 flex-1">
            {children}
          </main>
          <Footer />
        </div>
      </div>

      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      {paletteOpen ? (
        <CommandPalette
          open
          onClose={() => setPaletteOpen(false)}
        />
      ) : null}
    </>
  );
}
