import { describe, expect, it } from "vitest";
import { findFreeSpot, layoutLabNodes } from "./lab-layout";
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

describe("findFreeSpot", () => {
  // The starter canvas: Users (40,160), Load Balancer (280,160),
  // App Server (520,160), SQL Database (780,70), Cache (780,250).
  const starter = [
    { x: 40, y: 160 },
    { x: 280, y: 160 },
    { x: 520, y: 160 },
    { x: 780, y: 70 },
    { x: 780, y: 250 },
  ];

  it("returns the first grid cell on an empty canvas", () => {
    expect(findFreeSpot([])).toEqual({ x: 40, y: 40 });
  });

  it("never lands on top of the starter nodes", () => {
    const spot = findFreeSpot(starter);
    for (const node of starter) {
      expect(overlaps(spot, node)).toBe(false);
    }
    // The old default (180, 180) sat on the Load Balancer; the new
    // spot must not be it.
    expect(spot).not.toEqual({ x: 180, y: 180 });
  });

  it("fills the next free cell when the first row is taken", () => {
    const taken = [
      { x: 40, y: 40 },
      { x: 280, y: 40 },
      { x: 520, y: 40 },
    ];
    expect(findFreeSpot(taken)).toEqual({ x: 760, y: 40 });
  });

  it("goes below the lowest node when the grid is full", () => {
    const full: { x: number; y: number }[] = [];
    for (let row = 0; row < 6; row += 1) {
      for (let column = 0; column < 6; column += 1) {
        full.push({ x: 40 + column * 240, y: 40 + row * 120 });
      }
    }
    const spot = findFreeSpot(full);
    expect(spot.y).toBeGreaterThan(40 + 5 * 120);
    for (const node of full) {
      expect(overlaps(spot, node)).toBe(false);
    }
  });
});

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
