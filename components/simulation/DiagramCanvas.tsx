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

import { useEffect, useRef } from "react";
import type {
  DiagramConfig,
  DiagramEdge,
  DiagramNode,
} from "@/lib/types";
import {
  ISO_DIAGRAM_MUTED,
  ISO_DIAGRAM_TEXT,
  ISO_INK,
  ISO_MUTED,
  KIND_FILL,
  KIND_ICON,
  STATUS_FILL,
  STATUS_LABEL,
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
 * edges instead of hiding underneath them.
 */
function edgeLabelPosition(
  from: DiagramNode,
  to: DiagramNode,
): { x: number; y: number } {
  const start = boundaryPoint(from, to);
  const end = boundaryPoint(to, from);
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 6 };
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
      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox="0 0 720 400"
          role="img"
          aria-label={diagram.caption}
          className="block h-auto w-full min-w-[600px] rounded-lg border border-line bg-raised"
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
                <circle
                  cx={node.x + 139}
                  cy={node.y + 17}
                  r="4.5"
                  fill={STATUS_FILL[status]}
                  stroke={DIAGRAM_TEXT}
                  strokeWidth="1"
                />
                {showHealthRing ? (
                  <circle
                    cx={node.x + 139}
                    cy={node.y + 17}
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
                    x={node.x + 129}
                    y={node.y + 20}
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
            const { x, y } = edgeLabelPosition(from, to);
            return (
              <text
                key={`label-${edgeId(edge)}`}
                x={x}
                y={y}
                textAnchor="middle"
                fontSize="11"
                fill={MUTED}
                stroke={PAPER}
                strokeWidth="4"
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {edge.label}
              </text>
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
