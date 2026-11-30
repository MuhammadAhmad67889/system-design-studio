"use client";

/*
 * DiagramCanvas renders one simulation step as an SVG diagram.
 *
 * Nodes are fixed-size boxes (150x100) placed on a 720x400 viewBox.
 * Edges run from the boundary of one node to the boundary of the next,
 * so the line never hides under a box. Active edges carry two
 * particles: a forward request particle and a return response
 * particle, plus a flowing dash class from globals.css.
 *
 * By default nodes draw as isometric slabs: a lightened top strip
 * and a darkened right strip inside the same 150x100 footprint, so
 * node centres and edge endpoints never move. Pass view="2d" for
 * the flat rectangle instead.
 *
 * The caption is rendered as visible text under the canvas: the
 * diagram is never the only place the information lives, so the
 * step is still understandable with motion or images off.
 */

import { useEffect, useRef, useState } from "react";
import type {
  DiagramConfig,
  DiagramEdge,
  DiagramNode,
} from "@/lib/types";
import {
  narrowStartViewBox,
  panViewBox,
  viewBoxAttr,
  ZOOM_STEP,
  zoomViewBox,
  type ViewBox,
} from "@/lib/diagram-view";
import {
  ISO_DIAGRAM_MUTED,
  ISO_DIAGRAM_TEXT,
  ISO_INK,
  ISO_MUTED,
  KIND_FILL,
  KIND_ICON,
  STATUS_FILL,
  STATUS_LABEL,
  edgeLabelLines,
  slabRightPoints,
  slabTopPoints,
  wrapText,
} from "@/lib/iso-node-svg";

const NODE_WIDTH = 150;
const NODE_HEIGHT = 100;
const HALF_WIDTH = NODE_WIDTH / 2;
const HALF_HEIGHT = NODE_HEIGHT / 2;

// How far the isometric slab shears, in viewBox units. The top and
// right strips are this deep, and the shear is the same amount, so
// both faces stay parallelograms inside the node footprint.
const SLAB_SHEAR = 12;
const SLAB_DEPTH = 12;

// Base travel time for one particle at speed 1; the speed prop
// divides it, so faster playback means faster particles.
const BASE_PARTICLE_DURATION_S = 2.4;

// Ink, muted and paper come from the theme tokens in globals.css,
// so the lines and labels drawn on the page background follow the
// light/dark theme. In the light theme these are exactly #242323,
// #756F65 and #FCF9F1, so the light look is unchanged; in the dark
// theme they become the light ink, muted and surface colours
// instead of dark-on-dark.
// Node text, icons and fills read the diagram tokens instead, so
// they adapt to the theme too: in the light theme the diagram text
// is the same dark ink as before, and in the dark theme it becomes
// light text on the deep dark fills.
const INK = ISO_INK;
const MUTED = ISO_MUTED;
const PAPER = "var(--surface)";
const DIAGRAM_TEXT = ISO_DIAGRAM_TEXT;
const DIAGRAM_MUTED = ISO_DIAGRAM_MUTED;
// Forward particles are amber, return particles cobalt.
const PARTICLE_FORWARD_FILL = "var(--amber)";
const PARTICLE_RETURN_FILL = "var(--accent)";
// The active-node highlight stays a leaf-family fill.
const ACTIVE_HIGHLIGHT_FILL = "var(--leaf)";

function nodeCenter(node: DiagramNode): { x: number; y: number } {
  return { x: node.x + HALF_WIDTH, y: node.y + HALF_HEIGHT };
}

/**
 * Point where a line leaving `from` towards `to` crosses the edge of
 * the `from` box, so the line starts at the box boundary, not its centre.
 */
function boundaryPoint(
  from: DiagramNode,
  to: DiagramNode,
): { x: number; y: number } {
  const start = nodeCenter(from);
  const end = nodeCenter(to);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const scaleX = dx === 0 ? Infinity : HALF_WIDTH / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : HALF_HEIGHT / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: start.x + dx * scale, y: start.y + dy * scale };
}

function edgeId(edge: DiagramEdge): string {
  return `${edge.from}->${edge.to}`;
}

/**
 * Midpoint of an edge, where its label sits (slightly above the line).
 * Edge labels are painted after the nodes (see below), so a label
 * wider than the gap between two boxes stays readable over the box
 * edges instead of hiding underneath them. The gap is returned too,
 * so the label can wrap to two short lines when one long line would
 * sit across both borders.
 */
function edgeLabelPosition(
  from: DiagramNode,
  to: DiagramNode,
): { x: number; y: number; gap: number } {
  const start = boundaryPoint(from, to);
  const end = boundaryPoint(to, from);
  return {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2 - 6,
    gap: Math.hypot(end.x - start.x, end.y - start.y),
  };
}

