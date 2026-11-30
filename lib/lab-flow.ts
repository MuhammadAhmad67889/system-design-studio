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
import type {
  CapacityUnit,
  DesignProject,
  EdgeKind,
  FailureBehaviour,
  LabNodeData,
  NodeCapacity,
  NodeKind,
  ProjectVersion,
} from "@/lib/types";
import {
  MAX_COORDINATE_ABS,
  MAX_CUSTOM_PROPERTIES,
  MAX_CUSTOM_PROPERTY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EDGES,
  MAX_FILE_SIZE_BYTES,
  MAX_LABEL_LENGTH,
  MAX_NODES,
  fileSizeCapMessage,
} from "@/lib/lab-caps";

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
  "reverse-proxy",
  "firewall",
  "waf",
  "nat-gateway",
  "vpn",
  "internet-gateway",
  "server",
  "vm",
  "k8s-pod",
  "k8s-node",
  "serverless",
  "worker",
  "db",
  "postgres",
  "mysql",
  "mongodb",
  "cassandra",
  "dynamodb",
  "elasticsearch",
  "read-replica",
  "primary-db",
  "cache",
  "queue",
  "cdn",
  "object-storage",
  "block-storage",
  "file-storage",
  "distributed-storage",
  "cdn-storage",
  "service",
  "auth-service",
  "redis",
  "kafka",
  "rabbitmq",
  "redis-streams",
  "sqs",
  "pubsub",
  "dlq",
  "k8s",
  "docker",
  "monitoring",
  "prometheus",
  "grafana",
  "otel-collector",
  "alert-manager",
  "logging",
  "tracing",
  "security",
  "authz-service",
  "oauth-provider",
  "jwt-service",
  "iam",
  "secrets-manager",
  "encryption-service",
  "cloud-region",
];

const CAPACITY_UNITS: readonly CapacityUnit[] = [
  "req/s",
  "GB",
  "vCPU",
  "messages",
  "connections",
  "items",
];

const FAILURE_BEHAVIOURS: readonly FailureBehaviour[] = [
  "fail-fast",
  "retry",
  "fallback",
  "degrade",
];

/*
 * Capacity migration.
 *
 * Capacity used to be free text ("50k req / sec", "500 GB", "OWASP
 * rules"). Validation, cost and simulation need a number, so old
 * saves are migrated on load: the first number in the text is kept
 * (k means ×1,000, M means ×1,000,000, TB is converted to GB), the
 * unit is guessed from the words around it, and a text with no
 * usable number falls back to a sensible default for the kind —
 * request-serving kinds get 100 req/s, storage kinds 100 GB,
 * queue kinds 100 messages, everything else 100 items. A value
 * that is already structured is kept, clamped to a non-negative
 * finite number. Migration never throws and never drops the node.
 */
export function migrateCapacity(
  value: unknown,
  kind: NodeKind,
): NodeCapacity {
  if (isRecord(value)) {
    const raw = value.value;
    const unit =
      typeof value.unit === "string" &&
      (CAPACITY_UNITS as readonly string[]).includes(value.unit)
        ? (value.unit as CapacityUnit)
        : defaultCapacityUnit(kind);
    const numeric =
      typeof raw === "number" && Number.isFinite(raw) && raw >= 0
        ? raw
        : defaultCapacityValue();
    return { value: numeric, unit };
  }
  if (typeof value === "string") {
    // The unit belongs to the first number: in "4 vCPU · 8 GB RAM"
    // the 4 is vCPUs and the 8 is gigabytes, so the word right
    // after the number decides, never a word later in the text.
    const match = /(\d+(?:\.\d+)?)\s*([kM])?\s*([a-zA-Z]+)?/.exec(value);
    if (match) {
      const base = Number(match[1]);
      const scale = match[2] === "k" ? 1000 : match[2] === "M" ? 1000000 : 1;
      const word = (match[3] ?? "").toLowerCase();
      if (word === "tb" || word === "terabyte" || word === "terabytes") {
        return { value: base * scale * 1024, unit: "GB" };
      }
      if (word === "gb" || word === "gigabyte" || word === "gigabytes") {
        return { value: base * scale, unit: "GB" };
      }
      if (word === "vcpu" || word === "cpu" || word === "cpus") {
        return { value: base * scale, unit: "vCPU" };
      }
      if (
        word === "req" ||
        word === "lookups" ||
        word === "logins" ||
        word === "requests" ||
        word === "events"
      ) {
        return { value: base * scale, unit: "req/s" };
      }
      if (word === "messages") {
        return { value: base * scale, unit: "messages" };
      }
      if (word === "concurrent" || word === "connections") {
        return { value: base * scale, unit: "connections" };
      }
      if (word === "documents" || word === "spans") {
        return { value: base * scale, unit: "items" };
      }
      return { value: base * scale, unit: defaultCapacityUnit(kind) };
    }
  }
  return { value: defaultCapacityValue(), unit: defaultCapacityUnit(kind) };
}

