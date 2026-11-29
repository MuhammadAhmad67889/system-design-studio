/*
 * Auto-layout ("Tidy up") for the Design Lab.
 *
 * Pure dagre pass over the canvas: nodes keep their size from
 * `lib/lab-viewport.ts`, edges keep their direction, and the graph
 * is laid out left to right in layers, which is how the templates
 * already read. The hook applies the returned positions; this
 * module never touches React state, so it is unit-tested directly.
 */

import dagre from "dagre";
import { LAB_NODE_HEIGHT, LAB_NODE_WIDTH } from "./lab-viewport";

export interface LayoutNodeInput {
  id: string;
  x: number;
  y: number;
}

export interface LayoutEdgeInput {
  source: string;
  target: string;
}

/** Gap between nodes in the same layer, in flow pixels. */
const NODE_SEP = 48;
/** Gap between layers, in flow pixels. */
const RANK_SEP = 96;

/**
 * New positions for every node, left to right with no overlaps.
 * Nodes not mentioned by any edge still get a placed position;
 * edges that point at an unknown node are ignored, never crash.
 */
export function layoutLabNodes(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[],
): { id: string; x: number; y: number }[] {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: "LR", nodesep: NODE_SEP, ranksep: RANK_SEP });

  const known = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    graph.setNode(node.id, { width: LAB_NODE_WIDTH, height: LAB_NODE_HEIGHT });
  }
  for (const edge of edges) {
    if (known.has(edge.source) && known.has(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    const placed = graph.node(node.id);
    // Dagre reports centres; the canvas stores top-left corners.
    return {
      id: node.id,
      x: Math.round(placed.x - LAB_NODE_WIDTH / 2),
      y: Math.round(placed.y - LAB_NODE_HEIGHT / 2),
    };
  });
}
