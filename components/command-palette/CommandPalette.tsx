"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { searchEntries } from "@/lib/content";
import type { SearchEntry } from "@/lib/types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const MAX_RESULTS = 8;

const KIND_LABELS: Record<SearchEntry["kind"], string> = {
  lesson: "Lesson",
  cheatsheet: "Cheatsheet",
  "case-study": "Case study",
  lab: "Lab",
  quiz: "Quiz",
};

/*
 * Command palette: Cmd+K / Ctrl+K anywhere in the app. It searches
 * the same index as /search (searchEntries in lib/content.ts) with
 * the same relevance rules — title matches first, then subtitle,
 * then body text. Arrow keys move, Enter opens the highlighted
 * result, Escape closes, and focus returns to whatever opened it.
 */
export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  // onClose is an inline arrow from the caller, so its identity
  // changes every render; the ref keeps the effect from re-running.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const results = useMemo(() => searchEntries(query).slice(0, MAX_RESULTS), [query]);

  useEffect(() => {
    if (!open) return undefined;
    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    inputRef.current?.focus();
    return () => {
      const trigger = triggerRef.current;
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, [open ]);

  function goTo(entry: SearchEntry) {
    onCloseRef.current();
    router.push(entry.href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCloseRef.current();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        results.length === 0 ? 0 : Math.min(current + 1, results.length - 1),
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const entry = results[activeIndex];
      if (entry) goTo(entry);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[15vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Search"
    >
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/40"
      />
      <div className="relative w-full max-w-lg overflow-hidden rounded-lg border-[1.5px] border-line bg-surface shadow-lg">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search lessons, cheatsheets, case studies…"
            aria-label="Search the studio"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="command-palette-results"
            aria-activedescendant={
              results[activeIndex]
                ? `command-palette-result-${activeIndex}`
                : undefined
            }
            className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
          />
          <kbd className="shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted">
            Esc
          </kbd>
        </div>

        {query.trim().length < 2 ? (
          <p className="px-4 py-4 text-sm text-muted">
            Type at least two characters to search lessons, cheatsheets,
            case studies, labs and quiz questions.
          </p>
        ) : results.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted">
            No results for “{query.trim()}”. Try a different word.
          </p>
        ) : (
          <ul
            id="command-palette-results"
            role="listbox"
            aria-label="Search results"
            className="max-h-[50vh] overflow-y-auto py-1"
          >
            {results.map((entry, index) => (
              <li key={`${entry.kind}:${entry.id}`} role="option"
                id={`command-palette-result-${index}`}
                aria-selected={index === activeIndex}
              >
                <button
                  type="button"
                  onClick={() => goTo(entry)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`flex w-full items-start gap-3 px-4 py-2.5 text-left ${
                    index === activeIndex ? "bg-leaf" : ""
                  }`}
                >
                  <span className="mt-0.5 shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 font-display text-[11px] font-bold text-muted">
                    {KIND_LABELS[entry.kind]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">
                      {entry.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {entry.subtitle}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-xs text-muted">
          <span>Arrow keys to move</span>
          <span>Enter to open</span>
          <span>Esc to close</span>
        </p>
      </div>
    </div>
  );
}
