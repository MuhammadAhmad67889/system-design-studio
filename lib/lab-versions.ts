/*
 * Version history for Design Lab projects.
 *
 * A version is a dated snapshot of a project's nodes and edges,
 * stored on the project itself (local only — nothing here syncs
 * anywhere, because the backend decision has not been made).
 * Restoring a version replaces the canvas with that snapshot in
 * one action. Comparing two versions computes the real difference
 * from the stored snapshots: which nodes and edges were added,
 * removed, or changed, and which fields changed on a changed node.
 * Nothing about a version is described by hand.
 */

import type { DesignProject, ProjectVersion } from "@/lib/types";
import { MAX_VERSIONS_PER_PROJECT } from "@/lib/lab-caps";

export function createVersion(
  project: DesignProject,
  label: string,
): ProjectVersion {
  return {
    id: `version-${Date.now()}`,
    label: label.trim() || "Untitled version",
    createdAt: new Date().toISOString(),
    nodes: project.nodes.map((node) => ({
      ...node,
      data: { ...node.data, customProperties: node.data.customProperties ? { ...node.data.customProperties } : undefined },
    })),
    edges: project.edges.map((edge) => ({ ...edge })),
  };
}

/** Add a version to a project, dropping the oldest when the cap is hit. */
export function addVersion(
  project: DesignProject,
  version: ProjectVersion,
): DesignProject {
  const versions = [...(project.versions ?? []), version];
  while (versions.length > MAX_VERSIONS_PER_PROJECT) versions.shift();
  return { ...project, versions };
}

/** The project with the version's nodes and edges, in one action. */
export function restoreVersion(
  project: DesignProject,
  versionId: string,
): DesignProject | null {
  const version = (project.versions ?? []).find(
    (entry) => entry.id === versionId,
  );
  if (!version) return null;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    nodes: version.nodes.map((node) => ({
      ...node,
      data: { ...node.data },
    })),
    edges: version.edges.map((edge) => ({ ...edge })),
  };
}

export interface ChangedNode {
  id: string;
  label: string;
  /** Field names that differ between the two versions. */
  changes: string[];
}

export interface ChangedEdge {
  id: string;
  changes: string[];
}

export interface VersionDiff {
  addedNodes: ProjectVersion["nodes"];
  removedNodes: ProjectVersion["nodes"];
  changedNodes: ChangedNode[];
  addedEdges: ProjectVersion["edges"];
  removedEdges: ProjectVersion["edges"];
  changedEdges: ChangedEdge[];
}

function nodeFieldChanges(
  a: ProjectVersion["nodes"][number],
  b: ProjectVersion["nodes"][number],
): string[] {
  const changes: string[] = [];
  if (a.label !== b.label) changes.push("label");
  if (a.kind !== b.kind) changes.push("kind");
  if (a.x !== b.x || a.y !== b.y) changes.push("position");
  const keys = new Set([
    ...Object.keys(a.data),
    ...Object.keys(b.data),
  ]);
  for (const key of keys) {
    const before = JSON.stringify(a.data[key as keyof typeof a.data]);
    const after = JSON.stringify(b.data[key as keyof typeof b.data]);
    if (before !== after) changes.push(key);
  }
  return changes;
}

function edgeFieldChanges(
  a: ProjectVersion["edges"][number],
  b: ProjectVersion["edges"][number],
): string[] {
  const changes: string[] = [];
  if (a.source !== b.source) changes.push("source");
  if (a.target !== b.target) changes.push("target");
  if (a.label !== b.label) changes.push("label");
  if (a.kind !== b.kind) changes.push("kind");
  return changes;
}

/** The real difference between two stored versions, computed from the snapshots. */
export function diffVersions(
  older: ProjectVersion,
  newer: ProjectVersion,
): VersionDiff {
  const olderNodes = new Map(older.nodes.map((node) => [node.id, node]));
  const newerNodes = new Map(newer.nodes.map((node) => [node.id, node]));
  const addedNodes = newer.nodes.filter((node) => !olderNodes.has(node.id));
  const removedNodes = older.nodes.filter((node) => !newerNodes.has(node.id));
  const changedNodes: ChangedNode[] = [];
  for (const node of newer.nodes) {
    const before = olderNodes.get(node.id);
    if (!before) continue;
    const changes = nodeFieldChanges(before, node);
    if (changes.length > 0) {
      changedNodes.push({ id: node.id, label: node.label, changes });
    }
  }

  const olderEdges = new Map(older.edges.map((edge) => [edge.id, edge]));
  const newerEdges = new Map(newer.edges.map((edge) => [edge.id, edge]));
  const addedEdges = newer.edges.filter((edge) => !olderEdges.has(edge.id));
  const removedEdges = older.edges.filter((edge) => !newerEdges.has(edge.id));
  const changedEdges: ChangedEdge[] = [];
  for (const edge of newer.edges) {
    const before = olderEdges.get(edge.id);
    if (!before) continue;
    const changes = edgeFieldChanges(before, edge);
    if (changes.length > 0) changedEdges.push({ id: edge.id, changes });
  }

  return {
    addedNodes,
    removedNodes,
    changedNodes,
    addedEdges,
    removedEdges,
    changedEdges,
  };
}

/** True when a diff shows no difference at all. */
export function isEmptyDiff(diff: VersionDiff): boolean {
  return (
    diff.addedNodes.length === 0 &&
    diff.removedNodes.length === 0 &&
    diff.changedNodes.length === 0 &&
    diff.addedEdges.length === 0 &&
    diff.removedEdges.length === 0 &&
    diff.changedEdges.length === 0
  );
}
