import { describe, expect, it } from "vitest";
import {
  clampViewBox,
  fitViewBox,
  focusViewBox,
  MIN_VIEWBOX_WIDTH,
  NARROW_CANVAS_MAX_WIDTH,
  narrowStartViewBox,
  panViewBox,
  viewBoxAttr,
  zoomViewBox,
  type ViewBox,
} from "@/lib/diagram-view";

const CONTENT: ViewBox = { x: 0, y: 0, w: 720, h: 400 };

describe("fitViewBox", () => {
  it("frames the whole content with padding", () => {
    expect(fitViewBox(720, 400)).toEqual({ x: -10, y: -10, w: 740, h: 420 });
  });
});

describe("zoomViewBox", () => {
  it("shrinks the view around the zoom point (zoom in)", () => {
    const zoomed = zoomViewBox(CONTENT, 0.5, 360, 200, CONTENT);
    expect(zoomed.w).toBeCloseTo(360);
    // The zoom point stays where it was: centre stays centred.
    expect(zoomed.x + zoomed.w / 2).toBeCloseTo(360);
    expect(zoomed.y + zoomed.h / 2).toBeCloseTo(200);
  });

  it("never zooms out past the whole content", () => {
    const zoomed = zoomViewBox(CONTENT, 3, 360, 200, CONTENT);
    expect(zoomed.w).toBe(720);
    expect(zoomed.x).toBe(0);
  });

  it("never zooms in past the minimum width", () => {
    let box = CONTENT;
    for (let i = 0; i < 10; i += 1) {
      box = zoomViewBox(box, 0.5, 360, 200, CONTENT);
    }
    expect(box.w).toBeGreaterThanOrEqual(MIN_VIEWBOX_WIDTH);
  });

  it("keeps the aspect ratio", () => {
    const zoomed = zoomViewBox(CONTENT, 0.5, 100, 100, CONTENT);
    expect(zoomed.h / zoomed.w).toBeCloseTo(400 / 720);
  });
});

describe("panViewBox", () => {
  it("moves the view by the delta", () => {
    const zoomed = zoomViewBox(CONTENT, 0.5, 360, 200, CONTENT);
    const panned = panViewBox(zoomed, 50, -20, CONTENT);
    expect(panned.x).toBeCloseTo(zoomed.x + 50);
    expect(panned.y).toBeCloseTo(zoomed.y - 20);
    expect(panned.w).toBe(zoomed.w);
  });

  it("never pans the content fully out of view", () => {
    const zoomed = zoomViewBox(CONTENT, 0.5, 360, 200, CONTENT);
    const panned = panViewBox(zoomed, 10000, 10000, CONTENT);
    // Some content is still on screen: the view overlaps it.
    expect(panned.x).toBeLessThan(CONTENT.w);
    expect(panned.y).toBeLessThan(CONTENT.h);
    expect(panned.x + panned.w).toBeGreaterThan(0);
    expect(panned.y + panned.h).toBeGreaterThan(0);
  });
});

describe("focusViewBox", () => {
  it("centres the node in the view", () => {
    const focused = focusViewBox(CONTENT, 625, 80, 300, CONTENT);
    expect(focused.x + focused.w / 2).toBeCloseTo(625);
    expect(focused.y + focused.h / 2).toBeCloseTo(80);
    expect(focused.w).toBeCloseTo(300);
  });

  it("clamps the focus at the content edge instead of going past it", () => {
    const focused = focusViewBox(CONTENT, 10, 30, 300, CONTENT);
    expect(focused.x).toBeGreaterThanOrEqual(-focused.w / 2);
    expect(focused.x + focused.w).toBeGreaterThan(0);
  });

  it("never focuses wider than the content", () => {
    const focused = focusViewBox(CONTENT, 360, 200, 5000, CONTENT);
    expect(focused.w).toBe(720);
  });
});

describe("narrowStartViewBox", () => {
  const centres = [
    { x: 95, y: 200 },
    { x: 355, y: 200 },
    { x: 595, y: 200 },
  ];

  it("centres on the first node at the canvas width on a phone", () => {
    const start = narrowStartViewBox({
      containerWidth: 324,
      nodeCenters: centres,
      fullView: CONTENT,
    });
    expect(start).not.toBeNull();
    // Labels render at full size: viewBox width equals the canvas width.
    expect(start!.w).toBeCloseTo(324);
    // The first node's centre sits in the middle of the view.
    expect(start!.x + start!.w / 2).toBeCloseTo(95);
    expect(start!.y + start!.h / 2).toBeCloseTo(200);
  });

  it("keeps the fitted view on a wide canvas", () => {
    expect(
      narrowStartViewBox({
        containerWidth: NARROW_CANVAS_MAX_WIDTH,
        nodeCenters: centres,
        fullView: CONTENT,
      }),
    ).toBeNull();
    expect(
      narrowStartViewBox({
        containerWidth: 1280,
        nodeCenters: centres,
        fullView: CONTENT,
      }),
    ).toBeNull();
  });

  it("keeps the fitted view with no usable width or no nodes", () => {
    expect(
      narrowStartViewBox({
        containerWidth: 0,
        nodeCenters: centres,
        fullView: CONTENT,
      }),
    ).toBeNull();
    expect(
      narrowStartViewBox({
        containerWidth: 324,
        nodeCenters: [],
        fullView: CONTENT,
      }),
    ).toBeNull();
  });

  it("picks the leftmost node, topmost on a tie", () => {
    const start = narrowStartViewBox({
      containerWidth: 324,
      nodeCenters: [
        { x: 355, y: 100 },
        { x: 95, y: 200 },
        { x: 95, y: 100 },
      ],
      fullView: CONTENT,
    });
    expect(start).not.toBeNull();
    expect(start!.x + start!.w / 2).toBeCloseTo(95);
    expect(start!.y + start!.h / 2).toBeCloseTo(100);
  });
});

describe("viewBoxAttr", () => {
  it("renders the four numbers in order", () => {
    expect(viewBoxAttr({ x: 10, y: 20, w: 300, h: 150 })).toBe("10 20 300 150");
  });
});

describe("clampViewBox", () => {
  it("pins a full-size view to the content", () => {
    expect(clampViewBox({ x: 50, y: 40, w: 720, h: 400 }, CONTENT)).toEqual({
      x: 0,
      y: 0,
      w: 720,
      h: 400,
    });
  });
});
