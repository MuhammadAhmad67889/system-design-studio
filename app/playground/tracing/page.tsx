"use client";

/*
 * Request tracing view: sampled end-to-end traces from the live
 * run. The engine samples one real request per simulated second
 * and records its hops with per-hop latencies from the engine's
 * own latency terms — so this list is a sample, not a full log,
 * and the page says so with the real numbers: how many traces
 * are kept, and how many requests the run resolved in total.
 * Filters narrow the same list by outcome, by a component the
 * trace crossed, and by the simulation time the trace ended in.
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import {
  ALL_TRACE_FILTERS,
  filterTraces,
  traceOutcomeCounts,
  type TraceOutcome,
} from "@/lib/engine/tracing";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { Input, Select } from "@/components/ui/FormControls";
import { TraceDetail } from "@/components/playground/TraceDetail";

const OUTCOME_LABEL: Record<TraceOutcome, string> = {
  success: "Success",
  failed: "Failed",
  "timed-out": "Timed out",
  slow: "Slow",
};

export default function TracingPage() {
  const traces = usePlaygroundStore((state) => state.engine.traces);
  const topology = usePlaygroundStore((state) => state.topology);
  const modelState = usePlaygroundStore((state) => state.modelState);
  const playing = usePlaygroundStore((state) => state.playing);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const scenario = usePlaygroundStore((state) => state.scenario);
  const play = usePlaygroundStore((state) => state.play);
  const pause = usePlaygroundStore((state) => state.pause);

  const [outcome, setOutcome] = useState<"all" | TraceOutcome>("all");
  const [componentId, setComponentId] = useState<string>("all");
  const [fromSec, setFromSec] = useState("");
  const [toSec, setToSec] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filters = {
    ...ALL_TRACE_FILTERS,
    outcome,
    componentId,
    fromSec: fromSec === "" ? null : Number(fromSec),
    toSec: toSec === "" ? null : Number(toSec),
  };
  const filtered = useMemo(
    () => filterTraces(traces, filters),
    // The filter inputs are part of the filter: re-filter when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [traces, outcome, componentId, fromSec, toSec],
  );
  // Newest first: the most recent sampled request is on top.
  const newestFirst = useMemo(
    () => [...filtered].reverse(),
    [filtered],
  );
  const counts = traceOutcomeCounts(traces);
  const selected = traces.find((trace) => trace.traceId === selectedId) ?? null;
  const totalResolved =
    modelState.servedTotal + modelState.droppedTotal;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold">
          Request tracing
        </h1>
        <p className="mt-3 leading-relaxed text-muted">
          Sampled requests, end to end: the hops each one crossed,
          with the latency of every hop. Click a trace to see its
          spans.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={playing ? "leaf" : "muted"}>
            {stopped ? "Stopped" : playing ? "Running" : "Paused"}
          </Badge>
          <Badge tone="sky">{`t=${modelState.timeSec.toFixed(1)}s`}</Badge>
          <button
            type="button"
            onClick={playing ? pause : play}
            disabled={stopped}
            aria-label={playing ? "Pause simulation" : "Play simulation"}
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold disabled:opacity-50"
          >
            {playing ? "Pause" : "Play"}
          </button>
          <Link
            href="/playground"
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold"
          >
            Back to Playground
          </Link>
          <Link
            href="/playground/observability"
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold"
          >
            Observability
          </Link>
          <Link
            href="/playground/chaos"
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold"
          >
            Chaos Lab
          </Link>
        </div>
        <EstimateLabel className="mt-3" />
      </header>

      <section aria-label="Sample note" className="mt-6">
        <Card className="p-4">
          <p className="text-sm" data-testid="trace-sample-note">
            Showing the most recent {traces.length} sampled requests
            of {Math.round(totalResolved)} resolved requests. One
            request is sampled per simulated second, capped at 200 —
            this is a sample, not a full log. Trace ids are built
            from the run seed and tick index, as an educational
            approximation.
          </p>
          <p className="mt-1 text-sm text-muted">
            {counts.success} succeeded · {counts.failed} failed ·{" "}
            {counts["timed-out"]} timed out · {counts.slow} slow.
          </p>
        </Card>
      </section>

      <section aria-label="Trace filters" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">Filters</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm">
              <span className="mb-1 block font-bold">Outcome</span>
              <Select
                id="trace-filter-outcome"
                value={outcome}
                onChange={(event) =>
                  setOutcome(event.target.value as "all" | TraceOutcome)
                }
              >
                <option value="all">All outcomes</option>
                <option value="success">Success</option>
                <option value="failed">Failed</option>
                <option value="timed-out">Timed out</option>
                <option value="slow">Slow</option>
              </Select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-bold">Component</span>
              <Select
                id="trace-filter-component"
                value={componentId}
                onChange={(event) => setComponentId(event.target.value)}
              >
                <option value="all">All components</option>
                {topology.nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-bold">
                From t (seconds)
              </span>
              <Input
                id="trace-filter-from"
                type="number"
                min={0}
                value={fromSec}
                placeholder="No lower bound"
                onChange={(event) => setFromSec(event.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-bold">To t (seconds)</span>
              <Input
                id="trace-filter-to"
                type="number"
                min={0}
                value={toSec}
                placeholder="No upper bound"
                onChange={(event) => setToSec(event.target.value)}
              />
            </label>
          </div>
          <p className="mt-2 text-sm text-muted">
            {newestFirst.length} of {traces.length} sampled traces
            match.
          </p>
        </Card>
      </section>

      {selected ? (
        <section
          aria-label="Trace detail"
          className="mt-6"
          data-testid="trace-detail"
        >
          <TraceDetail trace={selected} />
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="mt-2 rounded-md border border-line px-2 py-1 text-sm"
          >
            Close detail
          </button>
        </section>
      ) : null}

      <section aria-label="Sampled traces" className="mt-6">
        {newestFirst.length === 0 ? (
          <Card className="p-4">
            <p className="text-sm text-muted">
              {traces.length === 0
                ? "No sampled traces yet — run the simulation (Play on the Playground) and traces appear here as requests flow, one per simulated second."
                : "No sampled traces match these filters. Loosen a filter to see the list again."}
            </p>
          </Card>
        ) : (
          <ul className="space-y-2">
            {newestFirst.map((trace) => (
              <li key={trace.traceId}>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedId(
                      selectedId === trace.traceId ? null : trace.traceId,
                    )
                  }
                  aria-expanded={selectedId === trace.traceId}
                  data-testid="trace-row"
                  className="block w-full rounded-lg border border-line bg-surface p-3 text-left hover:border-line-strong"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">
                      {trace.traceId}
                    </span>
                    <Badge
                      tone={
                        trace.outcome === "success"
                          ? "leaf"
                          : trace.outcome === "slow"
                            ? "sky"
                            : "amber"
                      }
                    >
                      {OUTCOME_LABEL[trace.outcome]}
                    </Badge>
                    <span className="font-mono text-sm">
                      {trace.durationMs.toFixed(1)} ms
                    </span>
                    <span className="text-sm text-muted">
                      t={trace.endTimeSec.toFixed(1)}s
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">
                    {trace.spans
                      .map((span) => span.componentLabel)
                      .join(" → ")}{" "}
                    · {trace.kind} · {trace.key}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-6 text-sm text-muted">
        Scenario: {scenario}. Sampled traces are kept for the live
        run only; Reset starts a new run with a fresh sample.
      </p>
    </div>
  );
}
