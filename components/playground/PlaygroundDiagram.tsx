/*
 * PlaygroundDiagram draws the live system as an SVG diagram.
 *
 * It reads one view model from the visualization adapter — the
 * same view model feeds both renderers — and never reads engine
 * state directly. The isometric view draws slab nodes; the flat
 * view draws plain boxes. Both show the same nodes, edges, health,
 * and blocked edges: a partitioned or failed link is drawn
 * dashed in the danger colour with a "Blocked" label, and no
 * particles flow along it.
 *
 * Node health comes from the view model: a failed node shows its
 * status, the queue node shows more marks as its depth grows.
 * The diagram reuses the shared isometric node drawing from
 * `lib/iso-node-svg` (fills, icons, status colours, slab faces,
 * text wrap) instead of copying that renderer.
 */

import { useEffect, useRef, useState } from "react";
import {
  focusViewBox,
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
import type { DiagramViewModel, NodeView } from "@/lib/engine/adapter";
import { EstimateLabel } from "@/components/ui/EstimateLabel";

const NODE_WIDTH = 150;
const NODE_HEIGHT = 100;
const SLAB_SHEAR = 12;
const SLAB_DEPTH = 12;
const BASE_PARTICLE_DURATION_S = 2.4;
/** The viewBox the default six-node topology fits in. */
const MIN_VIEW_WIDTH = 720;
const MIN_VIEW_HEIGHT = 340;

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

type DiagramKind = "client" | "lb" | "queue" | "server" | "db" | "cache";

interface PlaygroundDiagramProps {
  viewModel: DiagramViewModel;
  playing: boolean;
  speed: number;
}

export function PlaygroundDiagram({
  viewModel,
  playing,
  speed,
}: PlaygroundDiagramProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState<"iso" | "flat">("iso");
  // The viewBox is the zoom: shrinking it zooms in, moving it
  // pans. Fit shows the whole topology; Focus centres one node.
  // The full view is the topology's own rectangle, so Fit is
  // always the same rectangle the diagram started in.
  const maxX = Math.max(...viewModel.nodes.map((node) => node.x + NODE_WIDTH), 0);
  const maxY = Math.max(...viewModel.nodes.map((node) => node.y + NODE_HEIGHT), 0);
  const viewWidth = Math.max(MIN_VIEW_WIDTH, maxX + 10);
  const viewHeight = Math.max(MIN_VIEW_HEIGHT, maxY + 10);
  const fullView: ViewBox = { x: 0, y: 0, w: viewWidth, h: viewHeight };
  const [viewBox, setViewBox] = useState<ViewBox>(fullView);
  const [focusNodeId, setFocusNodeId] = useState<string>(
    viewModel.nodes[0]?.id ?? "",
  );
  // Drag-to-pan state: the pointer's last position, and whether it
  // moved far enough to count as a drag. A drag that ends on a node
  // must not also focus that node, so the click after a drag is
  // ignored (see ignoreClickRef below).
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(
    null,
  );
  const ignoreClickRef = useRef(false);

  // On a phone the whole topology cannot fit and stay readable, so
  // start zoomed in on the first node instead of a tiny overview.
  // Runs once, on mount: the svg's width is layout, so it is only
  // known in the browser, never during the server render. Reset view
  // (Fit to view) still shows the whole topology.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const start = narrowStartViewBox({
      containerWidth: svg.getBoundingClientRect().width,
      nodeCenters: viewModel.nodes.map((node) => ({
        x: node.x + NODE_WIDTH / 2,
        y: node.y + NODE_HEIGHT / 2,
      })),
      fullView,
    });
    if (start) setViewBox(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { x: event.clientX, y: event.clientY, moved: false };
    ignoreClickRef.current = false;
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const last = dragRef.current;
    const svg = svgRef.current;
    if (!last || !svg) return;
    if (Math.hypot(event.clientX - last.x, event.clientY - last.y) > 6) {
      last.moved = true;
    }
    const rect = svg.getBoundingClientRect();
    // jsdom reports no layout size; fall back to the viewBox size
    // so a drag still pans in tests.
    const rectWidth = rect.width > 0 ? rect.width : fullView.w;
    const rectHeight = rect.height > 0 ? rect.height : fullView.h;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    dragRef.current = { x: event.clientX, y: event.clientY, moved: last.moved };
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
    // No pointer capture here (unlike the lesson diagrams): capture
    // would retarget the tap's click to the svg and break tap-to-
    // focus on the nodes. A mouse drag that leaves the svg just ends.
    if (dragRef.current?.moved) ignoreClickRef.current = true;
    dragRef.current = null;
  };

  const onNodeClick = (nodeId: string) => {
    if (ignoreClickRef.current) {
      ignoreClickRef.current = false;
      return;
    }
    focusNode(nodeId);
  };

  const focusNode = (nodeId: string) => {
    const node = viewModel.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    setFocusNodeId(nodeId);
    setViewBox((current) =>
      focusViewBox(
        current,
        node.x + NODE_WIDTH / 2,
        node.y + NODE_HEIGHT / 2,
        300,
        fullView,
      ),
    );
  };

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

  const zoomPercent = Math.round((fullView.w / viewBox.w) * 100);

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

  const queueDepth = Math.round(
    viewModel.nodes.find((node) => node.type === "queue")?.queueDepth ?? 0,
  );
  const trafficFlowing = viewModel.nodes.some((node) => node.loadRps > 0);

  const nodesById = new Map(viewModel.nodes.map((node) => [node.id, node]));
  const safeSpeed = speed > 0 ? speed : 1;
  const particleDuration = BASE_PARTICLE_DURATION_S / safeSpeed;
  const caption = viewModel.dbFailed
    ? "Live view of the simulated system. The database is down, so requests that need it fail."
    : "Live view of the simulated system. Requests flow from users through the load balancer and queue to the servers, which read the cache and the database.";

  return (
    <figure className="w-full">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-display text-xs font-bold">Diagram view</span>
        <button
          type="button"
          onClick={() => setView("iso")}
          aria-pressed={view === "iso"}
          className={`rounded-md border px-2 py-1 text-sm ${view === "iso" ? "border-line bg-raised font-bold" : "border-line text-muted"}`}
        >
          Isometric
        </button>
        <button
          type="button"
          onClick={() => setView("flat")}
          aria-pressed={view === "flat"}
          className={`rounded-md border px-2 py-1 text-sm ${view === "flat" ? "border-line bg-raised font-bold" : "border-line text-muted"}`}
        >
          Flat (2D)
        </button>
        <span className="mx-1 hidden h-4 w-px bg-[var(--line)] sm:block" aria-hidden />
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
          Fit to view
        </button>
        <label className="flex items-center gap-1 text-sm" htmlFor="diagram-focus-node">
          Focus
          <select
            id="diagram-focus-node"
            value={focusNodeId}
            onChange={(event) => setFocusNodeId(event.target.value)}
            className="min-h-10 rounded-md border border-line bg-surface px-1 py-1 text-sm"
          >
            {viewModel.nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => focusNode(focusNodeId)}
          className="min-h-10 rounded-md border border-line px-2 py-1 text-sm"
        >
          Focus node
        </button>
        <span className="text-xs text-muted">
          Drag the diagram to pan.
        </span>
      </div>
      <svg
        ref={svgRef}
        viewBox={viewBoxAttr(viewBox)}
        role="img"
        aria-label={caption}
        data-testid="playground-diagram"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerUp}
        style={{ touchAction: "none", cursor: "grab" }}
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
          <marker
            id="playground-arrow-blocked"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--danger)" />
          </marker>
        </defs>

        {viewModel.edges.map((edge) => {
          const from = nodesById.get(edge.from);
          const to = nodesById.get(edge.to);
          if (!from || !to) return null;
          const { start, end, fromCenter, toCenter } = edgeGeometry(from, to);
          const active = trafficFlowing && !edge.blocked;
          return (
            <g
              key={`${edge.from}->${edge.to}`}
              opacity={edge.blocked ? 0.9 : undefined}
              data-testid={edge.blocked ? "blocked-edge" : undefined}
            >
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={edge.blocked ? "var(--danger)" : ISO_INK}
                strokeWidth={edge.blocked ? 2 : active ? 2 : 1.5}
                strokeDasharray={edge.blocked ? "6 4" : undefined}
                markerEnd={
                  edge.blocked
                    ? "url(#playground-arrow-blocked)"
                    : "url(#playground-arrow)"
                }
                className={active ? "sim-flow-line" : undefined}
              />
              {active ? (
                <circle r="5" fill="var(--amber)" data-testid="playground-particle">
                  <animateMotion
                    dur={`${particleDuration}s`}
                    repeatCount="indefinite"
                    path={`M ${fromCenter.x} ${fromCenter.y} L ${toCenter.x} ${toCenter.y}`}
                  />
                </circle>
              ) : null}
            </g>
          );
        })}

        {viewModel.nodes.map((node) => {
          const kind = node.type as DiagramKind;
          const Icon = KIND_ICON[kind];
          const status = node.status;
          const showStatusText = status === "failed" || status === "degraded";
          const showHealthRing = status === "failed" || status === "degraded";
          const markCount =
            node.type === "queue" ? queueMarkCount(queueDepth) : 0;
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
            <g
              key={node.id}
              onClick={() => onNodeClick(node.id)}
              style={{ cursor: "pointer" }}
              data-testid={`diagram-node-${node.id}`}
            >
              <rect
                x={node.x}
                y={node.y}
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx="10"
                fill={KIND_FILL[kind]}
                stroke={ISO_INK}
                strokeWidth={status === "failed" ? 3 : 1.5}
              />
              {view === "iso" ? (
                <>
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
                </>
              ) : null}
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
                stroke={ISO_DIAGRAM_TEXT}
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
                />
              ) : null}
              {showStatusText ? (
                <text
                  x={node.x + 124}
                  y={node.y + 25}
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

        {/* Edge labels paint last, above the nodes: the short
            edges between neighbouring boxes leave no room beside
            them, so a label painted under a node would be cut off.
            The halo behind each label keeps it readable over a box. */}
        {viewModel.edges.map((edge) => {
          const from = nodesById.get(edge.from);
          const to = nodesById.get(edge.to);
          if (!from || !to) return null;
          const { start, end } = edgeGeometry(from, to);
          const midX = (start.x + end.x) / 2;
          const midY = (start.y + end.y) / 2 - 6;
          const gap = Math.hypot(end.x - start.x, end.y - start.y);
          const lines = edge.label ? edgeLabelLines(edge.label, gap) : [];
          return (
            <g key={`label-${edge.from}->${edge.to}`}>
              {lines.map((line, i) => (
                <text
                  key={`line-${i}`}
                  x={midX}
                  y={midY + i * 14}
                  textAnchor="middle"
                  fontSize="11"
                  fill={ISO_MUTED}
                  stroke="var(--surface)"
                  strokeWidth="4"
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {line}
                </text>
              ))}
              {edge.blocked ? (
                <text
                  x={midX}
                  y={midY + lines.length * 14 + 8}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="var(--danger)"
                  stroke="var(--surface)"
                  strokeWidth="4"
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  Blocked
                </text>
              ) : null}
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
 * Geometry of one edge: where the line starts and ends (at the
 * box boundaries, not the centres, so it never hides under a
 * box) and the centres the particles travel between.
 */
function edgeGeometry(
  from: NodeView,
  to: NodeView,
): {
  start: { x: number; y: number };
  end: { x: number; y: number };
  fromCenter: { x: number; y: number };
  toCenter: { x: number; y: number };
} {
  const fromCenter = {
    x: from.x + NODE_WIDTH / 2,
    y: from.y + NODE_HEIGHT / 2,
  };
  const toCenter = {
    x: to.x + NODE_WIDTH / 2,
    y: to.y + NODE_HEIGHT / 2,
  };
  return {
    start: boundaryPoint(from, to),
    end: boundaryPoint(to, from),
    fromCenter,
    toCenter,
  };
}

/**
 * Point where a line leaving `from` towards `to` crosses the edge
 * of the `from` box, so the line starts at the box boundary.
 */
function boundaryPoint(
  from: NodeView,
  to: NodeView,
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
