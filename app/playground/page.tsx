"use client";

/*
 * Simulation Playground: a live, hands-on model of a small system
 * under load. The diagram, the metric cards and the event timeline
 * all read the same model state from the playground store, and every
 * number on the page comes from `deriveMetrics` — nothing is
 * hardcoded or decorative.
 *
 * The tick loop runs here with requestAnimationFrame. Each frame
 * advances the model by the real elapsed time (capped at 0.25s so a
 * backgrounded tab cannot jump the simulation forward), multiplied
 * by the playback speed. When the user prefers reduced motion the
 * page starts paused and only the Step button moves it forward.
 */

import { useEffect, useMemo } from "react";
import { deriveMetrics } from "@/lib/playground";
import { usePlaygroundStore } from "@/store/playground-store";
import { Badge } from "@/components/ui/Badge";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { PlaygroundControls } from "@/components/playground/PlaygroundControls";
import { PlaygroundDiagram } from "@/components/playground/PlaygroundDiagram";
import { PlaygroundMetricCard } from "@/components/playground/PlaygroundMetricCard";
import { EventTimeline } from "@/components/playground/EventTimeline";
import type { SimMetric } from "@/lib/types";

type MetricTone = NonNullable<SimMetric["tone"]>;

/** Longest real time one animation frame may advance the model. */
const MAX_FRAME_DT_SEC = 0.25;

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

export default function PlaygroundPage() {
  const playing = usePlaygroundStore((state) => state.playing);
  const modelState = usePlaygroundStore((state) => state.modelState);
  const params = usePlaygroundStore((state) => state.params);
  const speed = usePlaygroundStore((state) => state.speed);
  const history = usePlaygroundStore((state) => state.history);
  const scenario = usePlaygroundStore((state) => state.scenario);

  const metrics = useMemo(
    () => deriveMetrics(modelState, params),
    [modelState, params],
  );

  // Autoplay on load, unless the user prefers reduced motion — then
  // the page starts paused and Step is the way forward.
  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!prefersReducedMotion) {
      usePlaygroundStore.getState().play();
    }
  }, []);

  // Tick loop: real elapsed time per frame, capped, times speed.
  // The store is read fresh each frame so the loop never goes stale.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const store = usePlaygroundStore.getState();
      const dt =
        Math.min((now - last) / 1000, MAX_FRAME_DT_SEC) * store.speed;
      last = now;
      store.advance(dt);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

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
            {playing ? "Running" : "Paused"}
          </Badge>
          <Badge tone="sky">
            {`t=${modelState.timeSec.toFixed(1)}s · ${modelState.serverCount} server${modelState.serverCount === 1 ? "" : "s"}`}
          </Badge>
          {modelState.dbFailed ? (
            <Badge tone="amber">Database down</Badge>
          ) : null}
        </div>
        <EstimateLabel className="mt-3" />
      </header>

      <section aria-label="Live system diagram" className="mt-6">
        <PlaygroundDiagram
          modelState={modelState}
          metrics={metrics}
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

      <section aria-label="Event timeline" className="mt-6">
        <EventTimeline />
      </section>

      <p className="mt-6 text-sm text-muted">
        Scenario: {scenario}. The numbers here come from a small
        teaching model, not a real system. Use them to build
        intuition, not to size anything.
      </p>
    </div>
  );
}
