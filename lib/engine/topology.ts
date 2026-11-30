/*
 * Topology model for the simulation engine.
 *
 * A topology is the graph the engine runs on: nodes (one per
 * component in the system) and edges (the connections requests
 * travel along). Everything the engine does — routing, per-node
 * load, failure — reads this graph, and the Playground diagram
 * renders it, so a topology change shows up in both places at
 * once. There is no second, hard-coded copy of the system shape.
 *
 * Node positions (x, y) live here too: the diagram lays nodes out
 * exactly where the topology says, using the same 150x100 node
 * size as the lesson diagrams.
 */

import type { NodeStatus } from "@/lib/types";
import {
  DEFAULT_CACHE_CONFIG,
  cacheConfigProblems,
} from "@/lib/engine/cache";
import {
  DEFAULT_DATABASE_CONFIG,
  databaseConfigProblems,
} from "@/lib/engine/database";
import {
  DEFAULT_QUEUE_CONFIG,
  queueConfigProblems,
} from "@/lib/engine/queue";

/** The component kinds the engine knows how to run. */
export type SimNodeType =
  | "client"
  | "load-balancer"
  | "queue"
  | "server-pool"
  | "cache"
  | "database";

/** Failure behaviour a node can be given. Only nodes with canFail set take part in failure scenarios. */
export interface NodeFailureConfig {
  canFail: boolean;
}

/**
 * One component in the system. capacityRps is the requests per
 * second the node can handle on its own (for a server pool this is
 * per server, and the pool's server count multiplies it);
 * latencyMs is the fixed delay the node itself adds to a request
 * passing through it.
 */
export interface TopologyNode {
  id: string;
  type: SimNodeType;
  label: string;
  x: number;
  y: number;
  capacityRps: number;
  latencyMs: number;
  failure: NodeFailureConfig;
  /** Free-form extras a later step may use (replicas, region, ...). */
  config: Record<string, unknown>;
}

/** One connection between two nodes. lossRate is the share of requests (0..1) lost on the link. */
export interface TopologyEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  latencyMs: number;
  lossRate: number;
}

