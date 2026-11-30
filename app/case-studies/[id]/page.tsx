/*
 * One case study, in the order a designer works through it: problem,
 * requirements, estimates, API, data model, architecture, trade-offs,
 * bottlenecks. Unknown ids 404.
 */

import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { caseStudies, getCaseStudy } from "@/lib/content";
import { caseStudyDiagrams } from "@/data/case-studies";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { CaseStudyDiagram } from "./CaseStudyDiagram";

export function generateStaticParams() {
  return caseStudies.map((study) => ({ id: study.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const study = getCaseStudy(id);
  if (!study) return { title: "Case study not found | System Design Studio" };
  return {
    title: `${study.title} | System Design Studio`,
    description: study.problem,
  };
}

function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-line bg-surface p-6">
      <h2 className="text-xl font-bold">{title}</h2>
      {intro && (
        <p className="mt-2 text-sm leading-relaxed text-muted">{intro}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function CaseStudyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const study = getCaseStudy(id);

  if (!study) {
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-8 text-sm">
        <Link
          href="/case-studies"
          className="inline-flex items-center gap-1 text-muted underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          All case studies
        </Link>
      </nav>

      <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
        {study.title}
      </h1>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={difficultyTone(study.difficulty)}>
          {study.difficulty}
        </Badge>
        <span className="text-muted">About {study.estMin} min</span>
      </p>

      <div className="mt-10 space-y-8">
        <Section title="1. The problem">
          <p className="leading-relaxed">{study.problem}</p>
        </Section>

        {caseStudyDiagrams[study.id] ? (
          <Section
            title="Architecture at a glance"
            intro="The shape of the design before the details. Play the animation to follow a request through it; the caption below the diagram says the same thing in words."
          >
            <CaseStudyDiagram diagram={caseStudyDiagrams[study.id]} />
          </Section>
        ) : null}

        <Section
          title="2. Requirements"
          intro="Check each one off as your design covers it. If a requirement is vague, write down the assumption you are making."
        >
          <ul className="space-y-2.5">
            {study.requirements.map((requirement) => (
              <li
                key={requirement}
                className="flex items-start gap-3 leading-relaxed"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-line bg-leaf text-xs font-bold"
                >
                  ✓
                </span>
                {requirement}
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="3. Back-of-the-envelope estimates"
          intro="These numbers are assumptions for working through the design, not measured traffic. Change them and the design should still hold up."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    What
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Estimate
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    Why
                  </th>
                </tr>
              </thead>
              <tbody>
                {study.estimates.map((row) => (
                  <tr
                    key={row.label}
                    className="border-b border-line last:border-b-0"
                  >
                    <td className="py-2.5 pr-4 font-medium">{row.label}</td>
                    <td className="py-2.5 pr-4 font-mono text-sm">
                      {row.value}
                    </td>
                    <td className="py-2.5 text-muted">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="4. API design">
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Method
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Path
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    What it does
                  </th>
                </tr>
              </thead>
              <tbody>
                {study.apis.map((api) => (
                  <tr
                    key={`${api.method} ${api.path}`}
                    className="border-b border-line last:border-b-0"
                  >
                    <td className="py-2.5 pr-4">
                      <code className="rounded border border-line bg-bg px-2 py-0.5 font-mono text-xs font-semibold">
                        {api.method}
                      </code>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-sm break-all">
                      {api.path}
                    </td>
                    <td className="py-2.5 text-muted">{api.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="5. Data model">
          <ul className="list-disc space-y-2 pl-5 leading-relaxed">
            {study.dataModel.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>

        <Section title="6. Architecture">
          <ol className="list-decimal space-y-2 pl-5 leading-relaxed">
            {study.architecture.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Section>

        <Section
          title="7. Trade-offs"
          intro="Every choice gives something up. The pro is what you gain; the con is what you pay."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Choice
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Pro
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    Con
                  </th>
                </tr>
              </thead>
              <tbody>
                {study.tradeoffs.map((row) => (
                  <tr
                    key={row.choice}
                    className="border-b border-line last:border-b-0"
                  >
                    <td className="py-2.5 pr-4 font-medium">{row.choice}</td>
                    <td className="py-2.5 pr-4 text-muted">{row.pro}</td>
                    <td className="py-2.5 text-muted">{row.con}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="8. Bottlenecks">
          <ul className="list-disc space-y-2 pl-5 leading-relaxed">
            {study.bottlenecks.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>

        <Section
          title="9. Non-functional requirements"
          intro="What the system must be like, not just what it must do, grouped by quality."
        >
          <div className="space-y-4">
            {study.nonFunctionalRequirements.map((group) => (
              <div key={group.category}>
                <h3 className="font-bold">{group.category}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 leading-relaxed text-muted">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <Section
          title="10. Failure scenarios"
          intro="Things that can go wrong, what breaks, and how the design answers."
        >
          <div className="space-y-4">
            {study.failureScenarios.map((row) => (
              <div key={row.scenario}>
                <h3 className="font-bold">{row.scenario}</h3>
                <p className="mt-1 leading-relaxed">
                  <strong>Impact: </strong>
                  {row.impact}
                </p>
                <p className="mt-1 leading-relaxed text-muted">
                  <strong>Mitigation: </strong>
                  {row.mitigation}
                </p>
              </div>
            ))}
          </div>
        </Section>

        <Section
          title="11. Scaling strategies"
          intro="How the design grows when the exercise assumptions grow."
        >
          <div className="space-y-4">
            {study.scalingStrategies.map((row) => (
              <div key={row.trigger}>
                <h3 className="font-bold">{row.trigger}</h3>
                <p className="mt-1 leading-relaxed text-muted">{row.approach}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section
          title="12. Cost considerations"
          intro="What drives cost up or down, and the trade-off behind each driver. No prices appear here: the pricing work lands in a later phase, so these are drivers in words, not figures."
        >
          <div className="space-y-4">
            {study.costConsiderations.map((row) => (
              <div key={row.driver}>
                <h3 className="font-bold">{row.driver}</h3>
                <p className="mt-1 leading-relaxed text-muted">{row.tradeoff}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <p className="mt-10">
        <Link
          href="/case-studies"
          className="text-sm font-semibold underline underline-offset-4"
        >
          Back to all case studies
        </Link>
      </p>
    </div>
  );
}
