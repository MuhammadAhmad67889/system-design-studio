import { describe, expect, it } from "vitest";
import { layoutLabNodes } from "./lab-layout";
import { LAB_NODE_HEIGHT, LAB_NODE_WIDTH } from "./lab-viewport";

function overlaps(
  a: { x: number; y: number },
  b: { x: number; y: number },
): boolean {
  return (
    a.x < b.x + LAB_NODE_WIDTH &&
    b.x < a.x + LAB_NODE_WIDTH &&
    a.y < b.y + LAB_NODE_HEIGHT &&
    b.y < a.y + LAB_NODE_HEIGHT
  );
}

describe("layoutLabNodes", () => {
  it("places a chain left to right with distinct positions", () => {
    const nodes = [
      { id: "users", x: 500, y: 400 },
      { id: "lb", x: 20, y: 20 },
      { id: "app", x: 900, y: 0 },
      { id: "db", x: 300, y: 300 },
    ];
    const edges = [
      { source: "users", target: "lb" },
      { source: "lb", target: "app" },
      { source: "app", target: "db" },
    ];
    const placed = layoutLabNodes(nodes, edges);
    expect(placed).toHaveLength(4);
    const byId = new Map(placed.map((node) => [node.id, node]));
    expect(byId.get("users")!.x).toBeLessThan(byId.get("lb")!.x);
    expect(byId.get("lb")!.x).toBeLessThan(byId.get("app")!.x);
    expect(byId.get("app")!.x).toBeLessThan(byId.get("db")!.x);
    // No two boxes overlap.
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(overlaps(placed[i], placed[j])).toBe(false);
      }
    }
  });

  it("places unconnected nodes without overlaps", () => {
    const nodes = [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 0, y: 0 },
      { id: "c", x: 0, y: 0 },
    ];
    const placed = layoutLabNodes(nodes, []);
    expect(new Set(placed.map((node) => `${node.x},${node.y}`)).size).toBe(3);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(overlaps(placed[i], placed[j])).toBe(false);
      }
    }
  });

  it("ignores edges that point at unknown nodes", () => {
    const placed = layoutLabNodes([{ id: "a", x: 0, y: 0 }], [
      { source: "a", target: "ghost" },
    ]);
    expect(placed).toHaveLength(1);
    expect(placed[0].id).toBe("a");
  });

  it("returns an empty list for an empty canvas", () => {
    expect(layoutLabNodes([], [])).toEqual([]);
  });
});