interface DiagramCanvasProps {
  diagram: DiagramConfig;
  playing: boolean;
  /** 'iso' draws each node as a slab; '2d' draws the flat rectangle. */
  view?: "2d" | "iso";
  /** Playback speed; particle travel time is 2.4 / speed seconds. */
  speed?: number;
}

export function DiagramCanvas({
  diagram,
  playing,
  view = "iso",
  speed = 1,
}: DiagramCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  // Zoom and pan live in the viewBox: shrinking it zooms in,
  // moving it pans. The full diagram is 720x400; the content
  // bounds for clamping are the same rectangle.
  const fullView: ViewBox = { x: 0, y: 0, w: 720, h: 400 };
  const [viewBox, setViewBox] = useState<ViewBox>(fullView);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  // On a phone the whole diagram cannot fit and stay readable, so
  // start zoomed in on the first node instead of a cropped
  // overview. Runs once, on mount: the wrapper's width is layout,
  // so it is only known in the browser, never during the server
  // render. Later steps keep whatever view the learner has panned
  // to; Reset view still shows the whole diagram.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const start = narrowStartViewBox({
      containerWidth: wrap.clientWidth,
      nodeCenters: diagram.nodes.map((node) => ({
        x: node.x + HALF_WIDTH,
        y: node.y + HALF_HEIGHT,
      })),
      fullView,
    });
    if (start) setViewBox(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The scroll wheel zooms around the pointer. React's wheel
  // handler is passive, so the native listener below owns it
  // and can prevent the page from scrolling while zooming.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      setViewBox((current) => {
        const scale = current.w / rect.width;
        const pointX = current.x + (event.clientX - rect.left) * scale;
        const pointY =
          current.y +
          (event.clientY - rect.top) * (current.h / rect.height);
        return zoomViewBox(
          current,
          event.deltaY > 0 ? 1 / ZOOM_STEP : ZOOM_STEP,
          pointX,
          pointY,
          fullView,
        );
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
    // The full view never changes, so the listener is attached once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomPercent = Math.round((fullView.w / viewBox.w) * 100);

  const zoomAtCentre = (factor: number) => {
    setViewBox((current) =>
      zoomViewBox(
        current,
        factor,
        current.x + current.w / 2,
        current.y + current.h / 2,
        fullView,
      ),
    );
  };

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { x: event.clientX, y: event.clientY };
    // Pointer capture keeps the drag on the diagram when the
    // pointer leaves it; not every environment offers it.
    if (typeof event.currentTarget.setPointerCapture === "function") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // A pointer that is no longer active cannot be captured;
        // the drag still works while the pointer stays over the svg.
      }
    }
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const last = dragRef.current;
    const svg = svgRef.current;
    if (!last || !svg) return;
    const rect = svg.getBoundingClientRect();
    // jsdom reports no layout size; fall back to the diagram's
    // minimum rendered width so a drag still pans in tests.
    const rectWidth = rect.width > 0 ? rect.width : 600;
    const rectHeight = rect.height > 0 ? rect.height : 400;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    dragRef.current = { x: event.clientX, y: event.clientY };
    setViewBox((current) =>
      panViewBox(
        current,
        (-dx * current.w) / rectWidth,
        (-dy * current.h) / rectHeight,
        fullView,
      ),
    );
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  // SVG SMIL animation has no CSS play state, so pause it directly
  // when playback stops or the user prefers reduced motion.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shouldPause = !playing || prefersReducedMotion;
    if (
      typeof svg.pauseAnimations === "function" &&
      typeof svg.unpauseAnimations === "function"
    ) {
      if (shouldPause) svg.pauseAnimations();
      else svg.unpauseAnimations();
    }
  }, [playing]);

  const nodesById = new Map(diagram.nodes.map((node) => [node.id, node]));
  const activeNodes = new Set(diagram.activeNodeIds ?? []);
  const activeEdges = new Set(diagram.activeEdgeIds ?? []);

  // A speed of zero or less would divide by zero, so fall back to 1.
  const safeSpeed = speed > 0 ? speed : 1;
  const particleDuration = BASE_PARTICLE_DURATION_S / safeSpeed;
  // Nodes that sit on an active edge count as active for the queue
  // marks below, even when they are not listed in activeNodeIds.
  const activeEdgeNodeIds = new Set<string>();
  for (const edge of diagram.edges) {
    if (activeEdges.has(edgeId(edge))) {
      activeEdgeNodeIds.add(edge.from);
      activeEdgeNodeIds.add(edge.to);
    }
  }

  return (
    <figure className="w-full">
      <div
        className="mb-2 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Diagram zoom"
      >
        <span className="font-display text-xs font-bold">Zoom</span>
        <button
          type="button"
          onClick={() => zoomAtCentre(1 / ZOOM_STEP)}
          aria-label="Zoom out"
          className="min-h-10 rounded-md border border-line px-2 py-1 text-sm"
        >
          −
        </button>
        <span className="min-w-12 text-center font-mono text-sm" aria-live="polite">
          {zoomPercent}%
        </span>
        <button
          type="button"
          onClick={() => zoomAtCentre(ZOOM_STEP)}
          aria-label="Zoom in"
          className="min-h-10 rounded-md border border-line px-2 py-1 text-sm"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setViewBox(fullView)}
          className="min-h-10 rounded-md border border-line px-2 py-1 text-sm"
        >
          Reset view
        </button>
        <span className="text-xs text-muted">
          Drag to pan · zoom with +/− or scroll.
        </span>
      </div>
      <div ref={wrapRef} className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={viewBoxAttr(viewBox)}
          role="img"
          aria-label={diagram.caption}
          data-testid="lesson-diagram"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ touchAction: "none", cursor: "grab" }}
          className="block h-auto w-full rounded-lg border border-line bg-raised"
        >
          <defs>
            <marker
              id="sim-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill={INK} />
            </marker>
          </defs>

          {diagram.edges.map((edge) => {
            const from = nodesById.get(edge.from);
            const to = nodesById.get(edge.to);
            if (!from || !to) return null;
            const isActive = activeEdges.has(edgeId(edge));
            const start = boundaryPoint(from, to);
            const end = boundaryPoint(to, from);
            const fromCenter = nodeCenter(from);
            const toCenter = nodeCenter(to);
            // An edge out of a failed node reads as dead unless it is
            // the active edge in this step.
            const isDimmed =
              !isActive && (from.status ?? "healthy") === "failed";
            return (
              <g key={edgeId(edge)} opacity={isDimmed ? 0.35 : undefined}>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={INK}
                  strokeWidth={isActive ? 2 : 1.5}
                  markerEnd="url(#sim-arrow)"
                  className={isActive ? "sim-flow-line" : undefined}
                />
                {isActive ? (
                  <>
                    <circle
                      r="5"
                      fill={PARTICLE_FORWARD_FILL}
                      data-testid="sim-particle"
                    >
                      <animateMotion
                        dur={`${particleDuration}s`}
                        repeatCount="indefinite"
                        path={`M ${fromCenter.x} ${fromCenter.y} L ${toCenter.x} ${toCenter.y}`}
                      />
                    </circle>
                    <circle
                      r="5"
                      fill={PARTICLE_RETURN_FILL}
                      data-testid="sim-particle-return"
                    >
                      <animateMotion
                        dur={`${particleDuration}s`}
                        begin={`-${particleDuration / 2}s`}
                        repeatCount="indefinite"
                        path={`M ${toCenter.x} ${toCenter.y} L ${fromCenter.x} ${fromCenter.y}`}
                      />
                    </circle>
                  </>
                ) : null}
              </g>
            );
          })}

          {diagram.nodes.map((node) => {
            const isActive = activeNodes.has(node.id);
            const status = node.status ?? "healthy";
            const Icon = KIND_ICON[node.kind];
            const showStatusText = status === "failed" || status === "degraded";
            // Degraded and failed nodes get a pulsing ring around the
            // status dot; .sim-pulse pauses it under reduced motion
            // and while playback is paused (see globals.css).
            const showHealthRing = status === "failed" || status === "degraded";
            // Queue marks show whether the queue is active in this
            // step, not a measured depth — the data carries no depth.
            const queueActive =
              node.kind === "queue" &&
              (isActive || activeEdgeNodeIds.has(node.id));
            const queueMarkCount = node.kind === "queue" ? (queueActive ? 3 : 1) : 0;
            const queueMarkHeight = 5;
            const queueMarkGap = 2;
            const queueMarksTop =
              node.y +
              93 -
              (queueMarkCount * (queueMarkHeight + queueMarkGap) -
                queueMarkGap);
            // Label and sublabel share the area below the icon row
            // (y+30 to y+100) and are centred in it as one block.
            const labelLines = wrapText(node.label, 14, true, NODE_WIDTH - 16);
            const subLines = node.sublabel
              ? wrapText(node.sublabel, 12, false, NODE_WIDTH - 16)
              : [];
            const blockHeight =
              labelLines.length * 17 +
              (subLines.length ? 4 + subLines.length * 15 : 0);
            const textTop = 30 + (70 - blockHeight) / 2;
            const centerX = node.x + NODE_WIDTH / 2;
            return (
              <g key={node.id}>
                {isActive ? (
                  <rect
                    x={node.x - 4}
                    y={node.y - 4}
                    width={NODE_WIDTH + 8}
                    height={NODE_HEIGHT + 8}
                    rx="12"
                    fill={ACTIVE_HIGHLIGHT_FILL}
                    opacity="0.5"
                  />
                ) : null}
                <rect
                  x={node.x}
                  y={node.y}
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx="10"
                  fill={KIND_FILL[node.kind]}
                  stroke={INK}
                  strokeWidth={isActive ? 3 : 1.5}
                />
                {view === "iso" ? (
                  <>
                    <polygon
                      points={slabTopPoints(node.x, node.y, NODE_WIDTH, SLAB_SHEAR, SLAB_DEPTH)}
                      fill="#ffffff"
                      fillOpacity="0.25"
                      data-testid="slab-top"
                    />
                    <polygon
                      points={slabRightPoints(node.x, node.y, NODE_WIDTH, NODE_HEIGHT, SLAB_SHEAR, SLAB_DEPTH)}
                      fill="#000000"
                      fillOpacity="0.18"
                      data-testid="slab-side"
                    />
                  </>
                ) : null}
                <g transform={`translate(${node.x + 9} ${node.y + 9})`}>
                  <Icon size={16} color={DIAGRAM_TEXT} aria-hidden="true" />
                </g>
                {labelLines.map((line, i) => (
                  <text
                    key={`label-${i}`}
                    x={centerX}
                    y={node.y + textTop + 11 + i * 17}
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="700"
                    fill={DIAGRAM_TEXT}
                  >
                    {line}
                  </text>
                ))}
                {subLines.map((line, j) => (
                  <text
                    key={`sub-${j}`}
                    x={centerX}
                    y={
                      node.y + textTop + labelLines.length * 17 + 4 + 9 + j * 15
                    }
                    textAnchor="middle"
                    fontSize="12"
                    fill={DIAGRAM_MUTED}
                    opacity="0.75"
                  >
                    {line}
                  </text>
                ))}
                {/*
                  The status dot, ring and text sit low and left of
                  the top-right corner on purpose: the isometric
                  slab's top face is a 12px strip across the top of
                  the box, and at the old position (dot at 139,17)
                  the pulse ring crossed its diagonal edge.
                */}
                <circle
                  cx={node.x + 136}
                  cy={node.y + 22}
                  r="4.5"
                  fill={STATUS_FILL[status]}
                  stroke={DIAGRAM_TEXT}
                  strokeWidth="1"
                />
                {showHealthRing ? (
                  <circle
                    cx={node.x + 136}
                    cy={node.y + 22}
                    r="9"
                    fill="none"
                    stroke={STATUS_FILL[status]}
                    strokeWidth="1.5"
                    className="sim-pulse"
                    data-testid="health-ring"
                  />
                ) : null}
                {showStatusText ? (
                  <text
                    x={node.x + 124}
                    y={node.y + 25}
                    textAnchor="end"
                    fontSize="9"
                    fontWeight="700"
                    fill={DIAGRAM_TEXT}
                  >
                    {STATUS_LABEL[status]}
                  </text>
                ) : null}
                {node.note ? (
                  <text
                    x={node.x + 140}
                    y={node.y + 93}
                    fontSize="9"
                    textAnchor="end"
                    fill={DIAGRAM_MUTED}
                    opacity="0.75"
                  >
                    {node.note}
                  </text>
                ) : null}
                {Array.from({ length: queueMarkCount }, (_, i) => (
                  <rect
                    key={`queue-mark-${i}`}
                    x={node.x + 10}
                    y={
                      queueMarksTop +
                      i * (queueMarkHeight + queueMarkGap)
                    }
                    width="16"
                    height={queueMarkHeight}
                    rx="2"
                    fill={DIAGRAM_TEXT}
                    opacity="0.6"
                    data-testid="queue-mark"
                  />
                ))}
              </g>
            );
          })}

          {/* Edge labels paint last, over the node boxes. A label wider
 than the gap between two boxes would otherwise hide under
 them; on top, the paper halo keeps it readable where it
 crosses a box edge. */}
          {diagram.edges.map((edge) => {
            if (!edge.label) return null;
            const from = nodesById.get(edge.from);
            const to = nodesById.get(edge.to);
            if (!from || !to) return null;
            const { x, y, gap } = edgeLabelPosition(from, to);
            const lines = edgeLabelLines(edge.label, gap);
            return (
              <g key={`label-${edgeId(edge)}`}>
                {lines.map((line, i) => (
                  <text
                    key={`line-${i}`}
                    x={x}
                    y={y + i * 14}
                    textAnchor="middle"
                    fontSize="11"
                    fill={MUTED}
                    stroke={PAPER}
                    strokeWidth="4"
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="mt-2 text-sm text-muted">
        {diagram.caption}
      </figcaption>
    </figure>
  );
}
