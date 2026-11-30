/*
 * Resource caps for the Design Lab.
 *
 * A crafted or accidental file with tens of thousands of nodes,
 * megabyte labels, or extreme coordinates would load into React
 * Flow and localStorage without bound. These caps are enforced in
 * two places: on import (the validator rejects a file that breaks
 * one, with a plain error message) and when adding nodes or edges
 * on the canvas (the action is refused, with a plain message).
 * The numbers are the limits themselves — nothing here is a
 * recommendation, and no cap is silently worked around.
 */

/** Most nodes one design can hold. */
export const MAX_NODES = 200;
/** Most edges one design can hold. */
export const MAX_EDGES = 400;
/** Most characters in a node label, edge label, or project name. */
export const MAX_LABEL_LENGTH = 120;
/** Most characters in a node description. */
export const MAX_DESCRIPTION_LENGTH = 500;
/** Most bytes in an imported JSON file (1 MB). */
export const MAX_FILE_SIZE_BYTES = 1024 * 1024;
/** Most saved projects in this browser. */
export const MAX_SAVED_PROJECTS = 50;
/** Most versions kept per project; the oldest is dropped first. */
export const MAX_VERSIONS_PER_PROJECT = 20;
/** Coordinates further from the origin than this are rejected on import. */
export const MAX_COORDINATE_ABS = 100000;
/** Most custom properties one node can carry. */
export const MAX_CUSTOM_PROPERTIES = 20;
/** Most characters in one custom-property key or value. */
export const MAX_CUSTOM_PROPERTY_LENGTH = 120;

export function nodeCapMessage(count: number): string {
  return `This design already has ${count} nodes, the maximum is ${MAX_NODES}. Remove a node before adding another.`;
}

export function edgeCapMessage(count: number): string {
  return `This design already has ${count} edges, the maximum is ${MAX_EDGES}. Remove an edge before adding another.`;
}

export function fileSizeCapMessage(bytes: number): string {
  return `That file is ${Math.round(bytes / 1024)} KB, over the ${MAX_FILE_SIZE_BYTES / 1024} KB import limit.`;
}

/** True when adding one more node would break the node cap. */
export function wouldExceedNodeCap(nodeCount: number): boolean {
  return nodeCount >= MAX_NODES;
}

/** True when adding one more edge would break the edge cap. */
export function wouldExceedEdgeCap(edgeCount: number): boolean {
  return edgeCount >= MAX_EDGES;
}
