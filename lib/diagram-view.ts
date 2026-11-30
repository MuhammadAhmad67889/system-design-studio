/*
 * Diagram view math: zoom, pan, fit, and focus, as pure functions
 * over an SVG viewBox. Both the lesson diagrams and the Playground
 * diagram share these — the viewBox is the zoom: shrinking it
 * zooms in, moving it pans, and the diagram content never moves.
 *
 * The viewBox is clamped so the learner can never zoom out past
 * the whole diagram or zoom in past a readable minimum, and never
 * pan so far that the diagram leaves the viewport entirely.
 */

/** An SVG viewBox: the rectangle of diagram space on screen. */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Smallest width a viewBox may shrink to (the closest zoom). */
export const MIN_VIEWBOX_WIDTH = 120;

/** How much one zoom step multiplies the viewBox by (below 1 zooms in). */
export const ZOOM_STEP = 0.8;

/** The full diagram, with a small margin around the content. */
export function fitViewBox(
  contentWidth: number,
  contentHeight: number,
  padding = 10,
): ViewBox {
  return {
    x: -padding,
    y: -padding,
    w: contentWidth + padding * 2,
    h: contentHeight + padding * 2,
  };
}

/**
 * Zoom the viewBox by a factor around a point (in viewBox units).
 * A factor below 1 zooms in. The point stays under the cursor.
 * The result is clamped to the content bounds and the zoom limits.
 */
export function zoomViewBox(
  box: ViewBox,
  factor: number,
  centerX: number,
  centerY: number,
  content: ViewBox,
): ViewBox {
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const maxW = content.w;
  const newW = Math.min(maxW, Math.max(MIN_VIEWBOX_WIDTH, box.w * safeFactor));
  const newH = (box.h * newW) / box.w;
  const scale = newW / box.w;
  const newX = centerX - (centerX - box.x) * scale;
  const newY = centerY - (centerY - box.y) * scale;
  return clampViewBox({ x: newX, y: newY, w: newW, h: newH }, content);
}

/** Move the viewBox by a delta (in viewBox units), clamped to the content. */
export function panViewBox(
  box: ViewBox,
  dx: number,
  dy: number,
  content: ViewBox,
): ViewBox {
  return clampViewBox({ x: box.x + dx, y: box.y + dy, w: box.w, h: box.h }, content);
}

/**
 * Centre the viewBox on a point (a node's centre) at a chosen
 * width, keeping the aspect ratio of the current view. The result
 * is clamped so the view never leaves the content.
 */
export function focusViewBox(
  box: ViewBox,
  centerX: number,
  centerY: number,
  focusWidth: number,
  content: ViewBox,
): ViewBox {
  const newW = Math.min(content.w, Math.max(MIN_VIEWBOX_WIDTH, focusWidth));
  const newH = (box.h * newW) / box.w;
  return clampViewBox(
    { x: centerX - newW / 2, y: centerY - newH / 2, w: newW, h: newH },
    content,
  );
}

/** A canvas at least this wide fits the whole diagram, so it starts fitted. */
export const NARROW_CANVAS_MAX_WIDTH = 640;

/**
 * The starting view for a diagram on a narrow canvas (a phone):
 * centre on the first node — leftmost, topmost on a tie, the start
 * of the path — at the canvas's own width, so labels render at
 * full size and the learner pans to the rest. Returns null on a
 * wide canvas or with no usable width, where the caller keeps the
 * fitted view. Same rule as the lab canvases (see lib/lab-viewport):
 * legibility first, overview one tap away (Fit / Reset view).
 */
export function narrowStartViewBox(args: {
  containerWidth: number;
  nodeCenters: { x: number; y: number }[];
  fullView: ViewBox;
}): ViewBox | null {
  const { containerWidth, nodeCenters, fullView } = args;
  if (
    containerWidth <= 0 ||
    containerWidth >= NARROW_CANVAS_MAX_WIDTH ||
    nodeCenters.length === 0
  ) {
    return null;
  }
  const first = nodeCenters.reduce((best, node) =>
    node.x < best.x || (node.x === best.x && node.y < best.y) ? node : best,
  );
  return focusViewBox(fullView, first.x, first.y, containerWidth, fullView);
}

/**
 * Keep a viewBox inside the content: the width never exceeds the
 * content, and the view never wanders so far that the content is
 * out of sight. When the view is narrower than the content it may
 * sit anywhere over it; when it is as wide as the content it is
 * pinned to the content's own rectangle.
 */
export function clampViewBox(box: ViewBox, content: ViewBox): ViewBox {
  const w = Math.min(content.w, Math.max(MIN_VIEWBOX_WIDTH, box.w));
  const h = (box.h * w) / box.w;
  const maxX = content.x + content.w - w;
  const maxY = content.y + content.h - h;
  const x =
    maxX <= content.x
      ? content.x
      : Math.min(Math.max(box.x, content.x - w / 2), maxX + w / 2);
  const y =
    maxY <= content.y
      ? content.y
      : Math.min(Math.max(box.y, content.y - h / 2), maxY + h / 2);
  return { x, y, w, h };
}

/** The viewBox as an SVG attribute value. */
export function viewBoxAttr(box: ViewBox): string {
  return `${box.x} ${box.y} ${box.w} ${box.h}`;
}
