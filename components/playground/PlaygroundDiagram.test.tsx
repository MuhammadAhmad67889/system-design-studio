import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PlaygroundDiagram } from "@/components/playground/PlaygroundDiagram";
import { createEngine, engineTick } from "@/lib/engine/runtime";
import { buildViewModel } from "@/lib/engine/adapter";
import { createPartition } from "@/lib/engine/network";
import { defaultPlaygroundTopology, type Topology } from "@/lib/engine/topology";
import { DEFAULT_PARAMS, deriveMetrics } from "@/lib/engine/model";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

/** Render the diagram for an engine at its initial state. */
function renderForTopology(topology: Topology) {
  const engine = createEngine(topology, DEFAULT_PARAMS, "baseline");
  const metrics = deriveMetrics(engine.state, DEFAULT_PARAMS);
  const viewModel = buildViewModel({
    topology,
    nodes: engine.nodes,
    state: engine.state,
    metrics,
  });
  render(
    <PlaygroundDiagram viewModel={viewModel} playing={false} speed={1} />,
  );
  return engine;
}

describe("PlaygroundDiagram", () => {
  it("renders the default topology's node labels, not a hard-coded chain", () => {
    renderForTopology(defaultPlaygroundTopology());
    for (const label of [
      "Users",
      "Load Balancer",
      "Queue",
      "App Servers",
      "Database",
      "Cache",
    ]) {
      // The label appears twice: once on the diagram node, once in
      // the Focus select's options.
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }
    for (const edgeLabel of ["requests", "queued", "served", "reads / writes", "cache reads"]) {
      expect(screen.getByText(edgeLabel)).toBeTruthy();
    }
  });

  it("renders whatever topology it is given, at the topology's positions", () => {
    const topology: Topology = {
      nodes: [
        {
          id: "a",
          type: "client",
          label: "Edge Client",
          x: 5,
          y: 5,
          capacityRps: 0,
          latencyMs: 0,
          failure: { canFail: false },
          config: {},
        },
        {
          id: "b",
          type: "database",
          label: "Only Database",
          x: 300,
          y: 200,
          capacityRps: 0,
          latencyMs: 0,
          failure: { canFail: true },
          config: {},
        },
      ],
      edges: [
        { id: "e-a-b", from: "a", to: "b", label: "direct", latencyMs: 0, lossRate: 0 },
      ],
    };
    renderForTopology(topology);
    expect(screen.getAllByText("Edge Client").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Only Database").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("direct")).toBeTruthy();
    // The old hard-coded chain is gone: none of its labels appear.
    expect(screen.queryByText("Load Balancer")).toBeNull();
    expect(screen.queryByText("App Servers")).toBeNull();
    expect(screen.queryByText("Queue")).toBeNull();
  });

  it("shows the database as failed when the engine says it failed", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "db-failure");
    let current = engine;
    // Run to t=15s, inside the 10–30s failure window.
    for (let i = 0; i < 300; i += 1) {
      current = engineTick(current, 0.05);
    }
    const metrics = deriveMetrics(current.state, DEFAULT_PARAMS);
    render(
      <PlaygroundDiagram
        viewModel={buildViewModel({
          topology: current.topology,
          nodes: current.nodes,
          state: current.state,
          metrics,
        })}
        playing={false}
        speed={1}
      />,
    );
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: /database is down/i,
      }),
    ).toBeTruthy();
  });

  it("grows queue marks with the measured queue depth", () => {
    const engine = createEngine(
      defaultPlaygroundTopology(),
      { ...DEFAULT_PARAMS, offeredRps: 500 },
      "server-overload",
    );
    let current = engine;
    for (let i = 0; i < 200; i += 1) {
      current = engineTick(current, 0.05);
    }
    const metrics = deriveMetrics(current.state, DEFAULT_PARAMS);
    const { container } = render(
      <PlaygroundDiagram
        viewModel={buildViewModel({
          topology: current.topology,
          nodes: current.nodes,
          state: current.state,
          metrics,
        })}
        playing={false}
        speed={1}
      />,
    );
    expect(current.state.queueDepth).toBe(500);
    expect(container.querySelectorAll('[data-testid="queue-mark"]').length).toBe(5);
  });

  it("draws a partitioned edge as blocked, and the flat view shows the same nodes", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const partitioned = {
      ...engine,
      partitions: [createPartition("e-queue-servers", 0)],
    };
    let current = partitioned;
    for (let i = 0; i < 20; i += 1) {
      current = engineTick(current, 0.05);
    }
    const metrics = deriveMetrics(current.state, DEFAULT_PARAMS);
    const viewModel = buildViewModel({
      topology: current.topology,
      nodes: current.nodes,
      state: current.state,
      metrics,
      partitions: current.partitions,
    });
    // The adapter marks the partitioned edge blocked.
    expect(
      viewModel.edges.find((edge) => edge.id === "e-queue-servers")?.blocked,
    ).toBe(true);
    const { container } = render(
      <PlaygroundDiagram viewModel={viewModel} playing={false} speed={1} />,
    );
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="blocked-edge"]').length).toBeGreaterThan(0);
    // The flat (2D) renderer reads the same view model: same
    // nodes, same blocked edge.
    fireEvent.click(screen.getByRole("button", { name: "Flat (2D)" }));
    expect(screen.getAllByText("App Servers").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="blocked-edge"]').length).toBeGreaterThan(0);
  });
});

