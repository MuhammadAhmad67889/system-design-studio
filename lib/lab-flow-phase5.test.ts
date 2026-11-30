import { describe, expect, it } from "vitest";
import {
  migrateCapacity,
  migrateNodeData,
  validateSavedProjectDetailed,
} from "./lab-flow";
import { MAX_EDGES, MAX_LABEL_LENGTH, MAX_NODES } from "./lab-caps";
import { parseProjectFile } from "./lab-export";

describe("migrateCapacity", () => {
  it("keeps an already structured capacity", () => {
    expect(migrateCapacity({ value: 500, unit: "GB" }, "db")).toEqual({
      value: 500,
      unit: "GB",
    });
  });

  it("parses the number and unit out of old free text", () => {
    expect(migrateCapacity("50k req / sec", "lb")).toEqual({
      value: 50000,
      unit: "req/s",
    });
    expect(migrateCapacity("500 GB · primary + replica", "db")).toEqual({
      value: 500,
      unit: "GB",
    });
    expect(migrateCapacity("1 TB cache", "cdn")).toEqual({
      value: 1024,
      unit: "GB",
    });
    expect(migrateCapacity("4 vCPU · 8 GB RAM", "server")).toEqual({
      value: 4,
      unit: "vCPU",
    });
    expect(migrateCapacity("100k messages", "queue")).toEqual({
      value: 100000,
      unit: "messages",
    });
    expect(migrateCapacity("10k concurrent", "client")).toEqual({
      value: 10000,
      unit: "connections",
    });
  });

  it("falls back to a sensible default instead of crashing", () => {
    expect(migrateCapacity("OWASP rules", "security")).toEqual({
      value: 100,
      unit: "req/s",
    });
    expect(migrateCapacity(undefined, "db")).toEqual({
      value: 100,
      unit: "GB",
    });
    expect(migrateCapacity(undefined, "queue")).toEqual({
      value: 100,
      unit: "messages",
    });
    expect(migrateCapacity(null, "server")).toEqual({
      value: 100,
      unit: "vCPU",
    });
    expect(migrateCapacity(42, "server")).toEqual({
      value: 100,
      unit: "vCPU",
    });
  });

  it("clamps a bad structured value to the default", () => {
    expect(migrateCapacity({ value: -5, unit: "GB" }, "db")).toEqual({
      value: 100,
      unit: "GB",
    });
    expect(migrateCapacity({ value: 10, unit: "parsecs" }, "db")).toEqual({
      value: 10,
      unit: "GB",
    });
  });
});

describe("migrateNodeData", () => {
  it("migrates a whole old node, keeping the new fields when present", () => {
    const data = migrateNodeData(
      {
        label: "App",
        kind: "server",
        description: "Runs things.",
        capacity: "4 vCPU",
        latencyMs: 20,
        replicas: 2,
        region: "eu-west-1",
        failureBehaviour: "retry",
        rateLimitRps: 1000,
        requiresAuth: true,
        isPublic: false,
        backupEnabled: true,
        customProperties: { team: "platform" },
        status: "healthy",
      },
      "server",
      "App",
    );
    expect(data.capacity).toEqual({ value: 4, unit: "vCPU" });
    expect(data.latencyMs).toBe(20);
    expect(data.replicas).toBe(2);
    expect(data.region).toBe("eu-west-1");
    expect(data.failureBehaviour).toBe("retry");
    expect(data.customProperties).toEqual({ team: "platform" });
  });

  it("drops out-of-range numbers instead of crashing", () => {
    const data = migrateNodeData(
      { label: "App", capacity: "4 vCPU", latencyMs: -1, availabilityPct: 140, replicas: 0 },
      "server",
      "App",
    );
    expect(data.latencyMs).toBeUndefined();
    expect(data.availabilityPct).toBeUndefined();
    expect(data.replicas).toBeUndefined();
  });
});

