"use client";

/*
 * Design Lab canvas: the React Flow surface.
 *
 * Nodes and edges live in the page (it owns save, undo and the
 * properties panel); this component only renders the flow and turns
 * palette drags and connections into calls back to the page.
 * The custom node shows its category tint, an icon, its label and a
 * status dot with a text label — status is never shown by color alone.
 *
 * The node draws in two views, matching the lesson simulations:
 * iso draws the Phase 2 isometric slab as SVG inside the same
 * 180x70 box, 2d draws the flat card. The view lives in the shared
 * hook, so the page and the guided labs always agree.
 * The toolbar on the canvas holds the view toggle, Tidy up and
 * fullscreen, so both consumers inherit them.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MutableRefObject,
} from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type NodeProps,
  type NodeTypes,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
  type OnReconnect,
  type OnSelectionChangeFunc,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { Maximize, Minimize } from "lucide-react";
import type { NodeStatus } from "@/lib/types";
import {
  ISO_DIAGRAM_MUTED,
  ISO_DIAGRAM_TEXT,
  KIND_FILL,
  KIND_ICON,
  STATUS_FILL,
  STATUS_LABEL,
  slabRightPoints,
  slabTopPoints,
  wrapText,
} from "@/lib/iso-node-svg";
import {
  LAB_NODE_HEIGHT,
  LAB_NODE_WIDTH,
  initialLabViewport,
} from "@/lib/lab-viewport";
import {
  DEFAULT_EDGE_OPTIONS,
  type LabFlowEdge,
  type LabFlowNode,
  type LabFlowNodeData,
} from "@/lib/lab-flow";
import { findPaletteItem, lookUpNode } from "./LabPalette";
import type { PaletteItem } from "@/lib/palette-data";
import { Button } from "@/components/ui/Button";

export type { LabFlowEdge, LabFlowNode, LabFlowNodeData };
export { DEFAULT_EDGE_OPTIONS };

// The view is read by the node component through context, so the
// module-level nodeTypes keep a stable identity and nodes do not
// remount when the view changes.
const LabViewContext = createContext<"2d" | "iso">("iso");

const STATUS_DOTS: Record<NodeStatus, string> = {
  healthy: "bg-healthy",
  busy: "bg-amber",
  degraded: "bg-amber",
  failed: "bg-danger",
  idle: "bg-muted",
};

function LabNodeComponent({ data, selected }: NodeProps<LabFlowNode>) {
  const view = useContext(LabViewContext);
  const look = lookUpNode(data.label, data.kind);
  const Icon = look.icon;
  const status: NodeStatus = data.status ?? "healthy";

  if (view === "iso") {
    // The slab is drawn inside the same 180x70 box the flat card
    // uses, so drag, connect and the viewport math never move.
    const IsoIcon = KIND_ICON[data.kind];
    const labelLines = wrapText(data.label, 13, true, LAB_NODE_WIDTH - 44);
    return (
      <div
        className={`h-[70px] w-[180px] overflow-hidden rounded-lg border-2 ${
          selected ? "border-ink" : "border-ink/60"
        }`}
      >
        <Handle type="target" position={Position.Top} className="!bg-ink" />
        <svg
          width={LAB_NODE_WIDTH}
          height={LAB_NODE_HEIGHT}
          viewBox={`0 0 ${LAB_NODE_WIDTH} ${LAB_NODE_HEIGHT}`}
          className="block"
          aria-hidden
        >
          <rect
            x={0}
            y={0}
            width={LAB_NODE_WIDTH}
            height={LAB_NODE_HEIGHT}
            rx={8}
            fill={KIND_FILL[data.kind]}
          />
          <polygon
            points={slabTopPoints(0, 0, LAB_NODE_WIDTH, 10, 8)}
            fill="#ffffff"
            fillOpacity="0.25"
          />
          <polygon
            points={slabRightPoints(0, 0, LAB_NODE_WIDTH, LAB_NODE_HEIGHT, 10, 8)}
            fill="#000000"
            fillOpacity="0.18"
          />
          <g transform="translate(9 9)">
            <IsoIcon size={16} color={ISO_DIAGRAM_TEXT} />
          </g>
          {labelLines.map((line, i) => (
            <text
              key={`label-${i}`}
              x={30}
              y={24 + i * 16}
              fontSize="13"
              fontWeight="700"
              fill={ISO_DIAGRAM_TEXT}
            >
              {line}
            </text>
          ))}
          <circle
            cx={12}
            cy={56}
            r="4.5"
            fill={STATUS_FILL[status]}
            stroke={ISO_DIAGRAM_TEXT}
            strokeWidth="1"
          />
          <text
            x={22}
            y={60}
            fontSize="11"
            fontWeight="700"
            fill={ISO_DIAGRAM_TEXT}
          >
            {STATUS_LABEL[status]}
          </text>
          <text
            x={22 + STATUS_LABEL[status].length * 7 + 8}
            y={60}
            fontSize="11"
            fill={ISO_DIAGRAM_MUTED}
          >
            · {look.category}
          </text>
        </svg>
        <Handle type="source" position={Position.Bottom} className="!bg-ink" />
      </div>
    );
  }

  return (
    <div
      className={`w-[180px] rounded-lg border-2 px-3 py-2.5 ${look.tint} ${
        selected ? "border-ink" : "border-ink/60"
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-ink" />
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-bold">
          {data.label}
        </p>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs">
        <span
          className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-ink/50 ${STATUS_DOTS[status]}`}
          aria-hidden
        />
        <span className="font-display font-bold">{STATUS_LABEL[status]}</span>
        <span className="truncate text-ink">· {look.category}</span>
      </p>
      <Handle type="source" position={Position.Bottom} className="!bg-ink" />
    </div>
  );
}

// Defined at module level so React Flow does not remount nodes on
// every render (nodeTypes must keep a stable identity).
const nodeTypes: NodeTypes = { lab: LabNodeComponent };

const MINIMAP_COLORS: Record<string, string> = {
  "bg-sky": "#c8dcef",
  "bg-leaf": "#d0e5b6",
  "bg-amber": "#ebaf49",
  "bg-lilac": "#dccef2",
  "bg-surface": "#fcf9f1",
};

interface LabCanvasProps {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
  onNodesChange: OnNodesChange<LabFlowNode>;
  onEdgesChange: OnEdgesChange<LabFlowEdge>;
  onConnect: OnConnect;
  onReconnect: OnReconnect;
  onAddNode: (item: PaletteItem, position: { x: number; y: number }) => void;
  onSelectionChange: OnSelectionChangeFunc;
  onNodeDragStart: () => void;
  onNodeDragStop: () => void;
  fitViewRef: MutableRefObject<() => void>;
  /** Explicit fit-all for the toolbar button: fits the whole graph. */
  fitAllRef: MutableRefObject<() => void>;
  /** Current node view; the toggle lives on the canvas toolbar. */
  view: "2d" | "iso";
  onToggleView: () => void;
  onTidyUp: () => void;
  /** Edges touching the failed node: dimmed, never animated. */
  blockedEdgeIds: Set<string>;
}

