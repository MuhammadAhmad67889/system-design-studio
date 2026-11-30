/*
 * Typed simulation events (the 2.0 brief §6.3 taxonomy).
 *
 * The engine does not change numbers behind the UI's back: every
 * thing that happens inside a tick is an event in this queue, with
 * an id, a simulation time, a type, a source component, and a
 * payload. The event timeline, and later request tracing, are
 * views over these events — never a second source of truth.
 *
 * Events are batched by count, not one per request: at 500 req/s
 * a per-request event per tick would be thousands of objects a
 * simulated second for no extra information. A batch carries the
 * same count the model already computed, so the queue stays small
 * and the numbers stay exact.
 */

export type SimEventType =
  | "RequestCreated"
  | "RequestReceived"
  | "RequestRouted"
  | "CacheHit"
  | "CacheMiss"
  | "CacheEvicted"
  | "CacheInvalidated"
  | "CacheFailed"
  | "DatabaseRead"
  | "DatabaseWrite"
  | "ConnectionQueued"
  | "ConnectionRejected"
  | "MessagePublished"
  | "MessageConsumed"
  | "MessageRetried"
  | "MessageDeadLettered"
  | "MessageDuplicated"
  | "BackpressureApplied"
  | "RequestCompleted"
  | "RequestFailed"
  | "NodeOverloaded"
  | "NodeRecovered"
  | "ServerAdded"
  | "ServerRemoved"
  | "ReplicationStarted"
  | "ReplicationCompleted"
  | "NetworkPartitionStarted"
  | "NetworkPartitionEnded"
  | "FailureInjected"
  | "FailureHealed"
  | "ReplicaPromoted"
  | "ServerPending";

/** Every event type in the taxonomy, for tests and for later steps that need the full list. */
export const SIM_EVENT_TYPES: SimEventType[] = [
  "RequestCreated",
  "RequestReceived",
  "RequestRouted",
  "CacheHit",
  "CacheMiss",
  "CacheEvicted",
  "CacheInvalidated",
  "CacheFailed",
  "DatabaseRead",
  "DatabaseWrite",
  "ConnectionQueued",
  "ConnectionRejected",
  "MessagePublished",
  "MessageConsumed",
  "MessageRetried",
  "MessageDeadLettered",
  "MessageDuplicated",
  "BackpressureApplied",
  "RequestCompleted",
  "RequestFailed",
  "NodeOverloaded",
  "NodeRecovered",
  "ServerAdded",
  "ServerRemoved",
  "ReplicationStarted",
  "ReplicationCompleted",
  "NetworkPartitionStarted",
  "NetworkPartitionEnded",
  "FailureInjected",
  "FailureHealed",
  "ReplicaPromoted",
  "ServerPending",
];

/** Why a request failed, so the timeline can say so plainly. */
export type RequestFailureReason =
  | "queue-full"
  | "database-down"
  | "link-loss"
  | "network-partition"
  | "flaky-node";

export interface SimEvent {
  /** Monotonic per engine run; ties in time break on this. */
  id: number;
  /** Simulation time in seconds when the event happened. */
  timeSec: number;
  type: SimEventType;
  /** Node the event came from. */
  sourceId: string;
  /** Node the event is about, when it is not the source. */
  destinationId?: string;
  /** Request id, when the event is about one request (batched events carry none). */
  requestId?: string;
  payload: Record<string, number | string | boolean>;
}

/** Causal order: earlier simulation time first, then emission order. */
export function compareEvents(a: SimEvent, b: SimEvent): number {
  if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
  return a.id - b.id;
}

/** Sort a batch of events into causal order without mutating it. */
export function sortEvents(events: SimEvent[]): SimEvent[] {
  return [...events].sort(compareEvents);
}

/**
 * One plain sentence for the event timeline. Batch counts are
 * included where they are the point (dropped requests, cache
 * hits); system-level events read the same as the old timeline
 * did, so learners see no change in wording.
 */
export function describeEvent(event: SimEvent): string {
  const count = typeof event.payload.count === "number" ? event.payload.count : 0;
  const rounded = Math.round(count);
  switch (event.type) {
    case "RequestCreated":
      return `${rounded} requests arrived`;
    case "RequestReceived":
      return `${rounded} requests received`;
    case "RequestRouted":
      return `${rounded} requests routed`;
    case "CacheHit":
      return `${rounded} cache hits`;
    case "CacheMiss":
      return `${rounded} cache misses`;
    case "CacheEvicted":
      return `${rounded} cache entries evicted`;
    case "CacheInvalidated":
      return `Cache invalidated (${rounded} entries removed)`;
    case "CacheFailed":
      return "Cache failed — all reads go to the database";
    case "ConnectionQueued":
      return `${rounded} database requests queued for a connection`;
    case "ConnectionRejected":
      return `${rounded} database requests rejected (no connection available)`;
    case "MessageRetried":
      return `${rounded} messages retried`;
    case "MessageDeadLettered":
      return `${rounded} messages moved to the dead-letter queue`;
    case "MessageDuplicated":
      return `${rounded} duplicate deliveries`;
    case "BackpressureApplied":
      return "Backpressure — arrivals slowed while the queue is near full";
    case "DatabaseRead":
      return `${rounded} database reads`;
    case "DatabaseWrite":
      return `${rounded} database writes`;
    case "MessagePublished":
      return `${rounded} messages published`;
    case "MessageConsumed":
      return `${rounded} messages consumed`;
    case "RequestCompleted":
      return `${rounded} requests completed`;
    case "RequestFailed":
      if (event.payload.reason === "queue-full") {
        return "Queue full — requests are being dropped";
      }
      if (event.payload.reason === "database-down") {
        return `${rounded} requests failed (database down)`;
      }
      if (event.payload.reason === "link-loss") {
        return `${rounded} requests lost on the link`;
      }
      if (event.payload.reason === "network-partition") {
        return `${rounded} requests blocked by a network partition`;
      }
      if (event.payload.reason === "flaky-node") {
        return `${rounded} requests failed (flaky node)`;
      }
      return `${rounded} requests failed`;
    case "NodeOverloaded":
      return `${event.sourceId} overloaded`;
    case "NodeRecovered":
      return `${event.sourceId} recovered`;
    case "ServerAdded":
      return `Scaled out to ${event.payload.serverCount} servers (autoscaling)`;
    case "ServerRemoved":
      return `Scaled in to ${event.payload.serverCount} servers (autoscaling)`;
    case "ReplicationStarted":
      return "Replication lag started";
    case "ReplicationCompleted":
      return "Replication caught up";
    case "NetworkPartitionStarted":
      return "Network partition started";
    case "NetworkPartitionEnded":
      return "Network partition ended";
    case "FailureInjected":
      return `Failure injected on ${event.sourceId} (${typeof event.payload.kind === "string" ? event.payload.kind : "failure"})`;
    case "FailureHealed":
      return `${event.sourceId} recovered after failure`;
    case "ReplicaPromoted":
      return `Replica ${typeof event.payload.replicaIndex === "number" ? event.payload.replicaIndex + 1 : 1} promoted to primary`;
    case "ServerPending":
      return `New server starting — ready in ${typeof event.payload.readyInSec === "number" ? event.payload.readyInSec : 0}s (autoscaling)`;
  }
}