describe("validateSavedProjectDetailed caps", () => {
  const base = {
    id: "p1",
    name: "Design",
    updatedAt: "",
    nodes: [
      {
        id: "n1",
        kind: "client",
        label: "Users",
        x: 0,
        y: 0,
        data: { label: "Users", kind: "client" },
      },
    ],
    edges: [],
  };

  it("rejects a project over the node cap with a plain error", () => {
    const nodes = Array.from({ length: MAX_NODES + 1 }, (_, i) => ({
      id: `n${i}`,
      kind: "server",
      label: `Server ${i}`,
      x: i,
      y: 0,
      data: { label: `Server ${i}`, kind: "server" },
    }));
    const result = validateSavedProjectDetailed({ ...base, nodes });
    expect(result.project).toBeNull();
    expect(result.errors[0]).toContain(String(MAX_NODES));
  });

  it("rejects a project over the edge cap with a plain error", () => {
    const nodes = [
      base.nodes[0],
      {
        id: "n2",
        kind: "server",
        label: "App",
        x: 10,
        y: 0,
        data: { label: "App", kind: "server" },
      },
    ];
    const edges = Array.from({ length: MAX_EDGES + 1 }, (_, i) => ({
      id: `e${i}`,
      source: "n1",
      target: "n2",
      label: "requests",
    }));
    const result = validateSavedProjectDetailed({ ...base, nodes, edges });
    expect(result.project).toBeNull();
    expect(result.errors[0]).toContain(String(MAX_EDGES));
  });

  it("rejects an over-long label with a plain error", () => {
    const result = validateSavedProjectDetailed({
      ...base,
      nodes: [
        {
          ...base.nodes[0],
          label: "x".repeat(MAX_LABEL_LENGTH + 1),
        },
      ],
    });
    expect(result.project).toBeNull();
    expect(result.errors[0]).toContain(String(MAX_LABEL_LENGTH));
  });

  it("rejects coordinates past the limit", () => {
    const result = validateSavedProjectDetailed({
      ...base,
      nodes: [{ ...base.nodes[0], x: 100001 }],
    });
    expect(result.project).toBeNull();
    expect(result.errors[0]).toContain("100000");
  });

  it("rejects a repeated edge id", () => {
    const nodes = [
      base.nodes[0],
      {
        id: "n2",
        kind: "server",
        label: "App",
        x: 10,
        y: 0,
        data: { label: "App", kind: "server" },
      },
    ];
    const result = validateSavedProjectDetailed({
      ...base,
      nodes,
      edges: [
        { id: "e1", source: "n1", target: "n2", label: "a" },
        { id: "e1", source: "n1", target: "n2", label: "b" },
      ],
    });
    expect(result.project?.edges).toHaveLength(1);
    expect(result.droppedEdges).toBe(1);
  });

  it("warns about dropped nodes instead of hiding them", () => {
    const result = validateSavedProjectDetailed({
      ...base,
      nodes: [
        ...base.nodes,
        { id: "bad", kind: "teleporter", label: "Bad", x: 0, y: 0, data: {} },
      ],
    });
    expect(result.project?.nodes).toHaveLength(1);
    expect(result.droppedNodes).toBe(1);
    expect(result.warnings[0]).toContain("1 node");
  });

  it("migrates an old free-text capacity on load", () => {
    const result = validateSavedProjectDetailed({
      ...base,
      nodes: [
        {
          id: "n1",
          kind: "server",
          label: "App",
          x: 0,
          y: 0,
          data: { label: "App", kind: "server", capacity: "4 vCPU" },
        },
      ],
    });
    expect(result.project?.nodes[0].data.capacity).toEqual({
      value: 4,
      unit: "vCPU",
    });
  });

  it("keeps valid versions and drops bad ones", () => {
    const result = validateSavedProjectDetailed({
      ...base,
      versions: [
        {
          id: "v1",
          label: "First",
          createdAt: "2026-11-29T00:00:00.000Z",
          nodes: base.nodes,
          edges: [],
        },
        { id: "v2", label: "Broken" },
      ],
    });
    expect(result.project?.versions).toHaveLength(1);
    expect(result.project?.versions?.[0].label).toBe("First");
  });
});

describe("parseProjectFile caps", () => {
  it("rejects a file over the size limit with a plain error", () => {
    const big = " ".repeat(1024 * 1024 + 1);
    const result = parseProjectFile(big);
    expect("error" in result).toBe(true);
    if ("error" in result) expect(result.error).toContain("1024 KB");
  });

  it("rejects invalid JSON and non-design JSON", () => {
    expect(parseProjectFile("{nope")).toEqual({
      error: "That file is not valid JSON.",
    });
    const result = parseProjectFile(JSON.stringify({ id: "x" }));
    expect("error" in result).toBe(true);
  });
});
