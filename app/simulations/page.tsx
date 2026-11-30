"use client";

/*
 * Simulations index: one page that points at the three simulation
 * surfaces that already exist. It builds no new simulation — the
 * lesson simulations, the Playground and the Design Lab traffic
 * simulation each keep their own page, and this page links to them.
 * The counts are derived from the real content and model data.
 */

import Link from "next/link";
import { BookOpen, FlaskConical, PenTool } from "lucide-react";
import { getAllLessons, TOTAL_LESSONS } from "@/lib/content";
import { SCENARIOS } from "@/lib/playground";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export default function SimulationsPage() {
  const lessonCount = TOTAL_LESSONS;
  const stepCount = getAllLessons().reduce(
    (sum, lesson) => sum + lesson.steps.length,
    0,
  );
  // SCENARIOS includes the baseline plus the failure scenarios.
  const scenarioCount = SCENARIOS.length - 1;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold sm:text-4xl">Simulations</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          Three places to watch a system run. Each one is a different
          kind of simulation — pick the one that matches what you want
          to learn.
        </p>
      </header>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Card className="flex flex-col p-5 sm:p-6">
          <BookOpen className="h-5 w-5" aria-hidden />
          <h2 className="mt-3 text-lg font-bold">Lesson simulations</h2>
          <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">
            Step-by-step diagrams inside the lessons: each step shows
            how one part of a system behaves, with the numbers written
            out so you can follow the reasoning.
          </p>
          <p className="mt-3 font-mono text-xs text-muted">
            {lessonCount} lessons · {stepCount} stepped diagrams
          </p>
          <div className="mt-4">
            <Button href="/learn" variant="secondary" size="sm">
              Browse lessons
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col p-5 sm:p-6">
          <FlaskConical className="h-5 w-5" aria-hidden />
          <h2 className="mt-3 text-lg font-bold">Playground</h2>
          <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">
            A live, time-stepped model: set the load, pick a scenario,
            and watch throughput, latency, queue depth and error rate
            change as the system runs. Every number is an educational
            estimate, not a benchmark.
          </p>
          <p className="mt-3 font-mono text-xs text-muted">
            {scenarioCount} scenarios plus a baseline
          </p>
          <div className="mt-4">
            <Button href="/playground" variant="secondary" size="sm">
              Open Playground
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col p-5 sm:p-6">
          <PenTool className="h-5 w-5" aria-hidden />
          <h2 className="mt-3 text-lg font-bold">
            Design Lab traffic simulation
          </h2>
          <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">
            Traffic playing across your own architecture on the Design
            Lab canvas. Play and pause the flow, change the rate, and
            try a spike or a node failure: the scenario marks the
            affected node and writes what happened to the event log.
          </p>
          <p className="mt-3 font-mono text-xs text-muted">
            Play, pause and rate · spike and failure scenarios
          </p>
          <div className="mt-4">
            <Button href="/design-lab" variant="secondary" size="sm">
              Open Design Lab
            </Button>
          </div>
        </Card>
      </div>

      <p className="mt-8 text-sm leading-relaxed text-muted">
        Not sure where to start?{" "}
        <Link href="/learn" className="text-ink underline">
          Learn a concept first
        </Link>
        , then test it in the{" "}
        <Link href="/playground" className="text-ink underline">
          Playground
        </Link>
        .
      </p>
    </div>
  );
}
