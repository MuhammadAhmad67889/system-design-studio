"use client";

/*
 * Chaos Lab: the dedicated failure experimentation environment.
 * One experiment at a time runs against the same live run as the
 * Playground — the tick loop lives in the /playground layout, so
 * the run keeps advancing here and survives navigation between
 * the Playground, observability, tracing, and this page. Every
 * number on this page comes from the engine or the recorded
 * history: the comparison averages the snapshots, and the report
 * is computed from the recorded run.
 */

import Link from "next/link";
import { useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { usePlaygroundViewModel } from "@/components/playground/usePlaygroundViewModel";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { PlaygroundControls } from "@/components/playground/PlaygroundControls";
import { PlaygroundDiagram } from "@/components/playground/PlaygroundDiagram";
import { PlaygroundMetricCard } from "@/components/playground/PlaygroundMetricCard";
import { ChaosControls } from "@/components/playground/ChaosControls";
import { ChaosComparison } from "@/components/playground/ChaosComparison";
import { ChaosReport } from "@/components/playground/ChaosReport";
import { chaosTypeDef } from "@/lib/engine/chaos";
import type { SimMetric } from "@/lib/types";

type MetricTone = NonNullable<SimMetric["tone"]>;

function latencyTone(latencyMs: number): MetricTone {
  if (latencyMs > 500) return "bad";
  if (latencyMs > 200) return "warn";
  return "good";
}

function utilizationTone(utilization: number): MetricTone {
  if (utilization > 0.95) return "bad";
  if (utilization > 0.8) return "warn";
  return "good";
}

function errorTone(errorRate: number): MetricTone {
  if (errorRate > 0.05) return "bad";
  if (errorRate > 0.01) return "warn";
  return "good";
}

function queueTone(queueDepth: number): MetricTone {
  if (queueDepth > 200) return "bad";
  if (queueDepth > 50) return "warn";
  return "default";
}

export default function ChaosPage() {
  const playing = usePlaygroundStore((state) => state.playing);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const stoppedReason = usePlaygroundStore((state) => state.stoppedReason);
  const speed = usePlaygroundStore((state) => state.speed);
  const history = usePlaygroundStore((state) => state.history);
  const experiments = usePlaygroundStore((state) => state.experiments);
  const { metrics, displayState, viewModel } = usePlaygroundViewModel();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const latest = experiments.length > 0 ? experiments[experiments.length - 1]! : null;
  const selected =
    experiments.find((item) => item.id === selectedId) ?? latest;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold">Chaos Lab</h1>
        <p className="mt-3 leading-relaxed text-muted">
          Break the system on purpose and watch what happens: inject
          a failure, see the metrics move, compare before and after,
          and read a report computed from the recorded run.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={playing ? "leaf" : "muted"}>
            {stopped ? "Stopped" : playing ? "Running" : "Paused"}
          </Badge>
          <Badge tone="sky">
            {`t=${displayState.timeSec.toFixed(1)}s · ${displayState.serverCount} server${displayState.serverCount === 1 ? "" : "s"}`}
          </Badge>
          {displayState.dbFailed ? (
            <Badge tone="amber">Database down</Badge>
          ) : null}
          {stopped && stoppedReason ? (
            <span className="text-sm">{stoppedReason} Reset to run again.</span>
          ) : null}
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
            href="/playground/tracing"
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold"
          >
            Request tracing
          </Link>
        </div>
        <EstimateLabel className="mt-3" />
      </header>

      <section aria-label="Live system diagram" className="mt-6">
        <PlaygroundDiagram
          viewModel={viewModel}
          playing={playing}
          speed={speed}
        />
      </section>

      <section
        aria-label="Live metrics"
        className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <PlaygroundMetricCard
          label="Offered load"
          value={String(Math.round(metrics.offeredRps))}
          unit="req/s"
          history={history.map((sample) => sample.offeredRps)}
        />
        <PlaygroundMetricCard
          label="Served throughput"
          value={String(Math.round(metrics.throughputRps))}
          unit="req/s"
          tone={errorTone(metrics.errorRate)}
          history={history.map((sample) => sample.throughputRps)}
        />
        <PlaygroundMetricCard
          label="Latency"
          value={String(Math.round(metrics.latencyMs))}
          unit="ms"
          tone={latencyTone(metrics.latencyMs)}
          history={history.map((sample) => sample.latencyMs)}
        />
        <PlaygroundMetricCard
          label="Utilization"
          value={String(Math.round(metrics.utilization * 100))}
          unit="%"
          tone={utilizationTone(metrics.utilization)}
          history={history.map((sample) => sample.utilization)}
        />
        <PlaygroundMetricCard
          label="Error rate"
          value={(metrics.errorRate * 100).toFixed(1)}
          unit="%"
          tone={errorTone(metrics.errorRate)}
          history={history.map((sample) => sample.errorRate)}
        />
        <PlaygroundMetricCard
          label="Queue depth"
          value={String(Math.round(metrics.queueDepth))}
          unit="waiting"
          tone={queueTone(metrics.queueDepth)}
          history={history.map((sample) => sample.queueDepth)}
        />
      </section>

      <section aria-label="Controls" className="mt-6">
        <PlaygroundControls />
      </section>

      <section aria-label="Experiment controls" className="mt-6">
        <ChaosControls />
      </section>

      <section aria-label="Experiments" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">Experiments</h2>
          {experiments.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              No experiments yet in this run. Start one above — it
              appears here with its comparison and report.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {[...experiments].reverse().map((experiment) => {
                const def = chaosTypeDef(experiment.type);
                const isSelected = selected?.id === experiment.id;
                return (
                  <li key={experiment.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(experiment.id)}
                      aria-pressed={isSelected}
                      className={`w-full rounded-lg border-[1.5px] px-3 py-2 text-left text-sm ${
                        isSelected
                          ? "border-accent bg-raised font-bold"
                          : "border-line bg-bg"
                      }`}
                    >
                      {def?.label ?? experiment.type} on{" "}
                      {experiment.targetLabel} — started t=
                      {experiment.startedAtSec.toFixed(1)}s ·{" "}
                      {experiment.status === "running"
                        ? "running"
                        : experiment.status === "ended"
                          ? `ended t=${experiment.endedAtSec?.toFixed(1) ?? "?"}s`
                          : `stopped t=${experiment.endedAtSec?.toFixed(1) ?? "?"}s`}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      <section aria-label="Before and after comparison" className="mt-6">
        <ChaosComparison experiment={selected} />
      </section>

      {selected ? (
        <section aria-label="Experiment report" className="mt-6">
          <ChaosReport experiment={selected} />
        </section>
      ) : null}

      <p className="mt-6 text-sm text-muted">
        The numbers here come from a small teaching model, not a real
        system. Use them to build intuition, not to size anything.
      </p>
    </div>
  );
}
