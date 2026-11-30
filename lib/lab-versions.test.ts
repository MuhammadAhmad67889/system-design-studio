import { describe, expect, it } from "vitest";
import {
  addVersion,
  createVersion,
  diffVersions,
  isEmptyDiff,
  restoreVersion,
} from "./lab-versions";
import { MAX_VERSIONS_PER_PROJECT } from "./lab-caps";
import type { DesignProject } from "./types";

function project(): DesignProject {
  return {
    id: "p1",
    name: "Design",
    updatedAt: "2026-11-29T00:00:00.000Z",
    nodes: [
      {
        id: "n1",
        kind: "client",
        label: "Users",
        x: 0,
        y: 0,
        data: {
          label: "Users",
          kind: "client",
          capacity: { value: 10000, unit: "connections" },
          status: "healthy",
        },
      },
      {
        id: "n2",
        kind: "server",
        label: "App Server",
        x: 200,
        y: 0,
        data: {
          label: "App Server",
          kind: "server",
          capacity: { value: 4, unit: "vCPU" },
          replicas: 1,
          status: "healthy",
        },
      },
    ],
    edges: [
      { id: "e1", source: "n1", target: "n2", label: "requests", kind: "request" },
    ],
  };
}

describe("version history", () => {
  it("saves a version and restores it with one action", () => {
    const first = project();
    const version = createVersion(first, "Before cache");
    const withVersion = addVersion(first, version);
    expect(withVersion.versions).toHaveLength(1);

    const changed = project();
    changed.nodes = [
      ...changed.nodes,
      {
        id: "n3",
        kind: "cache",
        label: "Cache",
        x: 400,
        y: 0,
        data: {
          label: "Cache",
          kind: "cache",
          capacity: { value: 8, unit: "GB" },
          status: "healthy",
        },
      },
    ];
    const restored = restoreVersion(
      { ...changed, versions: withVersion.versions },
      version.id,
    );
    expect(restored).not.toBeNull();
    expect(restored?.nodes.map((node) => node.id)).toEqual(["n1", "n2"]);
    expect(restored?.edges).toHaveLength(1);
  });

  it("returns null when the version does not exist", () => {
    expect(restoreVersion(project(), "missing")).toBeNull();
  });

  it("caps versions at the limit, dropping the oldest first", () => {
    let current = project();
    for (let i = 0; i < MAX_VERSIONS_PER_PROJECT + 5; i++) {
      current = addVersion(current, createVersion(current, `v${i}`));
    }
    expect(current.versions).toHaveLength(MAX_VERSIONS_PER_PROJECT);
    expect(current.versions?.[0].label).toBe("v5");
  });

  it("diffs two versions: added, removed and changed nodes and edges", () => {
    const before = createVersion(project(), "v1");
    const afterProject = project();
    afterProject.nodes = [
      {
        id: "n1",
        kind: "client",
        label: "Users",
        x: 0,
        y: 0,
        data: {
          label: "Users",
          kind: "client",
          capacity: { value: 10000, unit: "connections" },
          status: "healthy",
        },
      },
      {
        id: "n2",
        kind: "server",
        label: "App Server",
        x: 200,
        y: 0,
        data: {
          label: "App Server",
          kind: "server",
          capacity: { value: 8, unit: "vCPU" },
          replicas: 2,
          status: "healthy",
        },
      },
      {
        id: "n3",
        kind: "cache",
        label: "Cache",
        x: 400,
        y: 0,
        data: {
          label: "Cache",
          kind: "cache",
          capacity: { value: 8, unit: "GB" },
          status: "healthy",
        },
      },
    ];
    afterProject.edges = [
      { id: "e1", source: "n1", target: "n2", label: "requests", kind: "request" },
      { id: "e2", source: "n2", target: "n3", label: "cache reads", kind: "request" },
    ];
    const after = createVersion(afterProject, "v2");
    const diff = diffVersions(before, after);
    expect(diff.addedNodes.map((node) => node.id)).toEqual(["n3"]);
    expect(diff.removedNodes).toEqual([]);
    expect(diff.changedNodes).toHaveLength(1);
    expect(diff.changedNodes[0].id).toBe("n2");
    expect(diff.changedNodes[0].changes).toContain("capacity");
    expect(diff.changedNodes[0].changes).toContain("replicas");
    expect(diff.addedEdges.map((edge) => edge.id)).toEqual(["e2"]);
    expect(diff.removedEdges).toEqual([]);
    expect(isEmptyDiff(diff)).toBe(false);
  });

  it("reports an empty diff for two identical versions", () => {
    const first = createVersion(project(), "v1");
    const second = createVersion(project(), "v2");
    expect(isEmptyDiff(diffVersions(first, second))).toBe(true);
  });

  it("names removed nodes and changed edges in the diff", () => {
    const before = createVersion(project(), "v1");
    const afterProject = project();
    afterProject.nodes = afterProject.nodes.slice(0, 1);
    afterProject.edges = [];
    const after = createVersion(afterProject, "v2");
    const diff = diffVersions(before, after);
    expect(diff.removedNodes.map((node) => node.id)).toEqual(["n2"]);
    expect(diff.removedEdges.map((edge) => edge.id)).toEqual(["e1"]);
  });
});
