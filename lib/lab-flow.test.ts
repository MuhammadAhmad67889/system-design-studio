import { describe, expect, it } from "vitest";
import {
  blockedEdgeIdsForFailure,
  findReroutePath,
  findSavedProjectById,
  flowToProject,
  isValidConnection,
  nextNodeId,
  parseSavedProjects,
  projectToFlow,
  pushHistorySnapshot,
  seedIdCounter,
  validateSavedProject,
  type FlowSnapshot,
  type LabFlowEdge,
  type LabFlowNode,
} from "./lab-flow";

function flowNode(
  id: string,
  kind: LabFlowNode["data"]["kind"] = "server",
  label = id,
): LabFlowNode {
  return {
    id,
    type: "lab",
    position: { x: 0, y: 0 },
    data: { label, kind, status: "healthy" },
  };
}

function flowEdge(
  id: string,
  source: string,
  target: string,
): LabFlowEdge {
  return { id, source, target, label: "request", data: { kind: "request" } };
}

describe("seedIdCounter", () => {
  it("starts at 100 when there are no numbered nodes", () => {
    expect(seedIdCounter([])).toBe(100);
    expect(seedIdCounter([{ id: "node-users" }, { id: "node-lb" }])).toBe(
      100,
    );
  });

  it("seeds from the highest numeric suffix", () => {
    expect(
      seedIdCounter([
        { id: "node-users" },
        { id: "node-101" },
        { id: "node-105" },
        { id: "node-103" },
      ]),
    ).toBe(105);
  });

  it("ignores ids that are not node-<number>", () => {
    expect(
      seedIdCounter([{ id: "node-99x" }, { id: "node-" }, { id: "other-200" }]),
    ).toBe(100);
  });
});

describe("nextNodeId", () => {
  it("returns the next id after the counter", () => {
    expect(nextNodeId(105, ["node-101"])).toEqual({
      id: "node-106",
      counter: 106,
    });
  });

  it("skips ids that are already taken", () => {
    expect(nextNodeId(105, ["node-106", "node-107"])).toEqual({
      id: "node-108",
      counter: 108,
    });
  });
});

describe("pushHistorySnapshot", () => {
  it("appends the snapshot", () => {
    const snapshot: FlowSnapshot = { nodes: [], edges: [] };
    expect(pushHistorySnapshot([], snapshot)).toEqual([snapshot]);
  });

  it("caps the stack at the limit", () => {
    const past: FlowSnapshot[] = Array.from({ length: 50 }, (_, i) => ({
      nodes: [flowNode(`node-${i}`)],
      edges: [],
    }));
    const next = pushHistorySnapshot(past, { nodes: [], edges: [] });
    expect(next).toHaveLength(50);
    expect(next[49]).toEqual({ nodes: [], edges: [] });
  });
});

describe("isValidConnection", () => {
  const edges = [flowEdge("e1", "a", "b")];

  it("rejects a self-loop", () => {
    expect(isValidConnection("a", "a", edges)).toBe(false);
  });

  it("rejects a duplicate parallel edge", () => {
    expect(isValidConnection("a", "b", edges)).toBe(false);
  });

  it("allows the reverse direction", () => {
    expect(isValidConnection("b", "a", edges)).toBe(true);
  });

  it("allows a new pair", () => {
    expect(isValidConnection("a", "c", edges)).toBe(true);
  });

  it("rejects a missing endpoint", () => {
    expect(isValidConnection(null, "b", edges)).toBe(false);
    expect(isValidConnection("a", undefined, edges)).toBe(false);
  });
});

describe("findReroutePath", () => {
  // Users -> LB -> App -> DB, plus LB -> App2 -> DB as the spare path.
  const nodes = [
    { id: "users" },
    { id: "lb" },
    { id: "app" },
    { id: "app2" },
    { id: "db" },
  ];
  const edges = [
    { source: "users", target: "lb" },
    { source: "lb", target: "app" },
    { source: "app", target: "db" },
    { source: "lb", target: "app2" },
    { source: "app2", target: "db" },
  ];

  it("finds the alternate path around the failed node", () => {
    const result = findReroutePath(nodes, edges, "app");
    expect(result.path).toEqual(["lb", "app2", "db"]);
    expect(result.upstreamIds).toEqual(["lb"]);
    expect(result.downstreamIds).toEqual(["db"]);
  });

  it("reports no path when the spare route is gone", () => {
    const singlePath = edges.filter((edge) => edge.source !== "lb" || edge.target !== "app2");
    const result = findReroutePath(nodes, singlePath, "app");
    expect(result.path).toBeNull();
    expect(result.upstreamIds).toEqual(["lb"]);
    expect(result.downstreamIds).toEqual(["db"]);
  });

  it("never routes through the failed node itself", () => {
    // The only route from lb to db runs through app.
    const result = findReroutePath(nodes, edges.slice(0, 3), "app");
    expect(result.path).toBeNull();
  });

  it("handles a failed node with no upstream or downstream", () => {
    const result = findReroutePath(nodes, edges, "users");
    expect(result.path).toBeNull();
    expect(result.upstreamIds).toEqual([]);
    expect(result.downstreamIds).toEqual(["lb"]);
  });
});