describe("PlaygroundDiagram fit and focus", () => {
  it("fits the whole topology by default and zooms in on Zoom in", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    expect(svg.getAttribute("viewBox")).toBe("0 0 720 340");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const width = Number(svg.getAttribute("viewBox")!.split(" ")[2]);
    expect(width).toBeLessThan(720);
  });

  it("focuses the chosen node and returns with Fit to view", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    fireEvent.change(screen.getByLabelText("Focus"), {
      target: { value: "servers" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Focus node" }));
    const parts = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(parts[2]).toBeCloseTo(300);
    // App Servers centre is (625, 80): the focused view is centred on it.
    expect(parts[0]! + parts[2]! / 2).toBeCloseTo(625);
    expect(parts[1]! + parts[3]! / 2).toBeCloseTo(80);
    fireEvent.click(screen.getByRole("button", { name: "Fit to view" }));
    expect(svg.getAttribute("viewBox")).toBe("0 0 720 340");
  });

  it("focuses a node when the node itself is clicked", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    fireEvent.click(screen.getByTestId("diagram-node-db"));
    const parts = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(parts[2]).toBeCloseTo(300);
    // Database centre is (445, 270).
    expect(parts[0]! + parts[2]! / 2).toBeCloseTo(445);
    expect(parts[1]! + parts[3]! / 2).toBeCloseTo(270);
  });
});

describe("PlaygroundDiagram drag to pan", () => {
  it("pans the view when dragged, after zooming in", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const before = svg.getAttribute("viewBox")!;
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
    expect(svg.getAttribute("viewBox")).not.toBe(before);
  });

  it("a drag that ends on a node does not also focus that node", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const afterZoom = svg.getAttribute("viewBox")!;
    // Drag across the Database node, then let the click through.
    fireEvent.pointerDown(svg, { clientX: 400, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
    const afterDrag = svg.getAttribute("viewBox")!;
    expect(afterDrag).not.toBe(afterZoom);
    fireEvent.click(screen.getByTestId("diagram-node-db"));
    // The click after the drag is ignored: the view stays panned,
    // it does not jump to the 300-wide focus view.
    expect(svg.getAttribute("viewBox")).toBe(afterDrag);
  });

  it("a plain tap on a node still focuses it after a drag elsewhere", () => {
    renderForTopology(defaultPlaygroundTopology());
    const svg = screen.getByTestId("playground-diagram");
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
    // A real tap starts with its own pointerdown, which clears the
    // drag flag — so the tap focuses the node as usual.
    const node = screen.getByTestId("diagram-node-db");
    fireEvent.pointerDown(node, { clientX: 400, clientY: 200, pointerId: 2 });
    fireEvent.pointerUp(node, { pointerId: 2 });
    fireEvent.click(node);
    const parts = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(parts[2]).toBeCloseTo(300);
    expect(parts[0]! + parts[2]! / 2).toBeCloseTo(445);
  });
});
