/*
 * Interview Arena (Phase 7).
 *
 * Ten design problems, a transparent rubric shown up front, and
 * sessions saved locally. The design workspace is the Design Lab
 * and the simulation run is the Playground — the Arena does not
 * build a second editor or a second engine.
 *
 * Automated evaluation is practice with clear criteria, never a
 * verdict: the page says plainly that it is not equivalent to a
 * real interview.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { INTERVIEW_PROBLEMS } from "@/data/interview-problems";
import { RUBRIC_CRITERIA } from "@/lib/arena-rubric";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

export const metadata: Metadata = {
  title: "Interview Arena | System Design Studio",
  description: "Ten system design interview problems with a transparent rubric. Practice, not a real interview.",
};

export default function InterviewArenaPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <Badge tone="sky">Practice, not a real interview</Badge>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Interview Arena</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          Ten design problems to work through, from a rate limiter to a video streaming platform. You design in the
          Design Lab, test in the Playground, and get an evaluation against a rubric you can see in full before you start.
        </p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Automated evaluation is never presented as equivalent to a real interview. It is practice with clear
          criteria: it can show what your design covers and what it misses, and it cannot judge how you think, explain,
          or adapt — which is what a real interview is for.
        </p>
      </header>

      <section aria-label="Problems" className="mt-8">
        <h2 className="text-xl font-bold">Problems</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {INTERVIEW_PROBLEMS.map((problem) => (
            <Card key={problem.id} className="p-5">
              <div className="flex items-center gap-2">
                <Badge tone={difficultyTone(problem.difficulty)}>{problem.difficulty}</Badge>
                <span className="text-sm text-muted">About {problem.estMin} minutes</span>
              </div>
              <h3 className="mt-3 text-lg font-bold">
                <Link className="underline" href={`/interview-arena/${problem.id}`}>{problem.title}</Link>
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{problem.problem.slice(0, 220)}…</p>
              <p className="mt-3 text-sm">{problem.requirements.length} requirements · {problem.estimates.length} scale assumptions</p>
            </Card>
          ))}
        </div>
      </section>

      <section aria-label="Rubric" className="mt-10">
        <h2 className="text-xl font-bold">The rubric, in full</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Every problem is scored against the same ten criteria. Each is worth 0, 1, or 2 points from the design
          itself, with the evidence shown next to the score — 20 points in total. Trade-offs are scored from the notes
          you write, because a graph cannot show what you were thinking.
        </p>
        <Card className="mt-4 p-5 sm:p-6">
          <ol className="space-y-3">
            {RUBRIC_CRITERIA.map((criterion, index) => (
              <li key={criterion.id} className="text-sm leading-relaxed">
                <span className="font-bold">{index + 1}. {criterion.title} (0–2):</span> {criterion.full}
              </li>
            ))}
          </ol>
        </Card>
      </section>

      <section aria-label="How a session works" className="mt-10">
        <h2 className="text-xl font-bold">How a session works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>Pick a problem and read its requirements and scale assumptions.</li>
          <li>Open the starter in the Design Lab and design your architecture there.</li>
          <li>Run the Playground to see how a system like yours behaves under load.</li>
          <li>Write down your trade-offs, then evaluate your saved design against the rubric.</li>
          <li>Your session stays in this browser, like the rest of your progress.</li>
        </ol>
      </section>
    </div>
  );
}
