/*
 * Shared Design Lab flow logic.
 *
 * The pure half of the `useLabFlow` hook lives here so it can be
 * unit-tested without rendering: id seeding, connect validation,
 * reroute search, history pushes, and saved-project validation.
 * The hook in `components/lab/useLabFlow.ts` owns the React state
 * and calls these helpers; the Design Lab page and the lab runner
 * both render through that hook.
 */

import { MarkerType, type Edge, type Node } from "@xyflow/react";
import type { DesignProject, EdgeKind, LabNodeData, NodeKind } from "@/lib/types";

/** Flow node/edge shapes shared by the hook, canvas and consumers. */
export type LabFlowNodeData = LabNodeData & { [key: string]: unknown };
export type LabFlowNode = Node<LabFlowNodeData, "lab">;
export type LabFlowEdge = Edge<{ kind?: EdgeKind }>;

export const DEFAULT_EDGE_OPTIONS: Partial<LabFlowEdge> = {
  markerEnd: { type: MarkerType.ArrowClosed },
  className: "sim-flow-line",
  // Endpoints stay draggable: reconnecting an edge is how a learner
  // re-points a connection without deleting and re-drawing it.
  reconnectable: true,
};

/** How many undo steps the lab keeps. */
export const HISTORY_LIMIT = 50;

export type LabTrafficRate = "Low" | "Normal" | "High";
export type LabScenario = "normal" | "spike" | "failure";

export const RATE_DURATIONS: Record<LabTrafficRate, number> = {
  Low: 2.4,
  Normal: 1.2,
  High: 0.6,
};

/** One undoable snapshot of the canvas. */
export interface FlowSnapshot {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
}

export interface LabLogEntry {
  id: number;
  time: string;
  message: string;
}

/** Every node kind the app knows, in one place for validation. */
export const NODE_KINDS: readonly NodeKind[] = [
  "user",
  "client",
  "dns",
  "lb",
  "gateway",
  "server",
  "db",
  "cache",
  "queue",
  "cdn",
  "service",
  "redis",
  "kafka",
  "k8s",
  "docker",
  "monitoring",
  "security",
];

const EDGE_KINDS: readonly EdgeKind[] = [
  "request",
  "response",
  "replication",
  "async",
];

export function isValidNodeKind(value: unknown): value is NodeKind {
  return (
    typeof value === "string" &&
    (NODE_KINDS as readonly string[]).includes(value)
  );
}

