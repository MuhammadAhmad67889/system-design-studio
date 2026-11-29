import { describe, expect, it } from "vitest";
import {
  flowToSvgInput,
  parseProjectFile,
  projectFilename,
  serializeLabSvg,
  serializeProjectJson,
} from "./lab-export";
import { flowToProject, projectToFlow } from "./lab-flow";

const project = {
  id: "p1",
  name: "My Design",
  updatedAt: "2026-11-29T00:00:00.000Z",
  nodes: [
    {
      id: "node-users",
      kind: "client" as const,
      label: "Users",
      x: 40,
      y: 160,
      data: { label: "Users", kind: "client" as const, status: "healthy" as const },
    },
    {
      id: "node-app",
      kind: "server" as const,
      label: "App Server",
      x: 280,
      y: 160,
      data: { label: "App Server", kind: "server" as const, status: "healthy" as const },
    },
  ],
  edges: [
    {
      id: "e1",
      source: "node-users",
      target: "node-app",
      label: "requests",
      kind: "async" as const,
    },
  ],
};

describe("projectFilename", () => {
  it("slugs the project name and keeps the extension", () => {
    expect(projectFilename("My Design v2", "json")).toBe("my-design-v2.json");
    expect(projectFilename("  Spaces  ", "svg")).toBe("spaces.svg");
    expect(projectFilename("!!!", "png")).toBe("design.png");
  });
});

describe("JSON import/export round-trip", () => {
  it("exports and re-imports the same project, edge kind included", () => {
    const text = serializeProjectJson(project);
    const result = parseProjectFile(text);
    expect("project" in result).toBe(true);
    if (!("project" in result)) return;
    expect(result.project).toEqual(project);
    expect(result.project.edges[0].kind).toBe("async");
  });

  it("round-trips through the flow, keeping the edge kind", () => {
    const flow = projectToFlow(project);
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

  it("reports invalid JSON as a plain error, not a throw", () => {
    const result = parseProjectFile("{not json");
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(typeof result.error).toBe("string");
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it("reports a well-formed but wrong-shape file as a plain error", () => {
    const result = parseProjectFile(JSON.stringify({ id: 7, name: "Bad" }));
    expect("error" in result).toBe(true);
  });

  it("defaults an old save's missing edge kind to request", () => {
    const oldSave = {
      ...project,
      edges: [{ id: "e1", source: "node-users", target: "node-app" }],
    };
    const result = parseProjectFile(serializeProjectJson(oldSave));
    expect("project" in result).toBe(true);
    if (!("project" in result)) return;
    expect(result.project.edges[0].kind).toBe("request");
  });
});

describe("serializeLabSvg", () => {
  const input = flowToSvgInput(projectToFlow(project));

  it("draws real node boxes, not just arrows", () => {
    const svg = serializeLabSvg(input);
    expect(svg.startsWith("<svg")).toBe(true);
    // Two node boxes with the kind fill, plus the background rect.
    expect(svg.match(/<rect/g)?.length).toBeGreaterThanOrEqual(3);
    expect(svg).toContain('fill="#c8dcef"');
    expect(svg).toContain("Users");
    expect(svg).toContain("App Server");
  });

  it("draws edges as lines with arrows and labels", () => {
    const svg = serializeLabSvg(input);
    expect(svg).toContain("<line");
    expect(svg).toContain('marker-end="url(#lab-arrow)"');
    expect(svg).toContain("requests");
  });

  it("draws the isometric slab in iso view and not in 2d view", () => {
    expect(serializeLabSvg({ ...input, view: "iso" })).toContain("<polygon");
    expect(serializeLabSvg({ ...input, view: "2d" })).not.toContain("<polygon");
  });

  it("escapes labels so a stray < cannot break the file", () => {
    const svg = serializeLabSvg({
      nodes: [
        { id: "a", x: 0, y: 0, label: "A <b> & co", kind: "server" },
      ],
      edges: [],
    });
    expect(svg).toContain("A &lt;b&gt; &amp; co");
    expect(svg).not.toContain("<b>");
  });

  it("skips edges whose endpoints are missing", () => {
    const svg = serializeLabSvg({
      nodes: [{ id: "a", x: 0, y: 0, label: "A", kind: "server" }],
      edges: [{ id: "e1", source: "a", target: "ghost" }],
    });
    expect(svg).not.toContain("<line");
  });
});
