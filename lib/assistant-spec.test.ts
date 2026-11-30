import { describe, expect, it } from "vitest";
import { validateGeneratedSpec, specToProject } from "@/lib/assistant-spec";
import type { GeneratedSpec } from "@/lib/assistant-spec";

function goodSpec(): GeneratedSpec {
  return {
    name: "Test design",
    summary: "A small test design.",
    nodes: [
      { id: "users", kind: "client", label: "Users", x: 0, y: 0 },
      { id: "lb", kind: "lb", label: "Load Balancer", x: 100, y: 0 },
      { id: "db", kind: "postgres", label: "Database", x: 200, y: 0 },
    ],
    edges: [
      { id: "e1", source: "users", target: "lb", kind: "request" },
      { id: "e2", source: "lb", target: "db", kind: "request" },
    ],
  };
}

describe("validateGeneratedSpec", () => {
  it("accepts a well-formed spec", () => {
    expect(validateGeneratedSpec(goodSpec())).toEqual({ valid: true, errors: [] });
  });

  it("rejects a non-object", () => {
    expect(validateGeneratedSpec("nope").valid).toBe(false);
  });

  it("rejects duplicate node ids", () => {
    const spec = goodSpec();
    spec.nodes.push({ id: "lb", kind: "server", label: "Again", x: 0, y: 0 });
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("Duplicate node id"))).toBe(true);
  });

  it("rejects an unknown node kind", () => {
    const spec = goodSpec();
    (spec.nodes[0] as { kind: unknown }).kind = "teleporter";
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("unknown kind"))).toBe(true);
  });

  it("rejects an edge to a node that does not exist", () => {
    const spec = goodSpec();
    spec.edges.push({ id: "e3", source: "lb", target: "ghost", kind: "request" });
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("unknown node"))).toBe(true);
  });

  it("rejects a self-loop", () => {
    const spec = goodSpec();
    spec.edges.push({ id: "e3", source: "lb", target: "lb", kind: "request" });
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("itself"))).toBe(true);
  });

  it("rejects a duplicate connection", () => {
    const spec = goodSpec();
    spec.edges.push({ id: "e3", source: "users", target: "lb", kind: "request" });
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("Duplicate connection"))).toBe(true);
  });

  it("rejects a spec over the node cap", () => {
    const spec = goodSpec();
    for (let i = 0; i < 201; i++) {
      spec.nodes.push({ id: `n${i}`, kind: "server", label: `Server ${i}`, x: i, y: 0 });
    }
    const result = validateGeneratedSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.includes("200 node limit"))).toBe(true);
  });

  it("rejects an empty node list and a missing name", () => {
    const result = validateGeneratedSpec({ name: "", summary: "x", nodes: [], edges: [] });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("specToProject", () => {
  it("turns a valid spec into a stored project", () => {
    const project = specToProject(goodSpec());
    expect(project.nodes).toHaveLength(3);
    expect(project.edges).toHaveLength(2);
    expect(project.nodes[0].data.kind).toBe("client");
  });
});
