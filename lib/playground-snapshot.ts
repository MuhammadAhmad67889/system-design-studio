/*
 * Playground snapshot serialization (Phase 7).
 *
 * The simulation assistant answers from a real run, not from a
 * description of one. A snapshot is the plain numbers of a run at
 * one moment — scenario, time, load, latency, error rate, queue,
 * cache, and database load — plus the event lines the timeline
 * recorded. It is plain JSON, so the API route can accept it from
 * the client and the assistant can read it without touching the
 * live store.
 */

import type { PlaygroundMetrics } from "@/lib/engine/model";
import type { ScenarioId } from "@/lib/types";

export interface PlaygroundSnapshot {
  version: 1;
  scenario: ScenarioId;
  timeSec: number;
  offeredRps: number;
  servedRps: number;
  throughputRps: number;
  latencyMs: number;
  utilization: number;
  errorRate: number;
  queueDepth: number;
  serverCount: number;
  cacheHitRate: number;
  dbLoadRps: number;
  /** Dropped requests so far, when the run records it. */
  droppedTotal?: number;
  /** Timeline lines the run recorded, newest last. */
  events: string[];
}

/** The live metrics of a run as a serializable snapshot. */
export function serializePlaygroundSnapshot(
  scenario: ScenarioId,
  metrics: PlaygroundMetrics,
  events: string[],
  droppedTotal?: number,
): PlaygroundSnapshot {
  return {
    version: 1,
    scenario,
    timeSec: Math.round(metrics.timeSec * 10) / 10,
    offeredRps: metrics.offeredRps,
    servedRps: metrics.servedRps,
    throughputRps: metrics.throughputRps,
    latencyMs: metrics.latencyMs,
    utilization: metrics.utilization,
    errorRate: metrics.errorRate,
    queueDepth: metrics.queueDepth,
    serverCount: metrics.serverCount,
    cacheHitRate: metrics.cacheHitRate,
    dbLoadRps: metrics.dbLoadRps,
    droppedTotal,
    events: events.slice(-20),
  };
}

function isSnapshot(value: unknown): value is PlaygroundSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const numbers = ["timeSec", "offeredRps", "servedRps", "throughputRps", "latencyMs", "utilization", "errorRate", "queueDepth", "serverCount", "cacheHitRate", "dbLoadRps"];
  return (
    record.version === 1 &&
    typeof record.scenario === "string" &&
    numbers.every((key) => typeof record[key] === "number" && Number.isFinite(record[key])) &&
    Array.isArray(record.events)
  );
}

/** Parse snapshot JSON, returning null with a plain reason when it is not a snapshot. */
export function parsePlaygroundSnapshot(text: string): { snapshot: PlaygroundSnapshot | null; error: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { snapshot: null, error: "That is not valid JSON." };
  }
  if (!isSnapshot(parsed)) {
    return { snapshot: null, error: "That JSON is not a Playground snapshot (version 1 with the run's metrics)." };
  }
  return { snapshot: parsed, error: null };
}

/**
 * Answer a question about a snapshot, using only its numbers.
 * Latency, errors, queue, database, cache, and availability each
 * get a reading grounded in the snapshot's own values; anything
 * else gets the numbers themselves instead of a guess.
 */
export function answerSimulationQuestion(question: string, snapshot: PlaygroundSnapshot): string {
  const lower = question.toLowerCase();
  const pct = (share: number) => `${Math.round(share * 100)}%`;
  if (lower.includes("latency") || lower.includes("slow")) {
    const queueWait = snapshot.queueDepth > 0 ? " The queue is not empty, so queueing wait is part of the latency." : " The queue is empty, so queueing wait is not part of it.";
    return `At t=${snapshot.timeSec}s in the ${snapshot.scenario} run, latency is ${Math.round(snapshot.latencyMs)} ms at ${Math.round(snapshot.offeredRps)} requests per second offered and ${Math.round(snapshot.servedRps)} served.${queueWait} Utilization is ${pct(snapshot.utilization)} across ${snapshot.serverCount} servers.`;
  }
  if (lower.includes("fail") || lower.includes("error")) {
    return `At t=${snapshot.timeSec}s, the error rate is ${pct(snapshot.errorRate)} of offered requests (${Math.round(snapshot.servedRps)} of ${Math.round(snapshot.offeredRps)} requests per second served). ${snapshot.droppedTotal !== undefined ? `${snapshot.droppedTotal} requests have been dropped in total.` : ""} ${snapshot.errorRate > 0.2 ? "That is high: check whether the queue is full or the database is down in the timeline." : "That is within the range the run has shown so far."}`;
  }
  if (lower.includes("queue")) {
    return `At t=${snapshot.timeSec}s, the queue holds ${Math.round(snapshot.queueDepth)} requests. Offered load is ${Math.round(snapshot.offeredRps)} requests per second and the servers are serving ${Math.round(snapshot.servedRps)} per second, so the queue ${snapshot.offeredRps > snapshot.servedRps ? "is growing" : "is holding steady or shrinking"}. Utilization is ${pct(snapshot.utilization)}.`;
  }
  if (lower.includes("database") || lower.includes("db")) {
    return `At t=${snapshot.timeSec}s, database load is ${Math.round(snapshot.dbLoadRps)} requests per second, with a cache hit rate of ${pct(snapshot.cacheHitRate)} — so about ${pct(1 - snapshot.cacheHitRate)} of reads reach the database. ${snapshot.cacheHitRate < 0.5 ? "The cache is missing most reads, which is why the database is carrying more load." : "The cache is absorbing most reads."}`;
  }
  if (lower.includes("availab")) {
    return `Availability in this run is best read from the error rate: ${pct(snapshot.errorRate)} of requests are failing at t=${snapshot.timeSec}s, and ${snapshot.serverCount} servers are up. To improve it, the run's own levers are more servers (or autoscaling), a cache in front of the database, and a replica so a database failure does not stop reads.`;
  }
  return `At t=${snapshot.timeSec}s in the ${snapshot.scenario} run: offered ${Math.round(snapshot.offeredRps)} requests per second, served ${Math.round(snapshot.servedRps)}, latency ${Math.round(snapshot.latencyMs)} ms, error rate ${pct(snapshot.errorRate)}, queue ${Math.round(snapshot.queueDepth)}, utilization ${pct(snapshot.utilization)}, cache hit rate ${pct(snapshot.cacheHitRate)}, database load ${Math.round(snapshot.dbLoadRps)} requests per second. Ask about latency, errors, the queue, the database, or availability for a reading of one of those.`;
}
