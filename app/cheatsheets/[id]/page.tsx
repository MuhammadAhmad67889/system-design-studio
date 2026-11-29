/*
 * One cheatsheet, section by section. Formulas get a copy button because
 * learners paste them into their own notes. Unknown ids 404.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { cheatsheets, getCheatsheet, getLesson } from "@/lib/content";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { CopyButton } from "@/components/ui/CopyButton";
import type { CheatsheetSection } from "@/lib/types";

/** Plain-text version of one section, for the "Copy section" button. */
function formatSection(section: CheatsheetSection): string {
  const lines: string[] = [section.heading, section.body];
  for (const bullet of section.bullets ?? []) lines.push(`- ${bullet}`);
  if (section.formula) lines.push(`Formula: ${section.formula}`);
  return lines.join("\n");
}

export function generateStaticParams() {
  return cheatsheets.map((sheet) => ({ id: sheet.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const sheet = getCheatsheet(id);
  if (!sheet) return { title: "Cheatsheet not found | System Design Studio" };
  return {
    title: `${sheet.title} | System Design Studio`,
    description: sheet.summary,
  };
}

export default async function CheatsheetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sheet = getCheatsheet(id);

  if (!sheet) {
    notFound();
  }

  const relatedLessons = (sheet.relatedLessons ?? [])
    .map((lessonId) => getLesson(lessonId))
    .filter(
      (lesson): lesson is NonNullable<typeof lesson> => lesson !== undefined,
    );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-8 text-sm">
        <Link
          href="/cheatsheets"
          className="inline-flex items-center gap-1 text-muted underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          All cheatsheets
        </Link>
      </nav>

      <p className="font-display text-sm text-muted">{sheet.category}</p>
      <h1 className="mt-2 text-3xl font-bold leading-tight sm:text-4xl">
        {sheet.title}
      </h1>
      <p className="mt-3 text-lg leading-relaxed text-muted">{sheet.summary}</p>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={difficultyTone(sheet.difficulty)}>
          {sheet.difficulty}
        </Badge>
        <span className="text-muted">{sheet.readMin} min read</span>
      </p>

      <div className="mt-10 space-y-8">
        {sheet.sections.map((section) => (
          <section
            key={section.heading}
            className="rounded-lg border border-line bg-surface p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold">{section.heading}</h2>
              <CopyButton
                text={formatSection(section)}
                label={`Copy section: ${section.heading}`}
              />
            </div>
            <p className="mt-3 leading-relaxed">{section.body}</p>
            {section.bullets && section.bullets.length > 0 && (
              <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
            {section.formula && (
              <div className="mt-4 flex items-start justify-between gap-3 rounded-md border border-line bg-bg p-4">
                <code className="font-mono text-sm leading-relaxed break-words">
                  {section.formula}
                </code>
                <CopyButton
                  text={section.formula}
                  label={`Copy formula: ${section.formula}`}
                />
              </div>
            )}
          </section>
        ))}
      </div>

      {relatedLessons.length > 0 && (
        <section className="mt-10" aria-labelledby="related-lessons">
          <h2 id="related-lessons" className="text-xl font-bold">
            Related lessons
          </h2>
          <ul className="mt-4 space-y-3">
            {relatedLessons.map((lesson) => (
              <li key={lesson.id}>
                <Link
                  href={`/learn/${lesson.id}`}
                  className="block rounded-lg border border-line bg-surface p-4 hover:-translate-y-0.5 transition-transform motion-reduce:transition-none"
                >
                  <span className="font-semibold">
                    Lesson {lesson.number}: {lesson.title}
                  </span>
                  <span className="mt-1 block text-sm text-muted">
                    {lesson.intro}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-10">
        <Link
          href="/cheatsheets"
          className="text-sm font-semibold underline underline-offset-4"
        >
          Back to all cheatsheets
        </Link>
      </p>
    </div>
  );
}