describe("blockedEdgeIdsForFailure", () => {
  it("lists only the edges touching the failed node", () => {
    const edges = [
      flowEdge("e1", "users", "lb"),
      flowEdge("e2", "lb", "app"),
      flowEdge("e3", "app", "db"),
      flowEdge("e4", "app", "cache"),
    ];
    expect(blockedEdgeIdsForFailure(edges, "app")).toEqual(["e2", "e3", "e4"]);
    expect(blockedEdgeIdsForFailure(edges, "db")).toEqual(["e3"]);
  });
});

describe("validateSavedProject", () => {
  const valid = {
    id: "p1",
    name: "Design",
    updatedAt: "2026-11-29T00:00:00.000Z",
    nodes: [
      {
        id: "node-users",
        kind: "client",
        label: "Users",
        x: 40,
        y: 160,
        data: { label: "Users", kind: "client", status: "healthy" },
      },
      {
        id: "node-101",
        kind: "server",
        label: "App",
        x: 200,
        y: 160,
        data: { label: "App", kind: "server" },
      },
    ],
    edges: [
      {
        id: "e1",
        source: "node-users",
        target: "node-101",
        label: "requests",
      },
    ],
  };

  it("accepts a well-formed project and defaults the edge kind", () => {
    const project = validateSavedProject(valid);
    expect(project).not.toBeNull();
    expect(project?.edges).toEqual([
      {
        id: "e1",
        source: "node-users",
        target: "node-101",
        label: "requests",
        kind: "request",
      },
    ]);
    expect(project?.nodes).toHaveLength(2);
  });

  it("keeps an explicit edge kind", () => {
    const project = validateSavedProject({
      ...valid,
      edges: [{ ...valid.edges[0], kind: "async" }],
    });
    expect(project?.edges[0].kind).toBe("async");
  });

  it("rejects a project without a string id or name", () => {
    expect(validateSavedProject({ ...valid, id: 7 })).toBeNull();
    expect(validateSavedProject({ ...valid, name: null })).toBeNull();
    expect(validateSavedProject("nope")).toBeNull();
    expect(validateSavedProject(null)).toBeNull();
  });

  it("rejects a project whose nodes or edges are not arrays", () => {
    expect(validateSavedProject({ ...valid, nodes: {} })).toBeNull();
    expect(validateSavedProject({ ...valid, edges: "x" })).toBeNull();
  });

  it("drops nodes with an unknown kind, bad coordinates or no data", () => {
    const project = validateSavedProject({
      ...valid,
      nodes: [
        ...valid.nodes,
        {
          id: "bad-kind",
          kind: "teleporter",
          label: "Bad",
          x: 0,
          y: 0,
          data: {},
        },
        { id: "bad-x", kind: "server", label: "Bad", x: "0", y: 0, data: {} },
        { id: "no-data", kind: "server", label: "Bad", x: 0, y: 0 },
      ],
    });
    expect(project?.nodes.map((node) => node.id)).toEqual([
      "node-users",
      "node-101",
    ]);
  });

  it("drops a repeated node id, keeping the first", () => {
    const project = validateSavedProject({
      ...valid,
      nodes: [...valid.nodes, { ...valid.nodes[1], label: "Copy" }],
    });
    expect(project?.nodes.map((node) => node.id)).toEqual([
      "node-users",
      "node-101",
    ]);
    expect(project?.nodes[1].label).toBe("App");
  });

  it("drops edges with bad labels and dangling endpoints", () => {
    const project = validateSavedProject({
      ...valid,
      edges: [
        ...valid.edges,
        { id: "e2", source: "node-users", target: "missing" },
        { id: "e3", source: "node-users", target: "node-101", label: 42 },
      ],
    });
    // e2 dangles; e3 survives with its non-string label dropped.
    expect(project?.edges.map((edge) => edge.id)).toEqual(["e1", "e3"]);
    expect(project?.edges[1].label).toBeUndefined();
  });

  it("defaults a missing updatedAt to an empty string", () => {
    const withoutUpdatedAt = {
      id: valid.id,
      name: valid.name,
      nodes: valid.nodes,
      edges: valid.edges,
    };
    expect(validateSavedProject(withoutUpdatedAt)?.updatedAt).toBe("");
  });
});

