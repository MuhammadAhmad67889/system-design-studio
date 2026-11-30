/*
 * Network Layer: what happens to requests on the links between
 * components.
 *
 * Every topology edge already carries its own latency and loss
 * rate; this module reads them. Link latency adds to the
 * end-to-end latency of requests that cross the link, and link
 * loss drops the matching share of requests crossing it. A
 * partition is stronger than loss: while a link is partitioned no
 * traffic crosses it at all, and the engine emits the
 * NetworkPartitionStarted / NetworkPartitionEnded events from the
 * taxonomy when the partition starts and ends, so the timeline
 * says what happened.
 *
 * Partitions are plain data on the engine — an edge id, a start
 * time, and an optional heal time — so a run replays exactly:
 * the same partition at the same simulation time blocks the same
 * traffic. The failure injector in a later step can create these
 * records; this module only models what they do to traffic.
 */

import type { Topology, TopologyEdge } from "@/lib/engine/topology";

/**
 * One partitioned link. `healedAtSec` is null while the partition
 * is still open. The `*Emitted` flags are the engine's memory of
 * which transition events it has already sent, so each partition
 * produces exactly one Started and one Ended event.
 */
export interface LinkPartition {
  edgeId: string;
  startedAtSec: number;
  healedAtSec: number | null;
  startedEmitted: boolean;
  endedEmitted: boolean;
}

/** Open a partition on an edge at a simulation time. */
export function createPartition(edgeId: string, timeSec: number): LinkPartition {
  return {
    edgeId,
    startedAtSec: timeSec,
    healedAtSec: null,
    startedEmitted: false,
    endedEmitted: false,
  };
}

/** Close a partition at a simulation time; the Ended event follows on the next tick. */
export function healPartition(partition: LinkPartition, timeSec: number): LinkPartition {
  return { ...partition, healedAtSec: timeSec };
}

/** True while the partition is open at this simulation time. */
export function isPartitionActive(partition: LinkPartition, timeSec: number): boolean {
  if (timeSec < partition.startedAtSec) return false;
  return partition.healedAtSec === null || timeSec < partition.healedAtSec;
}

/** The partitions open at this simulation time. */
export function activePartitions(
  partitions: LinkPartition[],
  timeSec: number,
): LinkPartition[] {
  return partitions.filter((partition) => isPartitionActive(partition, timeSec));
}

/** True when this edge is partitioned at this simulation time. */
export function isEdgePartitioned(
  partitions: LinkPartition[],
  edgeId: string,
  timeSec: number,
): boolean {
  return partitions.some(
    (partition) =>
      partition.edgeId === edgeId && isPartitionActive(partition, timeSec),
  );
}

/**
 * The edges on the shortest path (fewest hops) from one node to
 * another, in travel order. Empty when there is no path — the
 * caller treats that as no traffic, not as an error.
 */
export function pathEdges(
  topology: Topology,
  fromId: string,
  toId: string,
): TopologyEdge[] {
  if (fromId === toId) return [];
  const previous = new Map<string, TopologyEdge>();
  const visited = new Set<string>([fromId]);
  const queue: string[] = [fromId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of topology.edges) {
      if (edge.from !== current || visited.has(edge.to)) continue;
      visited.add(edge.to);
      previous.set(edge.to, edge);
      if (edge.to === toId) {
        const path: TopologyEdge[] = [];
        let nodeId = toId;
        while (nodeId !== fromId) {
          const step = previous.get(nodeId);
          if (!step) return [];
          path.unshift(step);
          nodeId = step.from;
        }
        return path;
      }
      queue.push(edge.to);
    }
  }
  return [];
}

/** Total latency of the links on a path, in milliseconds. */
export function pathLatencyMs(
  topology: Topology,
  fromId: string,
  toId: string,
): number {
  return pathEdges(topology, fromId, toId).reduce(
    (sum, edge) => sum + edge.latencyMs,
    0,
  );
}

/**
 * Combined loss of the links on a path: each link keeps
 * (1 - loss) of what reaches it, so the path keeps the product
 * and loses the rest. With no loss on any link the path loses
 * nothing.
 */
export function pathLossRate(
  topology: Topology,
  fromId: string,
  toId: string,
): number {
  const kept = pathEdges(topology, fromId, toId).reduce(
    (product, edge) => product * (1 - edge.lossRate),
    1,
  );
  return 1 - kept;
}

/**
 * The same combined loss, with extra per-edge loss on top — the
 * share a packet-loss failure adds to each edge it touches.
 * Extra loss multiplies with the link's own loss the same way
 * two lossy links do, so the path keeps the product of what
 * every edge keeps.
 */
export function pathLossRateWithExtra(
  topology: Topology,
  extraLoss: Record<string, number>,
  fromId: string,
  toId: string,
): number {
  const kept = pathEdges(topology, fromId, toId).reduce(
    (product, edge) =>
      product *
      (1 - edge.lossRate) *
      (1 - Math.min(1, Math.max(0, extraLoss[edge.id] ?? 0))),
    1,
  );
  return 1 - kept;
}

/** True when any edge on a path is partitioned at this time. */
export function isPathPartitioned(
  topology: Topology,
  partitions: LinkPartition[],
  fromId: string,
  toId: string,
  timeSec: number,
): boolean {
  return pathEdges(topology, fromId, toId).some((edge) =>
    isEdgePartitioned(partitions, edge.id, timeSec),
  );
}
