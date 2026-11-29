/*
 * PlaygroundDiagram draws the live system as an SVG diagram.
 *
 * It reuses the shared isometric node drawing from
 * `lib/iso-node-svg` (fills, icons, status colours, slab faces,
 * text wrap) instead of copying that renderer. DiagramCanvas was
 * not reused: its queue marks are a fixed 3-or-1 and it forces a
 * 600px minimum width, while this view needs queue marks that grow
 * with the measured queue depth and must shrink to a 390px phone.
 *
 * Node health comes from the model: the database node fails when
 * the model says it failed, servers go busy then degraded as
 * utilization and the error rate climb, and the queue node shows
 * more marks as its depth grows.
 */

import { useEffect, useRef } from "react";
import type { NodeStatus } from "@/lib/types";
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
import type {
  PlaygroundMetrics,
  PlaygroundState,
} from "@/lib/playground";
import { EstimateLabel } from "@/components/ui/EstimateLabel";

const NODE_WIDTH = 150;
const NODE_HEIGHT = 100;
const SLAB_SHEAR = 12;
const SLAB_DEPTH = 12;
const BASE_PARTICLE_DURATION_S = 2.4;

// Queue marks are display buckets over the measured depth: more
// waiting requests means more marks. The exact depth is printed
// under the node, so the marks are never the only signal.
function queueMarkCount(queueDepth: number): number {
  if (queueDepth <= 0) return 0;
  if (queueDepth < 10) return 1;
  if (queueDepth < 50) return 2;
  if (queueDepth < 200) return 3;
  if (queueDepth < 500) return 4;
  return 5;
}

function serverStatus(metrics: PlaygroundMetrics): NodeStatus {
  if (metrics.utilization >= 0.95 || metrics.errorRate >= 0.1)
    return "degraded";
  if (metrics.utilization >= 0.7 || metrics.errorRate >= 0.02)
    return "busy";
  return "healthy";
}

interface DiagramNode {
  id: string;
  kind: "client" | "lb" | "queue" | "server" | "db" | "cache";
  label: string;
  sublabel: string;
  x: number;
  y: number;
  status: NodeStatus;
}

interface DiagramEdge {
  from: string;
  to: string;
  label: string;
  active: boolean;
  blocked: boolean;
}

interface PlaygroundDiagramProps {
  modelState: PlaygroundState;
  metrics: PlaygroundMetrics;
  playing: boolean;
  speed: number;
}

