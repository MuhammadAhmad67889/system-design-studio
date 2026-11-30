/*
 * Metrics Collector: per-node and per-request aggregation over the
 * engine's numbers.
 *
 * `deriveMetrics` in `model.ts` still owns the aggregate snapshot
 * (offered load, throughput, latency, utilization, the windowed
 * error rate). This module aggregates further: per-node numbers
 * from the runtimes, latency percentiles and a histogram from a
 * list of measured latencies, and the data volume the requests
 * carry. Every function here is pure — pass it numbers, get
 * numbers back — so the same samples always give the same
 * percentiles, and the Playground can re-derive them from a
 * recorded history when the learner scrubs back in time.
 */

import type { PlaygroundMetrics, PlaygroundState } from "@/lib/engine/model";
import type { NodeRuntime } from "@/lib/engine/runtime";

/** Latency bucket edges, in milliseconds; the last bucket is everything above 1000 ms. */
export const LATENCY_BUCKETS_MS = [50, 100, 200, 500, 1000];

/** One bucket of the latency histogram: an upper edge and how many samples landed in it. */
export interface LatencyBucket {
  /** Upper edge in ms, or null for the open-ended last bucket. */
  upToMs: number | null;
  count: number;
}

/** Per-node numbers, taken straight from that node's runtime. */
export interface PerNodeMetrics {
  loadRps: number;
  utilization: number;
  queueDepth: number;
  serverCount: number;
  status: NodeRuntime["status"];
  servedTotal: number;
  droppedTotal: number;
  /** Measured cache hit rate; only the cache node carries it. */
  cacheHitRate?: number;
  /** Cache entries held; only the cache node carries it. */
  cacheEntries?: number;
  /** Primary load; only the database node carries it. */
  dbPrimaryLoadRps?: number;
  /** Replica loads; only the database node carries them. */
  dbReplicaLoadRps?: number[];
  /** Dead-letter queue count; only the queue node carries it. */
  queueDlqCount?: number;
}

/** The aggregate metrics plus the collector's aggregations. */
export interface ExtendedMetrics extends PlaygroundMetrics {
  perNode: Record<string, PerNodeMetrics>;
  /** Median measured latency, in milliseconds. */
  latencyP50Ms: number;
  /** 95th-percentile measured latency, in milliseconds. */
  latencyP95Ms: number;
  latencyHistogram: LatencyBucket[];
  /** Bytes per second the served requests carry. */
  bytesPerSec: number;
}

/**
 * A percentile by nearest rank: sort the samples, take the value
 * at ceil(p/100 * n). Empty input is 0, not NaN, and the method is
 * fixed so a known distribution has one right answer.
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const clamped = Math.min(100, Math.max(0, p));
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((clamped / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index] ?? 0;
}

/**
 * Count samples into the latency buckets. A sample lands in the
 * first bucket whose edge it does not exceed; anything above the
 * last edge lands in the open-ended bucket.
 */
export function latencyHistogram(values: number[]): LatencyBucket[] {
  const buckets: LatencyBucket[] = LATENCY_BUCKETS_MS.map((upToMs) => ({
    upToMs,
    count: 0,
  }));
  buckets.push({ upToMs: null, count: 0 });
  for (const value of values) {
    let placed = false;
    for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
      if (value <= (LATENCY_BUCKETS_MS[i] ?? 0)) {
        const bucket = buckets[i];
        if (bucket) bucket.count += 1;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const last = buckets[buckets.length - 1];
      if (last) last.count += 1;
    }
  }
  return buckets;
}

/**
 * The windowed error rate from raw outcome counts: failed
 * requests over all resolved requests in the window. No outcomes
 * in the window means no errors to report, so the rate is 0.
 * This is the same rate `deriveMetrics` reports — it is kept as
 * a function so the window math is testable on its own.
 */
export function windowedErrorRate(okCount: number, failedCount: number): number {
  const ok = Math.max(0, okCount);
  const failed = Math.max(0, failedCount);
  const total = ok + failed;
  if (total <= 0) return 0;
  return Math.min(1, failed / total);
}

/**
 * Aggregate one moment's numbers: the aggregate metrics as they
 * are, per-node numbers from the runtimes, latency percentiles
 * and histogram from the measured latencies, and the data volume
 * from the served rate and the request size the run uses.
 */
export function collectMetrics(
  metrics: PlaygroundMetrics,
  nodes: NodeRuntime[],
  latencySamples: number[],
  state: PlaygroundState,
): ExtendedMetrics {
  const perNode: Record<string, PerNodeMetrics> = {};
  for (const node of nodes) {
    perNode[node.id] = {
      loadRps: node.loadRps,
      utilization: node.utilization,
      queueDepth: node.queueDepth,
      serverCount: node.serverCount,
      status: node.status,
      servedTotal: node.servedTotal,
      droppedTotal: node.droppedTotal,
      cacheHitRate: node.cacheDetail?.hitRate,
      cacheEntries: node.cacheDetail?.entries,
      dbPrimaryLoadRps: node.dbDetail?.primaryLoadRps,
      dbReplicaLoadRps: node.dbDetail?.replicaLoadRps,
      queueDlqCount: node.queueDetail?.dlqCount,
    };
  }
  return {
    ...metrics,
    perNode,
    latencyP50Ms: percentile(latencySamples, 50),
    latencyP95Ms: percentile(latencySamples, 95),
    latencyHistogram: latencyHistogram(latencySamples),
    bytesPerSec: metrics.servedRps * state.requestSizeKb * 1024,
  };
}