function isValidEdgeKind(value: unknown): value is EdgeKind {
  return (
    typeof value === "string" &&
    (EDGE_KINDS as readonly string[]).includes(value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/*
 * Id seeding.
 *
 * New nodes get ids like `node-101`, `node-102`. The counter used to
 * restart at 100 on every mount, so loading a saved project that
 * already held a `node-101` and then adding a node produced a
 * duplicate id. Seed the counter from the highest numeric suffix
 * already on the canvas instead; ids that are not `node-<number>`
 * (like `node-users`) carry no number and are ignored.
 */
export function seedIdCounter(nodes: { id: string }[]): number {
  let highest = 100;
  for (const node of nodes) {
    const match = /^node-(\d+)$/.exec(node.id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}

/** Next fresh id after `counter`, skipping any id already in use. */
export function nextNodeId(
  counter: number,
  existingIds: readonly string[],
): { id: string; counter: number } {
  const taken = new Set(existingIds);
  let next = counter;
  let id = `node-${++next}`;
  while (taken.has(id)) {
    id = `node-${++next}`;
  }
  return { id, counter: next };
}

/** Push a snapshot onto the undo stack, capped at the history limit. */
export function pushHistorySnapshot(
  past: FlowSnapshot[],
  snapshot: FlowSnapshot,
  limit: number = HISTORY_LIMIT,
): FlowSnapshot[] {
  return [...past.slice(-(limit - 1)), snapshot];
}

/*
 * Connect validation.
 *
 * A connection is rejected when it loops back onto its own node, or
 * when the same source already connects to the same target — a
 * second parallel edge adds nothing the first does not already say.
 * A connection in the opposite direction is a different edge and
 * is allowed. Rejected connections are ignored silently: the canvas
 * simply does not add them.
 */
export function isValidConnection(
  source: string | null | undefined,
  target: string | null | undefined,
  edges: { source: string; target: string }[],
): boolean {
  if (!source || !target) return false;
  if (source === target) return false;
  return !edges.some(
    (edge) => edge.source === source && edge.target === target,
  );
}

/** Minimal graph shape the reroute search reads. */
export interface RerouteNode {
  id: string;
}

export interface RerouteEdge {
  source: string;
  target: string;
}

export interface RerouteResult {
  /** Node ids from an upstream neighbour to a downstream neighbour, or null. */
  path: string[] | null;
  /** Nodes that send traffic into the failed node. */
  upstreamIds: string[];
  /** Nodes the failed node sends traffic to. */
  downstreamIds: string[];
}

/*
 * Reroute search.
 *
 * When a node fails, traffic can only reroute if some other route
 * still joins its upstream neighbours to its downstream neighbours.
 * Breadth-first search over the directed canvas graph, skipping the
 * failed node: requests flow forward along edges, so only outgoing
 * edges are followed. Returns the first alternate path found, plus
 * the upstream/downstream sets so the caller can describe the
 * failure honestly when no path exists.
 */
export function findReroutePath(
  nodes: RerouteNode[],
  edges: RerouteEdge[],
  failedId: string,
): RerouteResult {
  const known = new Set(nodes.map((node) => node.id));
  const upstreamIds = edges
    .filter((edge) => edge.target === failedId && known.has(edge.source))
    .map((edge) => edge.source);
  const downstreamIds = edges
    .filter((edge) => edge.source === failedId && known.has(edge.target))
    .map((edge) => edge.target);
  const downstream = new Set(downstreamIds);

  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.source === failedId || edge.target === failedId) continue;
    if (!known.has(edge.source) || !known.has(edge.target)) continue;
    outgoing.set(edge.source, [
      ...(outgoing.get(edge.source) ?? []),
      edge.target,
    ]);
  }

  // A path of one node: an upstream neighbour that is also downstream.
  for (const start of upstreamIds) {
    if (downstream.has(start)) {
      return { path: [start], upstreamIds, downstreamIds };
    }
  }

  const seen = new Set<string>(upstreamIds);
  const queue: string[][] = upstreamIds.map((id) => [id]);
  while (queue.length > 0) {
    const path = queue.shift() as string[];
    const current = path[path.length - 1];
    for (const next of outgoing.get(current) ?? []) {
      if (seen.has(next)) continue;
      const nextPath = [...path, next];
      if (downstream.has(next)) {
        return { path: nextPath, upstreamIds, downstreamIds };
      }
      seen.add(next);
      queue.push(nextPath);
    }
  }
  return { path: null, upstreamIds, downstreamIds };
}

/** Edges that touch a failed node: the canvas stops animating these. */
export function blockedEdgeIdsForFailure(
  edges: { id: string; source: string; target: string }[],
  failedId: string,
): string[] {
  return edges
    .filter((edge) => edge.source === failedId || edge.target === failedId)
    .map((edge) => edge.id);
}

/*
 * Saved-project validation.
 *
 * The localStorage read used to trust whatever JSON it found, so a
 * hand-edited or half-written save could crash the render. Every
 * entry is now checked against the shape; bad entries are dropped
 * and the project loads with what is left, never with a crash.
 * Old saves that predate the edge `kind` field load with kind
 * 'request'; unknown node kinds are dropped, not guessed at.
 */
export function validateSavedProject(value: unknown): DesignProject | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || value.id === "") return null;
  if (typeof value.name !== "string") return null;
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return null;

  const seenNodeIds = new Set<string>();
  const nodes: DesignProject["nodes"] = [];
  for (const entry of value.nodes) {
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== "string" || entry.id === "") continue;
    if (!isValidNodeKind(entry.kind)) continue;
    if (typeof entry.label !== "string") continue;
    if (!isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) continue;
    if (!isRecord(entry.data)) continue;
    // A save with the same node twice would render two nodes with
    // one id; keep the first and drop the repeat.
    if (seenNodeIds.has(entry.id)) continue;
    seenNodeIds.add(entry.id);
    const data = entry.data;
    nodes.push({
      id: entry.id,
      kind: entry.kind,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      data: {
        label: typeof data.label === "string" ? data.label : entry.label,
        kind: isValidNodeKind(data.kind) ? data.kind : entry.kind,
        description:
          typeof data.description === "string" ? data.description : undefined,
        capacity:
          typeof data.capacity === "string" ? data.capacity : undefined,
        status:
          data.status === "healthy" ||
          data.status === "busy" ||
          data.status === "degraded" ||
          data.status === "failed" ||
          data.status === "idle"
            ? data.status
            : "healthy",
      },
    });
  }

  const edges: DesignProject["edges"] = [];
  for (const entry of value.edges) {
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== "string" || entry.id === "") continue;
    if (typeof entry.source !== "string") continue;
    if (typeof entry.target !== "string") continue;
    // A dangling edge points at a node that is not on the canvas.
    if (!seenNodeIds.has(entry.source) || !seenNodeIds.has(entry.target))
      continue;
    edges.push({
      id: entry.id,
      source: entry.source,
      target: entry.target,
      label: typeof entry.label === "string" ? entry.label : undefined,
      kind: isValidEdgeKind(entry.kind) ? entry.kind : "request",
    });
  }

  return {
    id: value.id,
    name: value.name,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    nodes,
    edges,
  };
}

/** Parse the raw localStorage string into validated projects. */
export function parseSavedProjects(raw: string | null | undefined): DesignProject[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const projects: DesignProject[] = [];
    for (const entry of parsed) {
      const project = validateSavedProject(entry);
      if (project) projects.push(project);
    }
    return projects;
  } catch {
    return [];
  }
}

/** Stored project shape back onto the canvas. */
export function projectToFlow(project: DesignProject): {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
} {
  return {
    nodes: project.nodes.map((node) => ({
      id: node.id,
      type: "lab" as const,
      position: { x: node.x, y: node.y },
      // Spread into a fresh object: the flow's data type carries an
      // index signature that the stored type does not.
      data: { ...node.data },
    })),
    edges: project.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      data: { kind: edge.kind ?? "request" },
      ...DEFAULT_EDGE_OPTIONS,
    })),
  };
}

/** Canvas flow back into the stored project shape. */
export function flowToProject(args: {
  id: string;
  name: string;
  updatedAt: string;
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
}): DesignProject {
  return {
    id: args.id,
    name: args.name,
    updatedAt: args.updatedAt,
    nodes: args.nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      label: node.data.label,
      x: node.position.x,
      y: node.position.y,
      data: node.data,
    })),
    edges: args.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: typeof edge.label === "string" ? edge.label : undefined,
      kind:
        edge.data && isValidEdgeKind(edge.data.kind)
          ? edge.data.kind
          : "request",
    })),
  };
}
