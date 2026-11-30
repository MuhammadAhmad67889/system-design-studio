"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, X } from "lucide-react";
import { TOTAL_LESSONS } from "@/lib/content";
import { SIDEBAR_LINKS } from "@/lib/nav-links";
import { useProgressStore } from "@/store/progress-store";
import { SearchBox } from "@/components/ui/SearchBox";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { ChapterTree } from "@/components/learn/ChapterTree";
import { percentComplete } from "@/lib/progress";

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
}

/* Selector for the elements Tab can reach inside the drawer. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/*
 * Slide-out drawer for small screens: nav links, the full chapter
 * tree, and a progress summary. Width is capped well under 360px
 * (85vw, max 320px) so it can never push the page sideways.
 *
 * While open, Escape closes it, Tab stays inside it, and focus
 * returns to whatever opened it when it closes.
 */
export function MobileDrawer({ open, onClose }: MobileDrawerProps) {
  const pathname = usePathname();
  const completedLessonIds = useProgressStore(
    (state) => state.completedLessonIds,
  );
  const completedCount = completedLessonIds.length;

  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  // onClose is an inline arrow from the caller, so its identity changes
  // every render; the ref keeps the effect below from re-running on it.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;

    // Remember what opened the drawer so focus can go back there.
    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable =
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const trigger = triggerRef.current;
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
    >
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/40"
      />
      <div
        ref={panelRef}
        className="absolute inset-y-0 left-0 flex w-[85vw] max-w-[320px] flex-col overflow-y-auto border-r-[1.5px] border-line bg-surface"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="whitespace-nowrap font-display text-sm font-bold">
            SYSTEM DESIGN{" "}
            <span className="rounded bg-leaf px-1 py-0.5 text-xs">Studio</span>
          </span>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-ink"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="border-b border-line px-4 py-3">
          <SearchBox />
        </div>

        <nav aria-label="Mobile" className="border-b border-line px-2 py-2">
          {SIDEBAR_LINKS.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={onClose}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 font-display text-sm font-bold ${
                  active ? "bg-leaf text-ink" : "text-ink hover:bg-raised"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">{link.label}</span>
                <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
              </Link>
            );
          })}
        </nav>

        <div className="border-b border-line px-4 py-3">
          <p className="font-display text-xs font-bold text-muted">
            Your progress
          </p>
          <p className="mt-1 font-mono text-sm text-ink">
            {completedCount} of {TOTAL_LESSONS} lessons complete
          </p>
          <div className="mt-2">
            <ProgressBar
              value={percentComplete(completedCount, TOTAL_LESSONS)}
              label="Overall lesson progress"
            />
          </div>
        </div>

        <div className="flex-1 px-2 py-2">
          <p className="px-3 pb-1 pt-2 font-display text-xs font-bold text-muted">
            Chapters
          </p>
          <ChapterTree variant="collapsible" onNavigate={onClose} />
        </div>
      </div>
    </div>
  );
}
