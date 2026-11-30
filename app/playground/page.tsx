"use client";

/*
 * Simulation Playground: a live, hands-on model of a small system
 * under load. The diagram, the metric cards and the event timeline
 * all read the same model state from the playground store, and every
 * number on the page comes from `deriveMetrics` — nothing is
 * hardcoded or decorative.
 *
 * The tick loop lives in the /playground layout, so the run keeps
 * advancing on the observability and tracing views too. When the
 * user prefers reduced motion the run starts paused and only the
 * Step button moves it forward.
 */

import Link from "next/link";
import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { parsePlaygroundScenario } from "@/lib/playground-deep-link";
import { usePlaygroundStore } from "@/store/playground-store";
import { usePlaygroundViewModel } from "@/components/playground/usePlaygroundViewModel";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { PlaygroundControls } from "@/components/playground/PlaygroundControls";
import { PlaygroundDiagram } from "@/components/playground/PlaygroundDiagram";
import { PlaygroundMetricCard } from "@/components/playground/PlaygroundMetricCard";
import { EventTimeline } from "@/components/playground/EventTimeline";
import { TrafficControls } from "@/components/playground/TrafficControls";
import { RoutingPanel } from "@/components/playground/RoutingPanel";
import { NetworkPanel } from "@/components/playground/NetworkPanel";
import { CachePanel } from "@/components/playground/CachePanel";
import { DatabasePanel } from "@/components/playground/DatabasePanel";
import { QueuePanel } from "@/components/playground/QueuePanel";
import { AutoscalingPanel } from "@/components/playground/AutoscalingPanel";
import { FailurePanel } from "@/components/playground/FailurePanel";
import { MetricsDetail } from "@/components/playground/MetricsDetail";
import { HistoryPanel } from "@/components/playground/HistoryPanel";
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

export function PlaygroundContent() {
  const playing = usePlaygroundStore((state) => state.playing);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const stoppedReason = usePlaygroundStore((state) => state.stoppedReason);
  const speed = usePlaygroundStore((state) => state.speed);
  const history = usePlaygroundStore((state) => state.history);
  const scenario = usePlaygroundStore((state) => state.scenario);
  const setScenario = usePlaygroundStore((state) => state.setScenario);
  const searchParams = useSearchParams();
  // A lesson can deep-link here: /playground?scenario=cache-miss
  // opens with that scenario active. Applied once per link: the
  // ref stops the effect re-running when the store updates, so a
  // learner who then picks another scenario in the picker is not
  // yanked back to the linked one.
  const linkedScenario = useRef<string | null>(null);
  useEffect(() => {
    const wanted = parsePlaygroundScenario(searchParams);
    if (wanted === null) return;
    if (linkedScenario.current === wanted) return;
    linkedScenario.current = wanted;
    setScenario(wanted);
  }, [searchParams, setScenario]);
  const traces = usePlaygroundStore((state) => state.engine.traces);
  // One shared view of the run: live, or the recorded moment
  // while scrubbing. The observability and tracing views read
  // the same hook, so the three views never disagree. The tick
  // loop lives in the /playground layout, so the run keeps
  // advancing on those views too.
  const { metrics, displayState, viewModel, extendedMetrics, scrub } =
    usePlaygroundViewModel();


  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold">
          Simulation Playground
        </h1>
        <p className="mt-3 leading-relaxed text-muted">
          Change the load, the servers, or the scenario and watch a
          small system react: queues grow, latency climbs, autoscaling
          adds servers, and a failed database drops requests.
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
          {scrub ? <Badge tone="amber">Viewing recorded history</Badge> : null}
          {stopped && stoppedReason ? (
            <span className="text-sm">{stoppedReason} Reset to run again.</span>
          ) : null}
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

      <section aria-label="Traffic generator" className="mt-6">
        <TrafficControls />
      </section>

      <section
        aria-label="Routing and network"
        className="mt-6 grid gap-4 lg:grid-cols-2"
      >
        <RoutingPanel />
        <NetworkPanel />
      </section>

      <section
        aria-label="Cache, database, and queue behaviour"
        className="mt-6 grid gap-4 lg:grid-cols-3"
      >
        <CachePanel />
        <DatabasePanel />
        <QueuePanel />
      </section>

      <section
        aria-label="Autoscaling and failure injection"
        className="mt-6 grid gap-4 lg:grid-cols-2"
      >
        <AutoscalingPanel />
        <FailurePanel />
      </section>

      <section aria-label="Latency and per-node metrics" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">
            Latency and per-node metrics
          </h2>
          <div className="mt-3">
            <MetricsDetail extended={extendedMetrics} />
          </div>
        </Card>
      </section>

      <section aria-label="Simulation history" className="mt-6">
        <HistoryPanel />
      </section>

      <section aria-label="Event timeline" className="mt-6">
        <EventTimeline />
      </section>

      <section aria-label="More views of this run" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">
            More views of this run
          </h2>
          <p className="mt-1 text-sm text-muted">
            The same live run, seen two other ways. The run keeps
            going while you look at either view.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/playground/observability"
              className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-2 text-sm font-bold"
            >
              Observability
            </Link>
            <Link
              href="/playground/tracing"
              className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-2 text-sm font-bold"
            >
              Request tracing
              {traces.length > 0 ? ` (${traces.length} sampled)` : ""}
            </Link>
            <Link
              href="/playground/chaos"
              className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-2 text-sm font-bold"
            >
              Chaos Lab
            </Link>
          </div>
        </Card>
      </section>

      <p className="mt-6 text-sm text-muted">
        Scenario: {scenario}. The numbers here come from a small
        teaching model, not a real system. Use them to build
        intuition, not to size anything.
      </p>
    </div>
  );
}

// The deep-link reader uses useSearchParams, which needs a Suspense
// boundary so the route still prerenders statically.
export default function PlaygroundPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
          <p className="text-muted">Loading playground…</p>
        </div>
      }
    >
      <PlaygroundContent />
    </Suspense>
  );
}
