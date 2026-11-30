import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import LabPalette, { findPaletteItem, lookUpNode } from "./LabPalette";
import { PALETTE_GROUPS } from "@/lib/palette-data";
import { KIND_FILL, KIND_FILL_HEX, KIND_ICON } from "@/lib/iso-node-svg";
import { NODE_KINDS, flowToProject, projectToFlow } from "@/lib/lab-flow";
import {
  flowToSvgInput,
  parseProjectFile,
  serializeLabSvg,
  serializeProjectJson,
} from "@/lib/lab-export";

describe("LabPalette", () => {
  // No global test setup in this repo, so unmount after each test.
  afterEach(cleanup);

  it("keeps the palette scrollable on desktop instead of stretching the canvas row", () => {
    // The 62-item palette is taller than the canvas; without its own
    // scroll cap it stretches the whole row and the fit-view pushes
    // the nodes far below the fold on load.
    const { container } = render(<LabPalette onAddNode={() => {}} />);
    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();
    expect(aside?.className).toContain("lg:max-h-dvh");
    expect(aside?.className).toContain("lg:overflow-y-auto");
    // The list starts folded on small screens, so the canvas is
    // visible on load instead of sitting below 62 palette cards.
    const toggle = container.querySelector("button[aria-expanded]");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(toggle?.textContent).toContain("Show");
  });

  it("covers every named component kind with its own kind value", () => {
    const kinds = new Set<string>();
    for (const group of PALETTE_GROUPS) {
      for (const item of group.items) {
        kinds.add(item.kind);
        expect(NODE_KINDS).toContain(item.kind);
      }
    }
    // Every kind the app knows is addable from the palette, except
    // `user`: that kind exists only for people drawn in lesson
    // simulations, and the lab's Users role is the `client` kind.
    for (const kind of NODE_KINDS) {
      if (kind === "user") continue;
      expect(kinds.has(kind), `kind ${kind} has no palette item`).toBe(true);
    }
  });

  it("gives every item a unique id and a structured capacity or none", () => {
    const ids = new Set<string>();
    for (const group of PALETTE_GROUPS) {
      for (const item of group.items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        if (item.capacity) {
          expect(typeof item.capacity.value).toBe("number");
          expect(item.capacity.value).toBeGreaterThan(0);
        }
      }
    }
    expect(ids.size).toBeGreaterThanOrEqual(52);
  });

  it("renders every kind distinctly: its own icon, fill and label", () => {
    for (const kind of NODE_KINDS) {
      expect(KIND_ICON[kind]).toBeDefined();
      expect(KIND_FILL[kind]).toBeDefined();
      expect(KIND_FILL_HEX[kind]).toMatch(/^#[0-9a-f]{6}$/);
      // The fallback look for a renamed node still resolves: an
      // icon, a tint and a category for every kind.
      const look = lookUpNode("No such label", kind);
      expect(look.icon).toBeDefined();
      expect(look.tint.length).toBeGreaterThan(0);
      expect(look.category.length).toBeGreaterThan(0);
    }
    // Two items that used to share a kind no longer do: the auth
    // service and the logging service are different kinds.
    expect(findPaletteItem("auth-service")?.kind).toBe("auth-service");
    expect(findPaletteItem("logging")?.kind).toBe("logging");
    expect(findPaletteItem("auth-service")?.kind).not.toBe(
      findPaletteItem("logging")?.kind,
    );
  });

  it("round-trips a new-kind node through save, load and SVG export", () => {
    const item = findPaletteItem("reverse-proxy");
    expect(item).toBeDefined();
    const flowNodes = [
      {
        id: "node-1",
        type: "lab" as const,
        position: { x: 0, y: 0 },
        data: {
          label: item?.label ?? "",
          kind: item?.kind ?? "reverse-proxy",
          description: item?.description,
          capacity: item?.capacity,
          status: "healthy" as const,
        },
      },
      {
        id: "node-2",
        type: "lab" as const,
        position: { x: 240, y: 0 },
        data: {
          label: "PostgreSQL",
          kind: "postgres" as const,
          description: "Stores data.",
          capacity: { value: 500, unit: "GB" as const },
          status: "healthy" as const,
        },
      },
    ];
    const flowEdges = [
      {
        id: "e1",
        source: "node-1",
        target: "node-2",
        label: "forwards",
        data: { kind: "request" as const },
      },
    ];
    const project = flowToProject({
      id: "p1",
      name: "Test",
      updatedAt: "2026-11-29T00:00:00.000Z",
      nodes: flowNodes,
      edges: flowEdges,
    });
    const parsed = parseProjectFile(serializeProjectJson(project));
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.project.nodes.map((node) => node.kind)).toEqual([
      "reverse-proxy",
      "postgres",
    ]);
    const loaded = projectToFlow(parsed.project);
    expect(loaded.nodes).toHaveLength(2);
    expect(loaded.nodes[0].data.capacity).toEqual({
      value: 20000,
      unit: "req/s",
    });
    const svg = serializeLabSvg(flowToSvgInput({ nodes: loaded.nodes, edges: loaded.edges }));
    expect(svg).toContain("Reverse Proxy");
    expect(svg).toContain("PostgreSQL");
  });
});
