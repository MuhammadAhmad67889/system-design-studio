import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { Zap } from "lucide-react";
import type { PaletteItem } from "@/components/lab/LabPalette";
import type { ReactNode } from "react";
import { useLabFlow } from "@/components/lab/useLabFlow";
import type { LabFlowEdge, LabFlowNode } from "@/lib/lab-flow";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

// The hook's flow state lives in the React Flow store, so the
// provider must wrap it even though no canvas is rendered here.
function wrapper({ children }: { children: ReactNode }) {
  return <ReactFlowProvider>{children}</ReactFlowProvider>;
}

function starterNodes(): LabFlowNode[] {
  const node = (
    id: string,
    label: string,
    kind: LabFlowNode["data"]["kind"],
  ): LabFlowNode => ({
    id,
    type: "lab",
    position: { x: 0, y: 0 },
    data: { label, kind, status: "healthy" },
  });
  return [
    node("node-users", "Users", "client"),
    node("node-lb", "Load Balancer", "lb"),
    node("node-app", "App Server", "server"),
    node("node-app2", "App Server 2", "server"),
    node("node-db", "SQL Database", "db"),
  ];
}

function starterEdges(): LabFlowEdge[] {
  const edge = (id: string, source: string, target: string): LabFlowEdge => ({
    id,
    source,
    target,
    label: "request",
    data: { kind: "request" },
  });
  return [
    edge("e1", "node-users", "node-lb"),
    edge("e2", "node-lb", "node-app"),
    edge("e3", "node-app", "node-db"),
    edge("e4", "node-lb", "node-app2"),
    edge("e5", "node-app2", "node-db"),
  ];
}

const cacheItem: PaletteItem = {
  id: "cache",
  kind: "cache",
  label: "Cache / Redis",
  description: "In-memory store for hot data.",
  capacity: "8 GB",
  icon: Zap,
};

function renderFlow() {
  return renderHook(
    () => useLabFlow({ initialNodes: starterNodes(), initialEdges: starterEdges() }),
    { wrapper },
  );
}