export default function LabCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onReconnect,
  onAddNode,
  onSelectionChange,
  onNodeDragStart,
  onNodeDragStop,
  fitViewRef,
  fitAllRef,
  view,
  onToggleView,
  onTidyUp,
  blockedEdgeIds,
}: LabCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();
  // Measures the canvas so the initial viewport can tell a phone
  // (narrow, zoom in) from a desktop (wide, fit everything).
  const wrapRef = useRef<HTMLDivElement | null>(null);
  // The latest nodes, for the refit closure below. A ref (not the
  // onInit closure) so loading a new flow refits from the new nodes
  // instead of the ones the canvas first mounted with.
  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Track the real fullscreen state, including when the learner
  // leaves with Escape — the browser exits natively, no handler here.
  useEffect(() => {
    const updateFullscreen = () => {
      setIsFullscreen(document.fullscreenElement !== null);
    };
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  function handleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    // A denied request keeps the canvas in normal mode: only the
    // fullscreenchange listener above flips isFullscreen, so a
    // rejection here just leaves the state alone.
    wrapRef.current?.requestFullscreen?.().catch(() => {});
  }

  // Edge classes are derived at render time from the live flow, so
  // a scenario change repaints the canvas without touching history.
  const displayEdges: LabFlowEdge[] = useMemo(
    () =>
      edges.map((edge) => {
        const classes = ["sim-flow-line"];
        if (edge.data?.kind === "async") classes.push("lab-edge-async");
        if (blockedEdgeIds.has(edge.id)) classes.push("sim-flow-blocked");
        return { ...edge, className: classes.join(" ") };
      }),
    [edges, blockedEdgeIds],
  );

  /*
   * Refit the viewport from the current nodes, using the same rule
   * as the first paint: wide canvas fits everything, narrow canvas
   * starts zoomed in on the first node at zoom 1. The hook calls
   * this after a load. The toolbar Fit view button does NOT call
   * this — it calls fitAll below, so on a narrow canvas it really
   * fits the whole graph instead of re-applying the zoom-1 start
   * view. (That was the old behaviour: Fit view was the overview
   * in name only on a phone-width canvas.)
   */
  const applyViewport = useCallback(
    (instance: ReactFlowInstance<LabFlowNode, LabFlowEdge>) => {
    const wrap = wrapRef.current;
    const boxes = nodesRef.current.map((node) => ({
      x: node.position.x,
      y: node.position.y,
      width: LAB_NODE_WIDTH,
      height: LAB_NODE_HEIGHT,
    }));
    const initial = initialLabViewport({
      width: wrap?.clientWidth ?? 0,
      height: wrap?.clientHeight ?? 0,
      nodes: boxes,
    });
    if (initial.kind === "viewport") {
      instance.setViewport({
        x: initial.x,
        y: initial.y,
        zoom: initial.zoom,
      });
    } else {
      void instance.fitView({ padding: 0.2 });
    }
  }, []);

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();
      const itemId = event.dataTransfer.getData("application/reactflow");
      const item = findPaletteItem(itemId);
      if (!item) return;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      onAddNode(item, position);
    },
    [onAddNode, screenToFlowPosition],
  );

  return (
    <div ref={wrapRef} className="h-full w-full bg-bg">
      <LabViewContext.Provider value={view}>
        <ReactFlow
          nodes={nodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onReconnect={onReconnect}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onSelectionChange={onSelectionChange}
          onNodeDragStart={onNodeDragStart}
          onNodeDragStop={onNodeDragStop}
          onInit={(instance) => {
            fitViewRef.current = () => applyViewport(instance);
            // The toolbar's Fit view: always the whole graph, at
            // whatever zoom that takes — never the narrow start view.
            fitAllRef.current = () => {
              void instance.fitView({ padding: 0.2 });
            };
            applyViewport(instance);
          }}
          // React Flow v13 has no colorMode prop: its stylesheet follows
          // the `.dark` class on <html>, which the theme provider sets.
          snapToGrid
          snapGrid={[16, 16]}
          deleteKeyCode="Backspace"
          minZoom={0.4}
          maxZoom={2}
          aria-label="Design Lab canvas"
        >
          <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
          <Controls />
          {/* The minimap duplicates the Fit view button on a phone and
 covers canvas space, so it only shows from sm up. */}
          <div className="hidden sm:block">
            <MiniMap
              pannable
              zoomable
              nodeColor={(node) => {
                const data = node.data as LabFlowNodeData | undefined;
                const look = data ? lookUpNode(data.label, data.kind) : undefined;
                return MINIMAP_COLORS[look?.tint ?? "bg-surface"] ?? "#fcf9f1";
              }}
            />
          </div>
        </ReactFlow>
      </LabViewContext.Provider>

      {/* Canvas toolbar: view toggle, tidy-up and fullscreen. It sits
      on the wrapper (not inside React Flow), so both consumers get
      the same controls without duplicating them. */}
      <div className="absolute right-2 top-2 z-10 flex flex-wrap items-center gap-1.5">
        <div
          className="flex items-center gap-1 rounded-md border border-line bg-surface p-0.5"
          role="group"
          aria-label="Node view"
        >
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleView}
            aria-pressed={view === "2d"}
            aria-label="2D view"
            className={`h-7 border-0 px-2 text-xs ${view === "2d" ? "bg-leaf" : "bg-surface"}`}
          >
            2D
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleView}
            aria-pressed={view === "iso"}
            aria-label="Isometric view"
            className={`h-7 border-0 px-2 text-xs ${view === "iso" ? "bg-leaf" : "bg-surface"}`}
          >
            Iso
          </Button>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={onTidyUp}
          className="h-7 px-2 text-xs"
        >
          Tidy up
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="h-7 px-2 text-xs"
        >
          {isFullscreen ? (
            <Minimize className="h-4 w-4" aria-hidden />
          ) : (
            <Maximize className="h-4 w-4" aria-hidden />
          )}
          <span className="hidden sm:inline">
            {isFullscreen ? "Exit" : "Fullscreen"}
          </span>
        </Button>
      </div>
    </div>
  );
}
