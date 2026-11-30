import { describe, expect, it } from "vitest";
import { edgeLabelLines } from "@/lib/iso-node-svg";

describe("edgeLabelLines", () => {
  it("keeps a short label on one line when the gap is wide", () => {
    expect(edgeLabelLines("reads", 200)).toEqual(["reads"]);
    expect(edgeLabelLines("cache reads", 200)).toEqual(["cache reads"]);
  });

  it("wraps a long label to two short lines across a narrow gap", () => {
    // The l14 cases: "Product page" and "Same query every time"
    // used to sit as one long line across both node borders.
    expect(edgeLabelLines("Product page", 40)).toEqual([
      "Product",
      "page",
    ]);
    expect(edgeLabelLines("Same query every time", 40)).toEqual([
      "Same query",
      "every time",
    ]);
  });

  it("keeps the single line when two lines cannot hold the whole label", () => {
    // Dropping words would be worse than the crossing.
    expect(
      edgeLabelLines("Followers of the largest creators", 40),
    ).toEqual(["Followers of the largest creators"]);
  });

  it("never drops or reorders words", () => {
    for (const label of [
      "Product page",
      "Same query every time",
      "reads / writes",
      "cache reads",
    ]) {
      for (const gap of [20, 40, 80, 200]) {
        expect(edgeLabelLines(label, gap).join(" ")).toBe(label);
      }
    }
  });
});