describe("useLabFlow", () => {
  it("adds a node and undoes it", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.addNode(cacheItem);
    });
    expect(result.current.nodes).toHaveLength(6);
    expect(result.current.canUndo).toBe(true);
    act(() => {
      result.current.undo();
    });
    expect(result.current.nodes).toHaveLength(5);
    act(() => {
      result.current.redo();
    });
    expect(result.current.nodes).toHaveLength(6);
  });

  it("seeds the id counter from a loaded flow", () => {
    const { result } = renderFlow();
    const loaded = [
      ...starterNodes(),
      {
        id: "node-105",
        type: "lab" as const,
        position: { x: 0, y: 0 },
        data: { label: "Extra", kind: "server" as const, status: "healthy" as const },
      },
    ];
    act(() => {
      result.current.loadFlow(loaded, starterEdges());
    });
    act(() => {
      result.current.addNode(cacheItem);
    });
    const ids = result.current.nodes.map((node) => node.id);
    expect(ids).toContain("node-106");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reverts a whole multi-keystroke property edit with one undo", () => {
    const { result } = renderFlow();
    // Typing "App Server!" one character at a time, as the
    // properties panel does on every keystroke.
    const typed = "App Server!";
    for (let i = 1; i <= typed.length; i++) {
      act(() => {
        result.current.updateNode("node-app", {
          label: typed.slice(0, i),
        });
      });
    }
    expect(
      result.current.nodes.find((node) => node.id === "node-app")?.data.label,
    ).toBe("App Server!");
    act(() => {
      result.current.undo();
    });
    expect(
      result.current.nodes.find((node) => node.id === "node-app")?.data.label,
    ).toBe("App Server");
  });

  it("starts a fresh undo entry when a different node is edited", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.updateNode("node-app", { label: "App One" });
    });
    act(() => {
      result.current.updateNode("node-db", { label: "DB One" });
    });
    act(() => {
      result.current.undo();
    });
    expect(
      result.current.nodes.find((node) => node.id === "node-db")?.data.label,
    ).toBe("SQL Database");
    expect(
      result.current.nodes.find((node) => node.id === "node-app")?.data.label,
    ).toBe("App One");
    act(() => {
      result.current.undo();
    });
    expect(
      result.current.nodes.find((node) => node.id === "node-app")?.data.label,
    ).toBe("App Server");
  });

  it("rejects self-loops and duplicate connections", () => {
    const { result } = renderFlow();
    const before = result.current.edges.length;
    act(() => {
      result.current.onConnect({
        source: "node-app",
        target: "node-app",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    act(() => {
      result.current.onConnect({
        source: "node-lb",
        target: "node-app",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    expect(result.current.edges).toHaveLength(before);
    expect(result.current.canUndo).toBe(false);
  });

  it("accepts a new connection", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.onConnect({
        source: "node-app",
        target: "node-app2",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    expect(result.current.edges).toHaveLength(6);
    expect(result.current.canUndo).toBe(true);
  });

  it("logs the real reroute path when a spare route exists", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.handleScenario("failure");
    });
    const failed = result.current.nodes.find(
      (node) => node.id === "node-app",
    );
    expect(failed?.data.status).toBe("failed");
    expect(result.current.failedNodeId).toBe("node-app");
    expect(result.current.blockedEdgeIds.has("e2")).toBe(true);
    expect(result.current.blockedEdgeIds.has("e3")).toBe(true);
    expect(result.current.blockedEdgeIds.has("e1")).toBe(false);
    expect(result.current.eventLog[0].message).toContain(
      "Traffic reroutes: Load Balancer → App Server 2 → SQL Database.",
    );
  });

  it("says so honestly when no alternate path exists", () => {
    const { result } = renderFlow();
    // Remove the spare route first, then fail the app server.
    act(() => {
      result.current.deleteEdge("e4");
    });
    act(() => {
      result.current.deleteEdge("e5");
    });
    act(() => {
      result.current.handleScenario("failure");
    });
    expect(result.current.eventLog[0].message).toContain(
      "No alternate path from Load Balancer to SQL Database",
    );
    expect(result.current.eventLog[0].message).toContain("will fail");
  });

  it("restores the failed node when the scenario returns to normal", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.handleScenario("failure");
    });
    expect(result.current.blockedEdgeIds.size).toBeGreaterThan(0);
    act(() => {
      result.current.handleScenario("normal");
    });
    expect(
      result.current.nodes.find((node) => node.id === "node-app")?.data.status,
    ).toBe("healthy");
    expect(result.current.blockedEdgeIds.size).toBe(0);
    expect(result.current.eventLog[0].message).toBe("Traffic back to normal.");
  });

  it("updates an edge kind and keeps it undoable", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.updateEdge("e2", { kind: "async" });
    });
    expect(
      result.current.edges.find((edge) => edge.id === "e2")?.data?.kind,
    ).toBe("async");
    // The label is untouched by a kind-only patch.
    expect(
      result.current.edges.find((edge) => edge.id === "e2")?.label,
    ).toBe("request");
    act(() => {
      result.current.undo();
    });
    expect(
      result.current.edges.find((edge) => edge.id === "e2")?.data?.kind,
    ).toBe("request");
  });

  it("updates an edge label through the same patch", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.updateEdge("e2", { label: "HTTP requests" });
    });
    expect(
      result.current.edges.find((edge) => edge.id === "e2")?.label,
    ).toBe("HTTP requests");
  });

  it("reconnects an edge onto a new target", () => {
    const { result } = renderFlow();
    const oldEdge = result.current.edges.find((edge) => edge.id === "e2")!;
    act(() => {
      result.current.onReconnect(oldEdge, {
        source: "node-lb",
        target: "node-db",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    const moved = result.current.edges.find((edge) => edge.id === "e2");
    expect(moved?.target).toBe("node-db");
    expect(result.current.edges).toHaveLength(5);
    expect(result.current.canUndo).toBe(true);
  });

  it("rejects a reconnect that would self-loop or duplicate", () => {
    const { result } = renderFlow();
    const oldEdge = result.current.edges.find((edge) => edge.id === "e2")!;
    act(() => {
      result.current.onReconnect(oldEdge, {
        source: "node-lb",
        target: "node-lb",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    act(() => {
      result.current.onReconnect(oldEdge, {
        source: "node-users",
        target: "node-lb",
        sourceHandle: null,
        targetHandle: null,
      });
    });
    const kept = result.current.edges.find((edge) => edge.id === "e2");
    expect(kept?.source).toBe("node-lb");
    expect(kept?.target).toBe("node-app");
    expect(result.current.canUndo).toBe(false);
  });

  it("tidies the canvas left to right and undoes it", () => {
    const { result } = renderFlow();
    act(() => {
      result.current.tidyUp();
    });
    const byId = new Map(
      result.current.nodes.map((node) => [node.id, node.position.x]),
    );
    expect(byId.get("node-users")).toBeLessThan(byId.get("node-lb")!);
    expect(byId.get("node-lb")).toBeLessThan(byId.get("node-app")!);
    expect(result.current.canUndo).toBe(true);
    act(() => {
      result.current.undo();
    });
    expect(
      result.current.nodes.find((node) => node.id === "node-users")?.position,
    ).toEqual({ x: 0, y: 0 });
  });

  it("starts in iso view and toggles to 2d", () => {
    const { result } = renderFlow();
    expect(result.current.view).toBe("iso");
    act(() => {
      result.current.toggleView();
    });
    expect(result.current.view).toBe("2d");
  });
});
