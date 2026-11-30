"use client";

/*
 * Shared Design Lab flow hook.
 *
 * The Design Lab page and the guided-lab runner used to carry
 * ~350 duplicated lines each: undo/redo history, add/delete,
 * connect, selection, drag snapshots, traffic scenarios and the
 * event log. Both now render through this one hook and keep only
 * their own UI: the page keeps save/load panels and the project
 * name; the runner keeps lab steps, checks and the solution.
 *
 * Pure pieces (id seeding, connect validation, reroute search,
 * save validation, history pushes) live in `lib/lab-flow.ts` and
 * are unit-tested there; this hook owns the React state around them.
 */

import {
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  addEdge,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type OnSelectionChangeFunc,
} from "@xyflow/react";
import type { EdgeKind, LabNodeData, NodeStatus } from "@/lib/types";
import { findFreeSpot, layoutLabNodes } from "@/lib/lab-layout";
import {
  DEFAULT_EDGE_OPTIONS,
  HISTORY_LIMIT,
  RATE_DURATIONS,
  blockedEdgeIdsForFailure,
  findReroutePath,
  isValidConnection,
  nextNodeId,
  pushHistorySnapshot,
  seedIdCounter,
  type FlowSnapshot,
  type LabFlowEdge,
  type LabFlowNode,
  type LabLogEntry,
  type LabScenario,
  type LabTrafficRate,
} from "@/lib/lab-flow";
import {
  edgeCapMessage,
  nodeCapMessage,
  wouldExceedEdgeCap,
  wouldExceedNodeCap,
} from "@/lib/lab-caps";
import type { PaletteItem } from "@/lib/palette-data";

export type { LabLogEntry, LabScenario, LabTrafficRate };
export { RATE_DURATIONS };

export interface UseLabFlowOptions {
  initialNodes: LabFlowNode[];
  initialEdges: LabFlowEdge[];
}

