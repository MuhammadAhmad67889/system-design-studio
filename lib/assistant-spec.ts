/*
 * Assistant spec: the structured architecture a generation produces,
 * and the hand-rolled validation it must pass before anything lands
 * on the Design Lab canvas.
 *
 * No schema-validation library is used here (none is installed):
 * every check is a small plain function over the parsed JSON, so a
 * bad id, a dangling connection, or an over-limit graph is rejected
 * with a named reason instead of crashing the import.
 */

import type { DesignProject, EdgeKind, NodeKind } from "@/lib/types";
import { isValidNodeKind } from "@/lib/lab-flow";
import { MAX_EDGES, MAX_LABEL_LENGTH, MAX_NODES } from "@/lib/lab-caps";

/** One component in a generated architecture. */
export interface GeneratedSpecNode {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
  description?: string;
}

/** One connection in a generated architecture. */
export interface GeneratedSpecEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  kind?: EdgeKind;
}

/** The whole generated architecture: what the user reviews before it is imported. */
export interface GeneratedSpec {
  name: string;
  summary: string;
  nodes: GeneratedSpecNode[];
  edges: GeneratedSpecEdge[];
}

export interface SpecValidationResult {
  valid: boolean;
  errors: string[];
}

const EDGE_KINDS: readonly EdgeKind[] = ["request", "response", "replication", "async"];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Validate a generated spec (parsed JSON, so anything may be in it).
 * Checks, in order: shape, name, node count, node ids/kinds/labels/
 * coordinates, edge count, edge ids/endpoints/kinds, self-loops,
 * duplicate edges. Returns every problem found, not just the first,
 * so the caller can show the whole list.
 */
export function validateGeneratedSpec(value: unknown): SpecValidationResult {
  const errors: string[] = [];
  if (!isPlainObject(value)) return { valid: false, errors: ["The spec must be a JSON object."] };
  if (typeof value.name !== "string" || value.name.trim() === "") {
    errors.push("The spec needs a non-empty name.");
  }
  if (typeof value.summary !== "string") {
    errors.push("The spec needs a summary string.");
  }
  if (!Array.isArray(value.nodes)) {
    errors.push("The spec needs a nodes array.");
    return { valid: false, errors };
  }
  if (!Array.isArray(value.edges)) {
    errors.push("The spec needs an edges array.");
    return { valid: false, errors };
  }
  if (value.nodes.length === 0) errors.push("The spec has no nodes.");
  if (value.nodes.length > MAX_NODES) {
    errors.push(
      `The spec has ${value.nodes.length} nodes, over the ${MAX_NODES} node limit.`,
    );
  }
  if (value.edges.length > MAX_EDGES) {
    errors.push(
      `The spec has ${value.edges.length} edges, over the ${MAX_EDGES} edge limit.`,
    );
  }
  const nodeIds = new Set<string>();
  for (const node of value.nodes) {
    if (!isPlainObject(node)) {
      errors.push("Every node must be an object.");
      continue;
    }
    if (typeof node.id !== "string" || node.id.trim() === "") {
      errors.push("Every node needs a non-empty string id.");
      continue;
    }
    if (nodeIds.has(node.id)) errors.push(`Duplicate node id: ${node.id}.`);
    nodeIds.add(node.id);
    if (!isValidNodeKind(node.kind)) {
      errors.push(`Node ${node.id} has an unknown kind: ${String(node.kind)}.`);
    }
    if (typeof node.label !== "string" || node.label.trim() === "") {
      errors.push(`Node ${node.id} needs a non-empty label.`);
    } else if (node.label.length > MAX_LABEL_LENGTH) {
      errors.push(`Node ${node.id} has a label over ${MAX_LABEL_LENGTH} characters.`);
    }
    if (!isFiniteNumber(node.x) || !isFiniteNumber(node.y)) {
      errors.push(`Node ${node.id} needs numeric x and y coordinates.`);
    }
  }
  const edgeIds = new Set<string>();
  const seenPairs = new Set<string>();
  for (const edge of value.edges) {
    if (!isPlainObject(edge)) {
      errors.push("Every edge must be an object.");
      continue;
    }
    if (typeof edge.id !== "string" || edge.id.trim() === "") {
      errors.push("Every edge needs a non-empty string id.");
      continue;
    }
    if (edgeIds.has(edge.id)) errors.push(`Duplicate edge id: ${edge.id}.`);
    edgeIds.add(edge.id);
    if (typeof edge.source !== "string" || !nodeIds.has(edge.source)) {
      errors.push(`Edge ${edge.id} starts at an unknown node: ${String(edge.source)}.`);
    }
    if (typeof edge.target !== "string" || !nodeIds.has(edge.target)) {
      errors.push(`Edge ${edge.id} ends at an unknown node: ${String(edge.target)}.`);
    }
    if (edge.source === edge.target) {
      errors.push(`Edge ${edge.id} connects a node to itself.`);
    }
    if (typeof edge.source === "string" && typeof edge.target === "string") {
      const pair = `${edge.source}->${edge.target}`;
      if (seenPairs.has(pair)) errors.push(`Duplicate connection: ${pair}.`);
      seenPairs.add(pair);
    }
    if (edge.kind !== undefined && !EDGE_KINDS.includes(edge.kind as EdgeKind)) {
      errors.push(`Edge ${edge.id} has an unknown kind: ${String(edge.kind)}.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/** A valid spec as a stored Design Lab project, ready for `projectToFlow`. */
export function specToProject(spec: GeneratedSpec): DesignProject {
  return {
    id: `generated-${Date.now()}`,
    name: spec.name,
    updatedAt: new Date().toISOString(),
    nodes: spec.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
      x: node.x,
      y: node.y,
      data: {
        label: node.label,
        kind: node.kind,
        description: node.description,
        status: "healthy" as const,
      },
    })),
    edges: spec.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      kind: edge.kind ?? "request",
    })),
  };
}
