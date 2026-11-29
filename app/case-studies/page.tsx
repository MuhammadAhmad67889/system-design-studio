/*
 * Case study library: one card per design problem, with a link into the
 * full walkthrough. While no case studies are published yet, the page says
 * so plainly instead of inventing entries.
 */

import Link from "next/link";
import { caseStudies } from "@/lib/content";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export default function CaseStudiesPage() {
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
          className="text-muted underline-offset-4 hover:underline"
        >
          Cheatsheets
        </Link>
        <Link
          href="/case-studies"
          aria-current="page"
          className="font-semibold underline underline-offset-4"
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

      <p className="font-display text-sm text-muted">
        Design it yourself, then compare
      </p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Case Studies</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Real systems, broken down the way an interviewer would: the problem, the
        numbers, the API, the data model, and the trade-offs. Read the problem
        first and sketch your own design before scrolling to the walkthrough.
      </p>

      {caseStudies.length === 0 ? (
        <div className="mt-10 rounded-lg border border-line bg-surface p-8">
          <h2 className="text-xl font-bold">No case studies yet</h2>
          <p className="mt-2 text-muted">
            The first case study is still being written. In the meantime, the
            cheatsheets cover the building blocks you will need.
          </p>
          <Button href="/cheatsheets" className="mt-5">
            Browse cheatsheets
          </Button>
        </div>
      ) : (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {caseStudies.map((study) => (
            <li key={study.id} className="flex">
              <article className="flex w-full flex-col rounded-lg border border-line bg-surface p-5">
                <h2 className="text-lg font-bold leading-snug">
                  {study.title}
                </h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">
                  {study.problem}
                </p>
                <p className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={difficultyTone(study.difficulty)}>
                    {study.difficulty}
                  </Badge>
                  <span className="text-muted">About {study.estMin} min</span>
                </p>
                <Button
                  href={`/case-studies/${study.id}`}
                  className="mt-5 w-full"
                >
                  Start Design
                </Button>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