export function useLabFlow({ initialNodes, initialEdges }: UseLabFlowOptions) {
  const [nodes, setNodes, onNodesChangeRaw] =
    useNodesState<LabFlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChangeRaw] =
    useEdgesState<LabFlowEdge>(initialEdges);
  const [past, setPast] = useState<FlowSnapshot[]>([]);
  const [future, setFuture] = useState<FlowSnapshot[]>([]);
  const [selectedNodeId, setSelectedNodeIdState] = useState<string | null>(
    null,
  );
  const [selectedEdgeId, setSelectedEdgeIdState] = useState<string | null>(
    null,
  );

  const [playing, setPlaying] = useState(false);
  // Plain message shown when a resource cap refuses an add or a
  // connection. Cleared by the next successful add or connection.
  const [capMessage, setCapMessage] = useState("");
  // The canvas starts in the isometric view, matching the lessons.
  const [view, setView] = useState<"2d" | "iso">("iso");
  const [trafficRate, setTrafficRate] = useState<LabTrafficRate>("Normal");
  const [scenario, setScenario] = useState<LabScenario>("normal");
  const [eventLog, setEventLog] = useState<LabLogEntry[]>([]);
  const [failedNodeId, setFailedNodeId] = useState<string | null>(null);
  const [blockedEdgeIdList, setBlockedEdgeIdList] = useState<string[]>([]);

  // The canvas wires this up in onInit; calling it refits the
  // viewport from the current nodes (zoom-1 on phones, fit on wide).
  const fitViewRef = useRef<() => void>(() => {});
  // The toolbar Fit view button wires up here: it always fits the
  // whole graph, never the narrow start view (see LabCanvas).
  const fitAllRef = useRef<() => void>(() => {});
  // Seeded from the nodes on the canvas, so a loaded project that
  // already holds node-105 never collides with the next added node.
  const idCounter = useRef(seedIdCounter(initialNodes));
  const logCounter = useRef(0);
  const dragSnapshot = useRef<FlowSnapshot | null>(null);
  const scenarioNodeIds = useRef<string[]>([]);
  // Which node/edge the current property edit belongs to. The first
  // change of an editing session pushes one history entry; the
  // keystrokes after it do not, so one undo reverts the whole edit.
  const editSessionRef = useRef<string | null>(null);

  // Edges touching the failed node, as a set for the canvas to read.
  const blockedEdgeIds = useMemo(
    () => new Set(blockedEdgeIdList),
    [blockedEdgeIdList],
  );

  const logEvent = useCallback((message: string) => {
    const entry: LabLogEntry = {
      id: ++logCounter.current,
      time: new Date().toLocaleTimeString(),
      message,
    };
    setEventLog((log) => [entry, ...log].slice(0, 30));
  }, []);

  // Push the current flow onto the undo stack before a discrete change.
  const pushHistory = useCallback(() => {
    // A discrete change ends any open property edit, so the next
    // edit after it starts a fresh undoable session.
    editSessionRef.current = null;
    setPast((previous) => pushHistorySnapshot(previous, { nodes, edges }));
    setFuture([]);
  }, [nodes, edges]);

  /** Start (or continue) a property-edit session for one node/edge. */
  function beginEditSession(key: string) {
    if (editSessionRef.current !== key) {
      pushHistory();
      editSessionRef.current = key;
    }
  }

  function undo() {
    const previous = past[past.length - 1];
    if (!previous) return;
    editSessionRef.current = null;
    setFuture((next) => [{ nodes, edges }, ...next]);
    setPast(past.slice(0, -1));
    setNodes(previous.nodes);
    setEdges(previous.edges);
  }

  function redo() {
    const next = future[0];
    if (!next) return;
    editSessionRef.current = null;
    setPast((previous) => [...previous, { nodes, edges }]);
    setFuture(future.slice(1));
    setNodes(next.nodes);
    setEdges(next.edges);
  }

  const onNodesChange = useCallback(
    (changes: NodeChangeset<LabFlowNode>) => {
      // Deletions (Backspace key or the panel button) are discrete
      // changes, so they go on the undo stack. Drags and selections
      // do not: a drag commits once, when it ends.
      if (changes.getByType("remove").length > 0) {
        pushHistory();
      }
      onNodesChangeRaw(changes);
    },
    [onNodesChangeRaw, pushHistory],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<LabFlowEdge>) => {
      if (changes.getByType("remove").length > 0) {
        pushHistory();
      }
      onEdgesChangeRaw(changes);
    },
    [onEdgesChangeRaw, pushHistory],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // Self-loops and duplicate parallel edges are ignored before
      // any history is pushed: an invalid connection changes nothing.
      if (!isValidConnection(connection.source, connection.target, edges)) {
        return false;
      }
      // The edge cap is enforced the same way: a refused connection
      // changes nothing, and the caller shows the plain message.
      if (wouldExceedEdgeCap(edges.length)) {
        setCapMessage(edgeCapMessage(edges.length));
        return false;
      }
      pushHistory();
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            label: "request",
            data: { kind: "request" },
            ...DEFAULT_EDGE_OPTIONS,
          },
          current,
        ),
      );
      setCapMessage("");
      return true;
    },
    [pushHistory, setEdges, edges],
  );

  /*
   * Reconnect an edge by dragging one of its endpoints onto another
   * node. The old edge itself does not count as a duplicate: moving
   * its own endpoint back onto the same target is a no-op, not a
   * second edge. Self-loops and duplicates against other edges are
   * rejected the same way new connections are.
   */
  const onReconnect = useCallback(
    (oldEdge: LabFlowEdge, connection: Connection) => {
      const others = edges.filter((edge) => edge.id !== oldEdge.id);
      if (
        !isValidConnection(connection.source, connection.target, others)
      ) {
        return;
      }
      pushHistory();
      setEdges((current) => {
        const next = reconnectEdge(oldEdge, connection, current);
        // reconnectEdge mints a fresh `xy-edge__...` id for the moved
        // edge; keep the old id instead, so selection, blocked-edge
        // tracking and saved projects still refer to the same edge.
        return next.map((edge) =>
          edge.id.startsWith("xy-edge__")
            ? { ...edge, id: oldEdge.id }
            : edge,
        );
      });
    },
    [pushHistory, setEdges, edges],
  );

  /** Lay the canvas out left to right; one undo step reverts it. */
  function tidyUp() {
    if (nodes.length === 0) return;
    pushHistory();
    const placed = layoutLabNodes(
      nodes.map((node) => ({
        id: node.id,
        x: node.position.x,
        y: node.position.y,
      })),
      edges,
    );
    const byId = new Map(placed.map((node) => [node.id, node]));
    setNodes((current) =>
      current.map((node) => {
        const next = byId.get(node.id);
        return next ? { ...node, position: { x: next.x, y: next.y } } : node;
      }),
    );
    logEvent("Canvas tidied up.");
  }

  function toggleView() {
    setView((current) => (current === "iso" ? "2d" : "iso"));
  }

  function addNode(item: PaletteItem, position?: { x: number; y: number }) {
    // The node cap is enforced here, before any history is pushed:
    // a refused add changes nothing on the canvas.
    if (wouldExceedNodeCap(nodes.length)) {
      setCapMessage(nodeCapMessage(nodes.length));
      return false;
    }
    pushHistory();
    const { id, counter } = nextNodeId(
      idCounter.current,
      nodes.map((node) => node.id),
    );
    idCounter.current = counter;
    const spot =
      position ?? findFreeSpot(nodes.map((node) => node.position));
    const node: LabFlowNode = {
      id,
      type: "lab",
      position: spot,
      data: {
        label: item.label,
        kind: item.kind,
        description: item.description,
        capacity: item.capacity,
        status: "healthy",
      },
    };
    setNodes((current) => [...current, node]);
    setSelectedNodeIdState(id);
    setSelectedEdgeIdState(null);
    setCapMessage("");
    return true;
  }

  function updateNode(id: string, patch: Partial<LabNodeData>) {
    beginEditSession(`node:${id}`);
    setNodes((current) =>
      current.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
      ),
    );
  }

  function deleteNode(id: string) {
    pushHistory();
    setNodes((current) => current.filter((node) => node.id !== id));
    setEdges((current) =>
      current.filter((edge) => edge.source !== id && edge.target !== id),
    );
    setSelectedNodeIdState(null);
  }

  function updateEdge(id: string, patch: { label?: string; kind?: EdgeKind }) {
    beginEditSession(`edge:${id}`);
    setEdges((current) =>
      current.map((edge) => {
        if (edge.id !== id) return edge;
        const next: LabFlowEdge = { ...edge };
        if (patch.label !== undefined) next.label = patch.label;
        if (patch.kind !== undefined) {
          next.data = { ...(edge.data ?? {}), kind: patch.kind };
        }
        return next;
      }),
    );
  }

  function deleteEdge(id: string) {
    pushHistory();
    setEdges((current) => current.filter((edge) => edge.id !== id));
    setSelectedEdgeIdState(null);
  }

  /*
   * Replace the canvas with a loaded flow (saved project, starter
   * template, solution). The caller pushes history first when the
   * load should be undoable. The id counter is re-seeded from the
   * new nodes, failure tracking is cleared, and the viewport refits
   * from the new nodes once React Flow has committed them.
   */
  function loadFlow(nextNodes: LabFlowNode[], nextEdges: LabFlowEdge[]) {
    editSessionRef.current = null;
    idCounter.current = seedIdCounter(nextNodes);
    scenarioNodeIds.current = [];
    setFailedNodeId(null);
    setBlockedEdgeIdList([]);
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeIdState(null);
    setSelectedEdgeIdState(null);
    refit();
  }

  /** Refit the viewport from the current nodes, after paint. */
  const refit = useCallback(() => {
    requestAnimationFrame(() => {
      fitViewRef.current();
    });
  }, []);

  /** Fit the whole graph, after paint — the toolbar Fit view action. */
  const fitAll = useCallback(() => {
    requestAnimationFrame(() => {
      fitAllRef.current();
    });
  }, []);

  const setSelectedNodeId = useCallback((id: string | null) => {
    editSessionRef.current = null;
    setSelectedNodeIdState(id);
  }, []);

  const setSelectedEdgeId = useCallback((id: string | null) => {
    editSessionRef.current = null;
    setSelectedEdgeIdState(id);
  }, []);

  const handleSelectionChange: OnSelectionChangeFunc = useCallback(
    ({ nodes: selectedNodes, edges: selectedEdges }) => {
      setSelectedNodeId(selectedNodes[0]?.id ?? null);
      setSelectedEdgeId(selectedEdges[0]?.id ?? null);
    },
    [setSelectedNodeId, setSelectedEdgeId],
  );

  function handleNodeDragStart() {
    dragSnapshot.current = { nodes, edges };
  }

  function handleNodeDragStop() {
    if (dragSnapshot.current) {
      editSessionRef.current = null;
      setPast((previous) => [
        ...previous.slice(-(HISTORY_LIMIT - 1)),
        dragSnapshot.current as FlowSnapshot,
      ]);
      setFuture([]);
      dragSnapshot.current = null;
    }
  }

  function togglePlaying() {
    const next = !playing;
    setPlaying(next);
    logEvent(next ? "Traffic started." : "Traffic paused.");
  }

  function restoreScenarioNodes() {
    if (scenarioNodeIds.current.length === 0) return;
    const ids = scenarioNodeIds.current;
    scenarioNodeIds.current = [];
    setFailedNodeId(null);
    setBlockedEdgeIdList([]);
    setNodes((current) =>
      current.map((node) =>
        ids.includes(node.id)
          ? { ...node, data: { ...node.data, status: "healthy" } }
          : node,
      ),
    );
  }

  function setNodeStatus(id: string, status: NodeStatus) {
    setNodes((current) =>
      current.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, status } } : node,
      ),
    );
  }

  function handleScenario(next: LabScenario) {
    // Undo whatever the previous scenario did to node statuses first.
    restoreScenarioNodes();
    setScenario(next);

    if (next === "normal") {
      logEvent("Traffic back to normal.");
      return;
    }

    if (next === "spike") {
      const target = nodes.find(
        (node) => node.data.kind === "server" || node.data.kind === "service",
      );
      if (target) {
        scenarioNodeIds.current = [target.id];
        setNodeStatus(target.id, "busy");
        logEvent(
          `Traffic spike: request rate 10× normal. ${target.data.label} is busy.`,
        );
      } else {
        logEvent("Traffic spike: request rate 10× normal.");
      }
      return;
    }

    // Node failure: take down the first server on the canvas.
    const target =
      nodes.find((node) => node.data.kind === "server") ??
      nodes.find((node) => node.data.kind === "service");
    if (!target) {
      logEvent(
        "Node failure requested, but there is no server node on the canvas to fail.",
      );
      return;
    }
    scenarioNodeIds.current = [target.id];
    setFailedNodeId(target.id);
    setBlockedEdgeIdList(blockedEdgeIdsForFailure(edges, target.id));
    setNodeStatus(target.id, "failed");
    const reroute = findReroutePath(nodes, edges, target.id);
    const labelById = new Map(nodes.map((node) => [node.id, node.data.label]));
    const labelOf = (id: string) => labelById.get(id) ?? id;
    if (reroute.path) {
      const path = reroute.path.map(labelOf).join(" → ");
      logEvent(
        `Node failure: ${target.data.label} is down. Traffic reroutes: ${path}.`,
      );
    } else if (reroute.upstreamIds.length === 0) {
      logEvent(
        `Node failure: ${target.data.label} is down. Nothing sends traffic to it, so no traffic needs rerouting; requests to ${target.data.label} will fail.`,
      );
    } else if (reroute.downstreamIds.length === 0) {
      logEvent(
        `Node failure: ${target.data.label} is down. It has no downstream connections, so no traffic needs rerouting; requests to ${target.data.label} will fail.`,
      );
    } else {
      const from = reroute.upstreamIds.map(labelOf).join(", ");
      const to = reroute.downstreamIds.map(labelOf).join(", ");
      logEvent(
        `Node failure: ${target.data.label} is down. No alternate path from ${from} to ${to} — requests to ${target.data.label} will fail.`,
      );
    }
  }

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId) ?? null;

  return {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onReconnect,
    tidyUp,
    view,
    toggleView,
    addNode,
    updateNode,
    deleteNode,
    updateEdge,
    deleteEdge,
    loadFlow,
    undo,
    redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    pushHistory,
    selectedNodeId,
    selectedEdgeId,
    setSelectedNodeId,
    setSelectedEdgeId,
    selectedNode,
    selectedEdge,
    handleSelectionChange,
    handleNodeDragStart,
    handleNodeDragStop,
    fitViewRef,
    fitAllRef,
    refit,
    fitAll,
    playing,
    togglePlaying,
    trafficRate,
    setTrafficRate,
    scenario,
    handleScenario,
    eventLog,
    logEvent,
    failedNodeId,
    blockedEdgeIds,
    capMessage,
  };
}

export type UseLabFlow = ReturnType<typeof useLabFlow>;