function defaultCapacityValue(): number {
  return 100;
}

function defaultCapacityUnit(kind: NodeKind): CapacityUnit {
  if (
    kind === "db" ||
    kind === "postgres" ||
    kind === "mysql" ||
    kind === "mongodb" ||
    kind === "cassandra" ||
    kind === "dynamodb" ||
    kind === "elasticsearch" ||
    kind === "read-replica" ||
    kind === "primary-db" ||
    kind === "object-storage" ||
    kind === "block-storage" ||
    kind === "file-storage" ||
    kind === "distributed-storage" ||
    kind === "cdn-storage" ||
    kind === "cache" ||
    kind === "redis"
  ) {
    return "GB";
  }
  if (
    kind === "queue" ||
    kind === "kafka" ||
    kind === "rabbitmq" ||
    kind === "redis-streams" ||
    kind === "sqs" ||
    kind === "pubsub" ||
    kind === "dlq"
  ) {
    return "messages";
  }
  if (kind === "server" || kind === "vm" || kind === "k8s-pod" || kind === "k8s-node" || kind === "docker" || kind === "k8s" || kind === "worker") {
    return "vCPU";
  }
  if (kind === "client" || kind === "user" || kind === "vpn") {
    return "connections";
  }
  return "req/s";
}

function isValidFailureBehaviour(value: unknown): value is FailureBehaviour {
  return (
    typeof value === "string" &&
    (FAILURE_BEHAVIOURS as readonly string[]).includes(value)
  );
}

function readOptionalNumber(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (value < min || value > max) return undefined;
  return value;
}

function readOptionalInt(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  if (value < min || value > max) return undefined;
  return value;
}

function readOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function readCustomProperties(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).slice(0, MAX_CUSTOM_PROPERTIES);
  const out: Record<string, string> = {};
  for (const [key, entryValue] of entries) {
    if (typeof entryValue !== "string") continue;
    if (key.length > MAX_CUSTOM_PROPERTY_LENGTH) continue;
    out[key.slice(0, MAX_CUSTOM_PROPERTY_LENGTH)] = entryValue.slice(
      0,
      MAX_CUSTOM_PROPERTY_LENGTH,
    );
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Migrate one node's stored data into the current shape, never throwing.
 *
 * Only fields the save actually carries are kept: a node with no
 * capacity stays without one (validation flags it as "capacity not
 * set" instead of inventing a number), so an export followed by an
 * import returns the same project. A free-text capacity that is
 * present is migrated to a structured number, falling back to the
 * kind default when the text has no usable number.
 */
export function migrateNodeData(
  data: Record<string, unknown>,
  kind: NodeKind,
  fallbackLabel: string,
): LabNodeData {
  const description =
    typeof data.description === "string"
      ? data.description.slice(0, MAX_DESCRIPTION_LENGTH)
      : undefined;
  const region =
    typeof data.region === "string" && data.region.length > 0
      ? data.region.slice(0, 64)
      : undefined;
  const out: LabNodeData = {
    label:
      typeof data.label === "string" && data.label.length > 0
        ? data.label.slice(0, MAX_LABEL_LENGTH)
        : fallbackLabel,
    kind: isValidNodeKind(data.kind) ? data.kind : kind,
    status:
      data.status === "healthy" ||
      data.status === "busy" ||
      data.status === "degraded" ||
      data.status === "failed" ||
      data.status === "idle"
        ? data.status
        : "healthy",
  };
  if (description !== undefined) out.description = description;
  if (data.capacity !== undefined) {
    out.capacity = migrateCapacity(data.capacity, kind);
  }
  const latencyMs = readOptionalNumber(data.latencyMs, 0, 60000);
  if (latencyMs !== undefined) out.latencyMs = latencyMs;
  const availabilityPct = readOptionalNumber(data.availabilityPct, 0, 100);
  if (availabilityPct !== undefined) out.availabilityPct = availabilityPct;
  const replicas = readOptionalInt(data.replicas, 1, 1000);
  if (replicas !== undefined) out.replicas = replicas;
  if (region !== undefined) out.region = region;
  const maxConnections = readOptionalInt(data.maxConnections, 0, 100000000);
  if (maxConnections !== undefined) out.maxConnections = maxConnections;
  if (isValidFailureBehaviour(data.failureBehaviour)) {
    out.failureBehaviour = data.failureBehaviour;
  }
  const rateLimitRps = readOptionalNumber(data.rateLimitRps, 0, 100000000);
  if (rateLimitRps !== undefined) out.rateLimitRps = rateLimitRps;
  const requiresAuth = readOptionalBoolean(data.requiresAuth);
  if (requiresAuth !== undefined) out.requiresAuth = requiresAuth;
  const isPublic = readOptionalBoolean(data.isPublic);
  if (isPublic !== undefined) out.isPublic = isPublic;
  const backupEnabled = readOptionalBoolean(data.backupEnabled);
  if (backupEnabled !== undefined) out.backupEnabled = backupEnabled;
  const customProperties = readCustomProperties(data.customProperties);
  if (customProperties !== undefined) out.customProperties = customProperties;
  return out;
}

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

export interface ValidatedProjectResult {
  project: DesignProject | null;
  /** Plain reasons the file was rejected; empty when it loads. */
  errors: string[];
  /** Plain notes about items that were dropped or fixed up on load. */
  warnings: string[];
  droppedNodes: number;
  droppedEdges: number;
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
 * Resource caps are enforced here too: a file over the node/edge
 * counts, with an over-long label, or with coordinates further
 * than 100,000 from the origin is rejected with a plain error
 * instead of loading a canvas that cannot be rendered or stored.
 */
export function validateSavedProjectDetailed(
  value: unknown,
): ValidatedProjectResult {
  const empty: ValidatedProjectResult = {
    project: null,
    errors: [],
    warnings: [],
    droppedNodes: 0,
    droppedEdges: 0,
  };
  if (!isRecord(value)) {
    return { ...empty, errors: ["That file is not a valid design."] };
  }
  if (typeof value.id !== "string" || value.id === "") {
    return { ...empty, errors: ["That file is not a valid design: it has no project id."] };
  }
  if (typeof value.name !== "string") {
    return { ...empty, errors: ["That file is not a valid design: it has no project name."] };
  }
  if (typeof value.name === "string" && value.name.length > MAX_LABEL_LENGTH) {
    return { ...empty, errors: [`The project name is longer than ${MAX_LABEL_LENGTH} characters.`] };
  }
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    return { ...empty, errors: ["That file is not a valid design: it has no nodes or edges."] };
  }
  if (value.nodes.length > MAX_NODES) {
    return {
      ...empty,
      errors: [`That file has ${value.nodes.length} nodes, over the ${MAX_NODES} node limit.`],
    };
  }
  if (value.edges.length > MAX_EDGES) {
    return {
      ...empty,
      errors: [`That file has ${value.edges.length} edges, over the ${MAX_EDGES} edge limit.`],
    };
  }

  const seenNodeIds = new Set<string>();
  const nodes: DesignProject["nodes"] = [];
  let droppedNodes = 0;
  for (const entry of value.nodes) {
    if (!isRecord(entry)) { droppedNodes++; continue; }
    if (typeof entry.id !== "string" || entry.id === "") { droppedNodes++; continue; }
    if (!isValidNodeKind(entry.kind)) { droppedNodes++; continue; }
    if (typeof entry.label !== "string") { droppedNodes++; continue; }
    if (entry.label.length > MAX_LABEL_LENGTH) {
      return {
        ...empty,
        errors: [`The node label "${entry.label.slice(0, 40)}" is longer than ${MAX_LABEL_LENGTH} characters.`],
      };
    }
    if (!isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) { droppedNodes++; continue; }
    if (Math.abs(entry.x) > MAX_COORDINATE_ABS || Math.abs(entry.y) > MAX_COORDINATE_ABS) {
      return {
        ...empty,
        errors: [`The node "${entry.label}" sits further than ${MAX_COORDINATE_ABS} from the origin, over the coordinate limit.`],
      };
    }
    if (!isRecord(entry.data)) { droppedNodes++; continue; }
    // A save with the same node twice would render two nodes with
    // one id; keep the first and drop the repeat.
    if (seenNodeIds.has(entry.id)) { droppedNodes++; continue; }
    seenNodeIds.add(entry.id);
    nodes.push({
      id: entry.id,
      kind: entry.kind,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      // Old free-text capacities are migrated to structured numbers
      // here, so an old save loads with a real capacity, never a crash.
      data: migrateNodeData(entry.data, entry.kind, entry.label),
    });
  }

  const seenEdgeIds = new Set<string>();
  const edges: DesignProject["edges"] = [];
  let droppedEdges = 0;
  for (const entry of value.edges) {
    if (!isRecord(entry)) { droppedEdges++; continue; }
    if (typeof entry.id !== "string" || entry.id === "") { droppedEdges++; continue; }
    if (typeof entry.source !== "string") { droppedEdges++; continue; }
    if (typeof entry.target !== "string") { droppedEdges++; continue; }
    if (seenEdgeIds.has(entry.id)) { droppedEdges++; continue; }
    seenEdgeIds.add(entry.id);
    if (typeof entry.label === "string" && entry.label.length > MAX_LABEL_LENGTH) {
      return {
        ...empty,
        errors: [`An edge label is longer than ${MAX_LABEL_LENGTH} characters.`],
      };
    }
    // A dangling edge points at a node that is not on the canvas.
    if (!seenNodeIds.has(entry.source) || !seenNodeIds.has(entry.target)) {
      droppedEdges++;
      continue;
    }
    edges.push({
      id: entry.id,
      source: entry.source,
      target: entry.target,
      label: typeof entry.label === "string" ? entry.label : undefined,
      kind: isValidEdgeKind(entry.kind) ? entry.kind : "request",
    });
  }

  const warnings: string[] = [];
  if (droppedNodes > 0) {
    warnings.push(
      `${droppedNodes} node${droppedNodes === 1 ? "" : "s"} could not be loaded and ${droppedNodes === 1 ? "was" : "were"} left out.`,
    );
  }
  if (droppedEdges > 0) {
    warnings.push(
      `${droppedEdges} edge${droppedEdges === 1 ? "" : "s"} could not be loaded and ${droppedEdges === 1 ? "was" : "were"} left out.`,
    );
  }

  const versions = validateVersions(value.versions);
  const project: DesignProject = {
    id: value.id,
    name: value.name,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    nodes,
    edges,
  };
  // Only carry versions when there are some: an export followed by
  // an import must return the same project, with no added keys.
  if (versions.length > 0) project.versions = versions;
  return {
    project,
    errors: [],
    warnings,
    droppedNodes,
    droppedEdges,
  };
}

/** Validate the stored versions array; bad versions are dropped, never guessed at. */
function validateVersions(value: unknown): ProjectVersion[] {
  if (!Array.isArray(value)) return [];
  const versions: ProjectVersion[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== "string" || entry.id === "") continue;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    if (typeof entry.label !== "string") continue;
    if (!Array.isArray(entry.nodes) || !Array.isArray(entry.edges)) continue;
    const inner = validateSavedProjectDetailed({
      id: entry.id,
      name: entry.label,
      updatedAt: typeof entry.createdAt === "string" ? entry.createdAt : "",
      nodes: entry.nodes,
      edges: entry.edges,
    });
    if (!inner.project) continue;
    versions.push({
      id: entry.id,
      label: entry.label,
      createdAt:
        typeof entry.createdAt === "string" ? entry.createdAt : "",
      nodes: inner.project.nodes,
      edges: inner.project.edges,
    });
  }
  return versions;
}

export function validateSavedProject(value: unknown): DesignProject | null {
  return validateSavedProjectDetailed(value).project;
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

/*
 * Find one saved project by id in the raw localStorage string.
 * Returns null for an unknown id or a corrupt save, so the caller
 * can fall back to the starter design instead of crashing.
 */
export function findSavedProjectById(
  raw: string | null | undefined,
  id: string,
): DesignProject | null {
  const projects = parseSavedProjects(raw);
  return projects.find((project) => project.id === id) ?? null;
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
  versions?: ProjectVersion[];
}): DesignProject {
  const project: DesignProject = {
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
  if (args.versions) project.versions = args.versions;
  return project;
}

/** Check an import file's size before parsing it. */
export function checkImportFileSize(text: string): string | null {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_FILE_SIZE_BYTES) return fileSizeCapMessage(bytes);
  return null;
}