export interface Topology {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

/** Plain-language problems with a topology, empty when it is usable. */
export function validateTopology(topology: Topology): string[] {
  const problems: string[] = [];

  if (topology.nodes.length === 0) {
    problems.push("Topology has no nodes.");
    return problems;
  }

  const nodeIds = new Set<string>();
  for (const node of topology.nodes) {
    if (nodeIds.has(node.id)) {
      problems.push(`Duplicate node id: ${node.id}.`);
    }
    nodeIds.add(node.id);
    if (!Number.isFinite(node.capacityRps) || node.capacityRps < 0) {
      problems.push(`Node ${node.id} has an invalid capacity.`);
    }
    if (!Number.isFinite(node.latencyMs) || node.latencyMs < 0) {
      problems.push(`Node ${node.id} has an invalid latency.`);
    }
    // Behaviour config lives on the node that owns it: cache
    // settings on the cache node, database settings on the
    // database node, queue settings on the queue node. A bad
    // value is a topology problem, named plainly.
    if (node.type === "cache") {
      problems.push(...cacheConfigProblems(node.config));
    } else if (node.type === "database") {
      problems.push(...databaseConfigProblems(node.config));
    } else if (node.type === "queue") {
      problems.push(...queueConfigProblems(node.config));
    }
  }

  const edgeIds = new Set<string>();
  for (const edge of topology.edges) {
    if (edgeIds.has(edge.id)) {
      problems.push(`Duplicate edge id: ${edge.id}.`);
    }
    edgeIds.add(edge.id);
    if (edge.from === edge.to) {
      problems.push(`Edge ${edge.id} is a self-loop on node ${edge.from}.`);
    }
    if (!nodeIds.has(edge.from)) {
      problems.push(`Edge ${edge.id} starts at unknown node ${edge.from}.`);
    }
    if (!nodeIds.has(edge.to)) {
      problems.push(`Edge ${edge.id} ends at unknown node ${edge.to}.`);
    }
    if (!Number.isFinite(edge.latencyMs) || edge.latencyMs < 0) {
      problems.push(`Edge ${edge.id} has an invalid latency.`);
    }
    if (!Number.isFinite(edge.lossRate) || edge.lossRate < 0 || edge.lossRate > 1) {
      problems.push(`Edge ${edge.id} has a loss rate outside 0..1.`);
    }
  }

  return problems;
}

/** True when validateTopology finds nothing wrong. */
export function isValidTopology(topology: Topology): boolean {
  return validateTopology(topology).length === 0;
}

/**
 * The system the Playground simulates: users through a load
 * balancer and a queue to a pool of app servers, which read a
 * cache and a database. Positions match the diagram the Playground
 * used before the topology existed, so the picture does not move.
 */
export function defaultPlaygroundTopology(): Topology {
  return {
    nodes: [
      {
        id: "users",
        type: "client",
        label: "Users",
        x: 10,
        y: 30,
        capacityRps: 0,
        latencyMs: 0,
        failure: { canFail: false },
        config: {},
      },
      {
        id: "lb",
        type: "load-balancer",
        label: "Load Balancer",
        x: 190,
        y: 30,
        capacityRps: 0,
        latencyMs: 0,
        failure: { canFail: false },
        config: {},
      },
      {
        id: "queue",
        type: "queue",
        label: "Queue",
        x: 370,
        y: 30,
        capacityRps: 0,
        latencyMs: 0,
        failure: { canFail: false },
        config: {
          maxDepth: 500,
          consumerCount: DEFAULT_QUEUE_CONFIG.consumerCount,
          processingDelayMs: DEFAULT_QUEUE_CONFIG.processingDelayMs,
          retryLimit: DEFAULT_QUEUE_CONFIG.retryLimit,
          backpressureEnabled: DEFAULT_QUEUE_CONFIG.backpressureEnabled,
          backpressureThreshold: DEFAULT_QUEUE_CONFIG.backpressureThreshold,
          itemTimeoutSec: DEFAULT_QUEUE_CONFIG.itemTimeoutSec,
        },
      },
      {
        id: "servers",
        type: "server-pool",
        label: "App Servers",
        x: 550,
        y: 30,
        capacityRps: 100,
        latencyMs: 10,
        failure: { canFail: false },
        config: {},
      },
      {
        id: "db",
        type: "database",
        label: "Database",
        x: 370,
        y: 220,
        capacityRps: 0,
        latencyMs: 20,
        failure: { canFail: true },
        config: {
          replicaCount: DEFAULT_DATABASE_CONFIG.replicaCount,
          replicationLagMs: DEFAULT_DATABASE_CONFIG.replicationLagMs,
          maxConnections: DEFAULT_DATABASE_CONFIG.maxConnections,
          shardCount: DEFAULT_DATABASE_CONFIG.shardCount,
        },
      },
      {
        id: "cache",
        type: "cache",
        label: "Cache",
        x: 550,
        y: 220,
        capacityRps: 0,
        latencyMs: 0,
        failure: { canFail: false },
        config: {
          capacity: DEFAULT_CACHE_CONFIG.capacity,
          ttlSec: DEFAULT_CACHE_CONFIG.ttlSec,
          evictionPolicy: DEFAULT_CACHE_CONFIG.evictionPolicy,
          warmKeys: [...DEFAULT_CACHE_CONFIG.warmKeys],
          failed: DEFAULT_CACHE_CONFIG.failed,
        },
      },
    ],
    edges: [
      { id: "e-users-lb", from: "users", to: "lb", label: "requests", latencyMs: 0, lossRate: 0 },
      { id: "e-lb-queue", from: "lb", to: "queue", label: "queued", latencyMs: 0, lossRate: 0 },
      { id: "e-queue-servers", from: "queue", to: "servers", label: "served", latencyMs: 0, lossRate: 0 },
      { id: "e-servers-db", from: "servers", to: "db", label: "reads / writes", latencyMs: 0, lossRate: 0 },
      { id: "e-servers-cache", from: "servers", to: "cache", label: "cache reads", latencyMs: 0, lossRate: 0 },
    ],
  };
}

/** Node ids that come out of a topology node, in definition order. */
export function outgoingEdges(topology: Topology, nodeId: string): TopologyEdge[] {
  return topology.edges.filter((edge) => edge.from === nodeId);
}

/** Node ids that feed into a topology node, in definition order. */
export function incomingEdges(topology: Topology, nodeId: string): TopologyEdge[] {
  return topology.edges.filter((edge) => edge.to === nodeId);
}

/**
 * The diagram kind a topology node draws as. The engine's
 * server-pool is one pool node drawn as a server, and the client
 * node draws as the users node; the rest map one to one.
 */
export function diagramKindFor(type: SimNodeType): "client" | "lb" | "queue" | "server" | "db" | "cache" {
  switch (type) {
    case "client":
      return "client";
    case "load-balancer":
      return "lb";
    case "queue":
      return "queue";
    case "server-pool":
      return "server";
    case "cache":
      return "cache";
    case "database":
      return "db";
  }
}

/** Status text the diagram shows for a runtime node state. */
export type NodeRuntimeStatus = NodeStatus;
