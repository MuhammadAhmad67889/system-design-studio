/*
 * MetricsDetail: what the aggregate cards do not show — latency
 * percentiles and a histogram from the recorded latencies, the
 * data volume the requests carry, and the per-node numbers from
 * the runtimes. Every number comes from the collector over real
 * engine state; nothing here is a second source of truth.
 */

import { type ExtendedMetrics } from "@/lib/engine/metrics";

export function MetricsDetail({
  extended,
}: {
  extended: ExtendedMetrics;
}) {
  const histogramMax = Math.max(
    1,
    ...extended.latencyHistogram.map((bucket) => bucket.count),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <h3 className="font-display text-sm font-bold">Latency distribution</h3>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="text-muted">Median (p50)</dt>
            <dd className="font-mono">{Math.round(extended.latencyP50Ms)} ms</dd>
          </div>
          <div>
            <dt className="text-muted">95th percentile (p95)</dt>
            <dd className="font-mono">{Math.round(extended.latencyP95Ms)} ms</dd>
          </div>
          <div>
            <dt className="text-muted">Data carried</dt>
            <dd className="font-mono">
              {(extended.bytesPerSec / 1024).toFixed(1)} KB/s
            </dd>
          </div>
          <div>
            <dt className="text-muted">Error rate (last 10s window)</dt>
            <dd className="font-mono">
              {(extended.errorRate * 100).toFixed(1)}%
            </dd>
          </div>
        </dl>
        <ul className="mt-3 space-y-1 text-sm">
          {extended.latencyHistogram.map((bucket, index) => (
            <li key={index} className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-mono text-xs text-muted">
                {bucket.upToMs === null
                  ? ">1000 ms"
                  : `≤${bucket.upToMs} ms`}
              </span>
              <span
                className="h-3 rounded-sm bg-[var(--accent)]"
                style={{
                  width: `${Math.max(2, (bucket.count / histogramMax) * 100)}%`,
                }}
                aria-hidden
              />
              <span className="shrink-0 font-mono text-xs text-muted">
                {bucket.count}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          Percentiles and histogram are computed from the latencies
          recorded so far in this run.
        </p>
      </div>

      <div>
        <h3 className="font-display text-sm font-bold">Per-node metrics</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {Object.entries(extended.perNode).map(([id, node]) => (
            <li key={id} className="flex flex-wrap gap-2">
              <span className="font-mono text-xs">{id}</span>
              <span className="text-muted">
                {Math.round(node.loadRps)} req/s
                {node.serverCount > 0 ? ` · ${node.serverCount} servers` : ""}
                {node.queueDepth > 0 ? ` · queue ${Math.round(node.queueDepth)}` : ""}
                {node.cacheHitRate !== undefined
                  ? ` · hit rate ${Math.round(node.cacheHitRate * 100)}%`
                  : ""}
                {node.cacheEntries !== undefined ? ` · ${node.cacheEntries} entries` : ""}
                {node.dbPrimaryLoadRps !== undefined
                  ? ` · primary ${Math.round(node.dbPrimaryLoadRps)} req/s`
                  : ""}
                {node.dbReplicaLoadRps !== undefined
                  ? ` · replicas ${node.dbReplicaLoadRps.map((value) => Math.round(value)).join("+")} req/s`
                  : ""}
                {node.queueDlqCount !== undefined && node.queueDlqCount > 0
                  ? ` · DLQ ${node.queueDlqCount}`
                  : ""}
                {" · "}
                {node.status}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
