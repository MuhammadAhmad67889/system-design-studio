"use client";

/*
 * Observability view: the live run seen as an operator would see
 * it — topology and health, the latency distribution (p50/p95,
 * not a single mean), throughput and error-rate series over the
 * whole recorded run, per-component metrics, cache hit rate, and
 * database operations. Every number comes from the engine: the
 * series read the history snapshots (one per simulated second,
 * up to 300), so they extend far past the 30-second sparkline
 * window on the Playground cards.
 */

import Link from "next/link";
import { useMemo } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { usePlaygroundViewModel } from "@/components/playground/usePlaygroundViewModel";
import {
  seriesFromSnapshots,
  seriesRange,
} from "@/lib/engine/observability";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { PlaygroundDiagram } from "@/components/playground/PlaygroundDiagram";
import { MetricsDetail } from "@/components/playground/MetricsDetail";
import { RunSeriesChart } from "@/components/playground/RunSeriesChart";

export default function ObservabilityPage() {
  const playing = usePlaygroundStore((state) => state.playing);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const speed = usePlaygroundStore((state) => state.speed);
  const scenario = usePlaygroundStore((state) => state.scenario);
  const play = usePlaygroundStore((state) => state.play);
  const pause = usePlaygroundStore((state) => state.pause);
  const {
    displayState,
    displayNodes,
    viewModel,
    extendedMetrics,
    simHistory,
  } = usePlaygroundViewModel();

  const snapshots = simHistory.snapshots;
  const throughputSeries = useMemo(
    () => seriesFromSnapshots(snapshots, (m) => m.throughputRps),
    [snapshots],
  );
  const errorSeries = useMemo(
    () => seriesFromSnapshots(snapshots, (m) => m.errorRate),
    [snapshots],
  );
  const latencySeries = useMemo(
    () => seriesFromSnapshots(snapshots, (m) => m.latencyMs),
    [snapshots],
  );
  const throughputRange = seriesRange(throughputSeries);
  const errorRange = seriesRange(errorSeries);
  const latencyRange = seriesRange(latencySeries);

  const cacheNode = displayNodes.find((node) => node.type === "cache");
  const dbNode = displayNodes.find((node) => node.type === "database");
  const queueNode = displayNodes.find((node) => node.type === "queue");
  const maxTimeSec = Math.max(
    0,
    ...snapshots.map((snapshot) => snapshot.timeSec),
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold">Observability</h1>
        <p className="mt-3 leading-relaxed text-muted">
          The same live run as the Playground, seen as an operator
          would see it: health, latency distribution, and series
          over the whole recorded run.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={playing ? "leaf" : "muted"}>
            {stopped ? "Stopped" : playing ? "Running" : "Paused"}
          </Badge>
          <Badge tone="sky">
            {`t=${displayState.timeSec.toFixed(1)}s · ${displayState.serverCount} server${displayState.serverCount === 1 ? "" : "s"}`}
          </Badge>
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
            href="/playground/tracing"
            className="rounded-lg border-[1.5px] border-line bg-raised px-3 py-1.5 text-sm font-bold"
          >
            Request tracing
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

      <section aria-label="Live system diagram" className="mt-6">
        <PlaygroundDiagram
          viewModel={viewModel}
          playing={playing}
          speed={speed}
        />
      </section>

      <section aria-label="Latency and per-node metrics" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">
            Latency distribution and per-component metrics
          </h2>
          <p className="mt-1 text-sm text-muted">
            Percentiles and histogram are computed from the
            latencies recorded so far in this run.
          </p>
          <div className="mt-3">
            <MetricsDetail extended={extendedMetrics} />
          </div>
        </Card>
      </section>

      <section aria-label="Full-run series" className="mt-6">
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">
            Throughput and error rate over the whole run
          </h2>
          <p className="mt-1 text-sm text-muted">
            {snapshots.length} snapshots recorded, one per simulated
            second, from t=0s to t={maxTimeSec.toFixed(0)}s (up to 300
            snapshots). The metric cards on the Playground show only
            the last 30 seconds; these series show everything the
            run recorded.
          </p>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="font-display text-sm font-bold">
                Served throughput (req/s)
              </h3>
              <div className="mt-2" data-testid="throughput-series">
                <RunSeriesChart
                  series={throughputSeries}
                  range={throughputRange}
                  label="Served throughput"
                  unit="req/s"
                />
              </div>
            </div>
            <div>
              <h3 className="font-display text-sm font-bold">
                Error rate (%)
              </h3>
              <div className="mt-2" data-testid="error-series">
                <RunSeriesChart
                  series={errorSeries}
                  range={errorRange}
                  label="Error rate"
                  unit="%"
                  scale={100}
                />
              </div>
            </div>
          </div>
          <div className="mt-6">
            <h3 className="font-display text-sm font-bold">
              Latency (ms)
            </h3>
            <div className="mt-2" data-testid="latency-series">
              <RunSeriesChart
                series={latencySeries}
                range={latencyRange}
                label="Latency"
                unit="ms"
              />
            </div>
          </div>
        </Card>
      </section>

      <section
        aria-label="Cache and database operations"
        className="mt-6 grid gap-4 lg:grid-cols-3"
      >
        <Card className="p-4">
          <h2 className="font-display text-base font-bold">Cache</h2>
          {cacheNode?.cacheDetail ? (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Hit rate (measured)</dt>
                <dd className="font-mono">
                  {Math.round(cacheNode.cacheDetail.hitRate * 100)}%
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Hits</dt>
                <dd className="font-mono">{cacheNode.cacheDetail.hits}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Misses</dt>
                <dd className="font-mono">{cacheNode.cacheDetail.misses}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Entries held</dt>
                <dd className="font-mono">
                  {cacheNode.cacheDetail.entries}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Evictions</dt>
                <dd className="font-mono">
                  {cacheNode.cacheDetail.evictions}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Invalidations</dt>
                <dd className="font-mono">
                  {cacheNode.cacheDetail.invalidations}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Status</dt>
                <dd className="font-mono">
                  {cacheNode.cacheDetail.failed ? "failed" : "healthy"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No cache node in this topology.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-display text-base font-bold">Database</h2>
          {dbNode?.dbDetail ? (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Primary load</dt>
                <dd className="font-mono">
                  {Math.round(dbNode.dbDetail.primaryLoadRps)} req/s
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Replica loads</dt>
                <dd className="font-mono">
                  {dbNode.dbDetail.replicaLoadRps
                    .map((value) => Math.round(value))
                    .join(" + ")}{" "}
                  req/s
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Reads / writes</dt>
                <dd className="font-mono">
                  {dbNode.dbDetail.readsTotal} /{" "}
                  {dbNode.dbDetail.writesTotal}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Connections in use</dt>
                <dd className="font-mono">
                  {dbNode.dbDetail.connectionsInUse}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Queued / rejected</dt>
                <dd className="font-mono">
                  {dbNode.dbDetail.connectionQueueDepth} /{" "}
                  {dbNode.dbDetail.rejectedTotal}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Stale reads</dt>
                <dd className="font-mono">{dbNode.dbDetail.staleReads}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Status</dt>
                <dd className="font-mono">
                  {dbNode.dbFailed ? "down" : "healthy"}
                  {dbNode.dbDetail.primaryReplica !== null
                    ? ` · writes on replica ${dbNode.dbDetail.primaryReplica + 1}`
                    : ""}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No database node in this topology.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-display text-base font-bold">Queue</h2>
          {queueNode?.queueDetail ? (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Depth</dt>
                <dd className="font-mono">
                  {Math.round(queueNode.queueDepth)} waiting
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Consumers</dt>
                <dd className="font-mono">
                  {queueNode.queueDetail.consumerCount}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Processing delay</dt>
                <dd className="font-mono">
                  {queueNode.queueDetail.processingDelayMs} ms
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Retries</dt>
                <dd className="font-mono">
                  {queueNode.queueDetail.retriesTotal}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Dead-letter queue</dt>
                <dd className="font-mono">
                  {queueNode.queueDetail.dlqCount}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Shed by backpressure</dt>
                <dd className="font-mono">
                  {Math.round(queueNode.queueDetail.shedTotal)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Status</dt>
                <dd className="font-mono">{queueNode.status}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No queue node in this topology.
            </p>
          )}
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