describe("parseSavedProjects", () => {
  it("returns an empty list for empty, broken or non-array saves", () => {
    expect(parseSavedProjects(null)).toEqual([]);
    expect(parseSavedProjects("")).toEqual([]);
    expect(parseSavedProjects("{not json")).toEqual([]);
    expect(parseSavedProjects('{"id": "p1"}')).toEqual([]);
  });

  it("keeps the valid projects and drops the rest", () => {
    const raw = JSON.stringify([
      {
        id: "p1",
        name: "Good",
        updatedAt: "",
        nodes: [],
        edges: [],
      },
      { id: 7, name: "Bad", nodes: [], edges: [] },
    ]);
    const projects = parseSavedProjects(raw);
    expect(projects.map((project) => project.id)).toEqual(["p1"]);
  });
});

describe("findSavedProjectById", () => {
  const raw = JSON.stringify([
    {
      id: "p1",
      name: "First design",
      updatedAt: "",
      nodes: [],
      edges: [],
    },
    {
      id: "p2",
      name: "Second design",
      updatedAt: "",
      nodes: [],
      edges: [],
    },
    // Corrupt entry: dropped by the validator, never matched.
    { id: 7, name: "Bad", nodes: [], edges: [] },
  ]);

  it("returns the project for a known id", () => {
    expect(findSavedProjectById(raw, "p2")?.name).toBe("Second design");
  });

  it("returns null for an unknown id, so the caller keeps the starter", () => {
    expect(findSavedProjectById(raw, "no-such-project")).toBeNull();
  });

  it("returns null for a corrupt or empty save", () => {
    expect(findSavedProjectById("{not json", "p1")).toBeNull();
    expect(findSavedProjectById(null, "p1")).toBeNull();
    expect(findSavedProjectById("[]", "p1")).toBeNull();
  });
});

describe("projectToFlow and flowToProject", () => {
  it("round-trips a project through the flow", () => {
    const project = validateSavedProject({
      id: "p1",
      name: "Design",
      updatedAt: "2026-11-29T00:00:00.000Z",
      nodes: [
        {
          id: "node-users",
          kind: "client",
          label: "Users",
          x: 40,
          y: 160,
          data: { label: "Users", kind: "client", status: "healthy" },
        },
      ],
      edges: [
        {
          id: "e1",
          source: "node-users",
          target: "node-users",
          label: "loop",
          kind: "async",
        },
      ],
    }) as NonNullable<ReturnType<typeof validateSavedProject>>;
    const flow = projectToFlow(project);
    expect(flow.nodes[0].position).toEqual({ x: 40, y: 160 });
    expect(flow.edges[0].data).toEqual({ kind: "async" });
    const back = flowToProject({
      id: project.id,
      name: project.name,
      updatedAt: project.updatedAt,
      nodes: flow.nodes,
      edges: flow.edges,
    });
    expect(back).toEqual(project);
  });

  it("defaults a missing edge kind to request in both directions", () => {
    const flow = projectToFlow({
      id: "p1",
      name: "Old save",
      updatedAt: "",
      nodes: [
        {
          id: "a",
          kind: "client",
          label: "A",
          x: 0,
          y: 0,
          data: { label: "A", kind: "client" },
        },
        {
          id: "b",
          kind: "server",
          label: "B",
          x: 100,
          y: 0,
          data: { label: "B", kind: "server" },
        },
      ],
      edges: [{ id: "e1", source: "a", target: "b" }],
    });
    expect(flow.edges[0].data).toEqual({ kind: "request" });
    const back = flowToProject({
      id: "p1",
      name: "Old save",
      updatedAt: "",
      nodes: flow.nodes,
      edges: flow.edges,
    });
    expect(back.edges[0].kind).toBe("request");
  });
});
