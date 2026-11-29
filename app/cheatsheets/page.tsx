"use client";

/*
 * Cheatsheet library: search and filter over the sheets in `data/cheatsheets`.
 * Filtering runs in the browser so typing feels instant. While the library
 * is empty (content still being written) we say so plainly instead of
 * showing placeholder cards.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { cheatsheets } from "@/lib/content";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

const ALL = "All";

export default function CheatsheetsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const sheet of cheatsheets) {
      if (!seen.includes(sheet.category)) seen.push(sheet.category);
    }
    return [ALL, ...seen];
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cheatsheets.filter((sheet) => {
      const inCategory = category === ALL || sheet.category === category;
      if (!inCategory) return false;
      if (!q) return true;
      const haystack =
        `${sheet.title} ${sheet.summary} ${sheet.category}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [query, category]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <nav
        aria-label="Sections"
        className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm"
      >
        <Link
          href="/"
          className="text-muted underline-offset-4 hover:underline"
        >
          Home
        </Link>
        <Link
          href="/cheatsheets"
          aria-current="page"
          className="font-semibold underline underline-offset-4"
        >
          Cheatsheets
        </Link>
        <Link
          href="/case-studies"
          className="text-muted underline-offset-4 hover:underline"
        >
          Case Studies
        </Link>
        <Link
          href="/calculator"
          className="text-muted underline-offset-4 hover:underline"
        >
          Calculator
        </Link>
      </nav>

      <p className="font-display text-sm text-muted">Quick reference</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Cheatsheets</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Short, scannable summaries of the ideas each lesson teaches: the
        formula, the rule of thumb, and when to reach for it.
      </p>

      {cheatsheets.length === 0 ? (
        <div className="mt-10 rounded-lg border border-line bg-surface p-8">
          <h2 className="text-xl font-bold">No cheatsheets yet</h2>
          <p className="mt-2 text-muted">
            Cheatsheets are still being written. Check back soon. New sheets
            land alongside their lessons.
          </p>
          <Button href="/calculator" className="mt-5">
            Try the capacity calculator instead
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
            <label htmlFor="cheatsheet-search" className="sr-only">
              Search cheatsheets
            </label>
            <input
              id="cheatsheet-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title, summary, or category…"
              className="w-full rounded-md border border-line-strong bg-surface px-4 py-2.5 text-ink placeholder:text-muted sm:max-w-md"
            />
          </div>

          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Filter by category"
          >
            {categories.map((name) => (
              <Button
                key={name}
                size="sm"
                variant={category === name ? "primary" : "secondary"}
                onClick={() => setCategory(name)}
                aria-pressed={category === name}
                className={`rounded-full ${category === name ? "" : "border-line bg-surface"}`}
              >
                {name}
              </Button>
            ))}
          </div>

          {visible.length === 0 ? (
            <div className="mt-10 rounded-lg border border-line bg-surface p-8">
              <h2 className="text-xl font-bold">
                No cheatsheets match that search
              </h2>
              <p className="mt-2 text-muted">
                Try a different word, or clear the category filter.
              </p>
              <Button
                className="mt-5"
                onClick={() => {
                  setQuery("");
                  setCategory(ALL);
                }}
              >
                Clear search and filters
              </Button>
            </div>
          ) : (
            <>
              <p className="mt-6 text-sm text-muted" aria-live="polite">
                Showing {visible.length} of {cheatsheets.length} cheatsheets.
              </p>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {visible.map((sheet) => (
                  <li key={sheet.id}>
                    <Link
                      href={`/cheatsheets/${sheet.id}`}
                      className="block h-full rounded-lg border border-line bg-surface p-5 transition-transform motion-reduce:transition-none hover:-translate-y-0.5"
                    >
                      <h2 className="mt-2 text-lg font-bold leading-snug">
                        {sheet.title}
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-muted">
                        {sheet.summary}
                      </p>
                      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                        <Badge tone={difficultyTone(sheet.difficulty)}>
                          {sheet.difficulty}
                        </Badge>
                        <Badge>{sheet.category}</Badge>
                        <span className="text-muted">
                          {sheet.readMin} min read
                        </span>
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
