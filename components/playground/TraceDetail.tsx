/*
 * TraceDetail: one sampled request, hop by hop.
 *
 * The spans are the hops the request actually crossed, with the
 * per-hop latency from the engine's own latency terms for that
 * tick. The latencies add up to the trace duration — a failed
 * trace only shows the hops up to the one that failed it. The
 * cache line says plainly that the hit or miss is drawn from
 * the measured hit rate, because the engine records hits in
 * aggregate, not per request.
 */

import type { SampledTrace, TraceOutcome } from "@/lib/engine/tracing";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

const OUTCOME_TONE: Record<TraceOutcome, BadgeTone> = {
  success: "leaf",
  failed: "amber",
  "timed-out": "amber",
  slow: "sky",
};

const OUTCOME_LABEL: Record<TraceOutcome, string> = {
  success: "Success",
  failed: "Failed",
  "timed-out": "Timed out",
  slow: "Slow",
};

const FAILURE_LABEL: Record<string, string> = {
  "queue-full": "Queue full",
  "database-down": "Database down",
  "connection-rejected": "Connection rejected",
  "dead-letter": "Dead-letter queue",
  "link-loss": "Link loss",
  "flaky-node": "Flaky node",
};

export function TraceDetail({ trace }: { trace: SampledTrace }) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-base font-bold">
          Trace {trace.traceId}
        </h2>
        <Badge tone={OUTCOME_TONE[trace.outcome]}>
          {OUTCOME_LABEL[trace.outcome]}
        </Badge>
        {trace.failureReason ? (
          <Badge tone="amber">{FAILURE_LABEL[trace.failureReason]}</Badge>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted">Started</dt>
          <dd className="font-mono">t={trace.startTimeSec.toFixed(2)}s</dd>
        </div>
        <div>
          <dt className="text-muted">Ended</dt>
          <dd className="font-mono">t={trace.endTimeSec.toFixed(2)}s</dd>
        </div>
        <div>
          <dt className="text-muted">Duration</dt>
          <dd className="font-mono">{trace.durationMs.toFixed(1)} ms</dd>
        </div>
        <div>
          <dt className="text-muted">Request</dt>
          <dd className="font-mono">
            {trace.kind} · {trace.key}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-muted">
        {trace.kind === "read"
          ? trace.cacheHit
            ? "Cache hit (drawn from the measured hit rate)."
            : "Cache miss — the request reached the database."
          : "Write — writes always reach the database."}{" "}
        Per-hop latencies below add up to the duration.
      </p>
      <table className="mt-3 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-muted">
            <th className="py-1 pr-2 font-bold">Span</th>
            <th className="py-1 pr-2 font-bold">Hop</th>
            <th className="py-1 pr-2 font-bold">Component</th>
            <th className="py-1 pr-2 font-bold">Latency</th>
            <th className="py-1 font-bold">Status</th>
          </tr>
        </thead>
        <tbody>
          {trace.spans.map((span) => (
            <tr
              key={span.id}
              className="border-b border-line last:border-0"
              data-testid="trace-span"
            >
              <td className="py-1 pr-2 font-mono text-xs">{span.id}</td>
              <td className="py-1 pr-2">{span.name}</td>
              <td className="py-1 pr-2">{span.componentLabel}</td>
              <td className="py-1 pr-2 font-mono">
                {span.latencyMs.toFixed(1)} ms
              </td>
              <td className="py-1">
                {span.status === "failed" ? "failed" : "ok"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