export function PlaygroundDiagram({
  modelState,
  metrics,
  playing,
  speed,
}: PlaygroundDiagramProps) {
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

  const queueDepth = Math.round(modelState.queueDepth);
  const serverStatusValue = serverStatus(metrics);
  const dbStatus: NodeStatus = modelState.dbFailed ? "failed" : "healthy";
  const queueStatus: NodeStatus =
    queueDepth >= 200 ? "degraded" : queueDepth > 0 ? "busy" : "healthy";
  const lbStatus: NodeStatus =
    metrics.utilization >= 0.7 ? "busy" : "healthy";
  const trafficFlowing = metrics.offeredRps > 0;

  const nodes: DiagramNode[] = [
    {
      id: "users",
      kind: "client",
      label: "Users",
      sublabel: `${Math.round(metrics.offeredRps)} req/s offered`,
      x: 10,
      y: 30,
      status: "healthy",
    },
    {
      id: "lb",
      kind: "lb",
      label: "Load Balancer",
      sublabel: "Spreads requests",
      x: 190,
      y: 30,
      status: lbStatus,
    },
    {
      id: "queue",
      kind: "queue",
      label: "Queue",
      sublabel: `${queueDepth} waiting`,
      x: 370,
      y: 30,
      status: queueStatus,
    },
    {
      id: "servers",
      kind: "server",
      label: "App Servers",
      sublabel: `${modelState.serverCount} servers · ${Math.round(metrics.utilization * 100)}% busy`,
      x: 550,
      y: 30,
      status: serverStatusValue,
    },
    {
      id: "db",
      kind: "db",
      label: "Database",
      sublabel: `${Math.round(metrics.dbLoadRps)} req/s`,
      x: 370,
      y: 220,
      status: dbStatus,
    },
    {
      id: "cache",
      kind: "cache",
      label: "Cache",
      sublabel: `${Math.round(metrics.cacheHitRate * 100)}% hit rate`,
      x: 550,
      y: 220,
      status: "healthy",
    },
  ];

  const edges: DiagramEdge[] = [
    {
      from: "users",
      to: "lb",
      label: "requests",
      active: trafficFlowing,
      blocked: false,
    },
    {
      from: "lb",
      to: "queue",
      label: "queued",
      active: trafficFlowing,
      blocked: false,
    },
    {
      from: "queue",
      to: "servers",
      label: "served",
      active: trafficFlowing,
      blocked: false,
    },
    {
      from: "servers",
      to: "db",
      label: "reads / writes",
      active: trafficFlowing && !modelState.dbFailed,
      blocked: modelState.dbFailed,
    },
    {
      from: "servers",
      to: "cache",
      label: "cache reads",
      active: trafficFlowing && metrics.cacheHitRate > 0,
      blocked: false,
    },
  ];

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const safeSpeed = speed > 0 ? speed : 1;
  const particleDuration = BASE_PARTICLE_DURATION_S / safeSpeed;
  const caption =
    modelState.dbFailed
      ? "Live view of the simulated system. The database is down, so requests that need it fail."
      : "Live view of the simulated system. Requests flow from users through the load balancer and queue to the servers, which read the cache and the database.";

  return (
    <figure className="w-full">
      <svg
        ref={svgRef}
        viewBox="0 0 720 340"
        role="img"
        aria-label={caption}
        className="block h-auto w-full rounded-lg border border-line bg-raised"
      >
        <defs>
          <marker
            id="playground-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill={ISO_INK} />
          </marker>
        </defs>

        {edges.map((edge) => {
          const from = nodesById.get(edge.from);
          const to = nodesById.get(edge.to);
          if (!from || !to) return null;
          const fromCenter = {
            x: from.x + NODE_WIDTH / 2,
            y: from.y + NODE_HEIGHT / 2,
          };
          const toCenter = {
            x: to.x + NODE_WIDTH / 2,
            y: to.y + NODE_HEIGHT / 2,
          };
          // Start and end the line at the box boundary, not the
          // centre, so it never hides under a box.
          const start = boundaryPoint(from, to);
          const end = boundaryPoint(to, from);
          const midX = (start.x + end.x) / 2;
          const midY = (start.y + end.y) / 2 - 6;
          return (
            <g key={`${edge.from}->${edge.to}`} opacity={edge.blocked ? 0.35 : undefined}>
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={ISO_INK}
                strokeWidth={edge.active ? 2 : 1.5}
                strokeDasharray={edge.blocked ? "4 4" : undefined}
                markerEnd="url(#playground-arrow)"
                className={edge.active && !edge.blocked ? "sim-flow-line" : undefined}
              />
              {edge.active && !edge.blocked ? (
                <circle r="5" fill="var(--amber)" data-testid="playground-particle">
                  <animateMotion
                    dur={`${particleDuration}s`}
                    repeatCount="indefinite"
                    path={`M ${fromCenter.x} ${fromCenter.y} L ${toCenter.x} ${toCenter.y}`}
                  />
                </circle>
              ) : null}
              {edge.label ? (
                <text
                  x={midX}
                  y={midY}
                  textAnchor="middle"
                  fontSize="11"
                  fill={ISO_MUTED}
                  stroke="var(--surface)"
                  strokeWidth="4"
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {edge.label}
                </text>
              ) : null}
            </g>
          );
        })}

        {nodes.map((node) => {
          const Icon = KIND_ICON[node.kind];
          const status = node.status;
          const showStatusText = status === "failed" || status === "degraded";
          const showHealthRing = status === "failed" || status === "degraded";
          const markCount =
            node.kind === "queue" ? queueMarkCount(queueDepth) : 0;
          const markHeight = 5;
          const markGap = 2;
          const marksTop =
            node.y +
            93 -
            (markCount * (markHeight + markGap) - markGap);
          const labelLines = wrapText(node.label, 14, true, NODE_WIDTH - 16);
          const subLines = wrapText(node.sublabel, 12, false, NODE_WIDTH - 16);
          const blockHeight =
            labelLines.length * 17 + (subLines.length ? 4 + subLines.length * 15 : 0);
          const textTop = 30 + (70 - blockHeight) / 2;
          const centerX = node.x + NODE_WIDTH / 2;
          return (
            <g key={node.id}>
              <rect
                x={node.x}
                y={node.y}
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx="10"
                fill={KIND_FILL[node.kind]}
                stroke={ISO_INK}
                strokeWidth={status === "failed" ? 3 : 1.5}
              />
              <polygon
                points={slabTopPoints(node.x, node.y, NODE_WIDTH, SLAB_SHEAR, SLAB_DEPTH)}
                fill="#ffffff"
                fillOpacity="0.25"
              />
              <polygon
                points={slabRightPoints(node.x, node.y, NODE_WIDTH, NODE_HEIGHT, SLAB_SHEAR, SLAB_DEPTH)}
                fill="#000000"
                fillOpacity="0.18"
              />
              <g transform={`translate(${node.x + 9} ${node.y + 9})`}>
                <Icon size={16} color={ISO_DIAGRAM_TEXT} aria-hidden="true" />
              </g>
              {labelLines.map((line, i) => (
                <text
                  key={`label-${i}`}
                  x={centerX}
                  y={node.y + textTop + 11 + i * 17}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="700"
                  fill={ISO_DIAGRAM_TEXT}
                >
                  {line}
                </text>
              ))}
              {subLines.map((line, j) => (
                <text
                  key={`sub-${j}`}
                  x={centerX}
                  y={node.y + textTop + labelLines.length * 17 + 4 + 9 + j * 15}
                  textAnchor="middle"
                  fontSize="12"
                  fill={ISO_DIAGRAM_MUTED}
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
                stroke={ISO_DIAGRAM_TEXT}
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
                />
              ) : null}
              {showStatusText ? (
                <text
                  x={node.x + 129}
                  y={node.y + 20}
                  textAnchor="end"
                  fontSize="9"
                  fontWeight="700"
                  fill={ISO_DIAGRAM_TEXT}
                >
                  {STATUS_LABEL[status]}
                </text>
              ) : null}
              {Array.from({ length: markCount }, (_, i) => (
                <rect
                  key={`queue-mark-${i}`}
                  x={node.x + 10}
                  y={marksTop + i * (markHeight + markGap)}
                  width="16"
                  height={markHeight}
                  rx="2"
                  fill={ISO_DIAGRAM_TEXT}
                  opacity="0.6"
                  data-testid="queue-mark"
                />
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 text-sm text-muted">{caption}</figcaption>
      <EstimateLabel className="mt-1" />
    </figure>
  );
}

/**
 * Point where a line leaving `from` towards `to` crosses the edge
 * of the `from` box, so the line starts at the box boundary.
 */
function boundaryPoint(
  from: DiagramNode,
  to: DiagramNode,
): { x: number; y: number } {
  const fromCenter = {
    x: from.x + NODE_WIDTH / 2,
    y: from.y + NODE_HEIGHT / 2,
  };
  const toCenter = {
    x: to.x + NODE_WIDTH / 2,
    y: to.y + NODE_HEIGHT / 2,
  };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  const scaleX = dx === 0 ? Infinity : NODE_WIDTH / 2 / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : NODE_HEIGHT / 2 / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: fromCenter.x + dx * scale, y: fromCenter.y + dy * scale };
}
