import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DiagramCanvas } from "@/components/simulation/DiagramCanvas";
import type { DiagramConfig } from "@/lib/types";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

const diagram: DiagramConfig = {
  nodes: [
    {
      id: "user",
      kind: "user",
      label: "User",
      sublabel: "Browser",
      x: 20,
      y: 150,
    },
    {
      id: "server",
      kind: "server",
      label: "Web Server",
      sublabel: "Node.js",
      x: 280,
      y: 150,
    },
    {
      id: "db",
      kind: "db",
      label: "Database",
      sublabel: "Postgres",
      x: 520,
      y: 150,
      status: "healthy",
    },
  ],
  edges: [
    { from: "user", to: "server", label: "GET /" },
    { from: "server", to: "db", label: "SELECT" },
  ],
  activeNodeIds: ["server"],
  activeEdgeIds: ["user->server"],
  caption:
    "A user request travels from the browser to the web server and then to the database.",
};

describe("DiagramCanvas", () => {
  it("renders every node label", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    expect(screen.getByText("User")).toBeTruthy();
    expect(screen.getByText("Web Server")).toBeTruthy();
    expect(screen.getByText("Database")).toBeTruthy();
  });

  it("renders the caption as visible text", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    expect(
      screen.getByText(
        "A user request travels from the browser to the web server and then to the database.",
        { selector: "figcaption" },
      ),
    ).toBeTruthy();
  });

  it("renders a particle circle on the active edge", () => {
    const { container } = render(<DiagramCanvas diagram={diagram} playing />);
    const particle = container.querySelector('[data-testid="sim-particle"]');
    expect(particle).not.toBeNull();
    expect(particle?.tagName.toLowerCase()).toBe("circle");
    expect(particle?.querySelector("animateMotion")).not.toBeNull();
  });

  it("renders no particle when no edge is active", () => {
    const idle: DiagramConfig = { ...diagram, activeEdgeIds: [] };
    const { container } = render(
      <DiagramCanvas diagram={idle} playing={false} />,
    );
    expect(container.querySelector('[data-testid="sim-particle"]')).toBeNull();
  });

  it("shows a text label for a failed node, not just a coloured dot", () => {
    const failing: DiagramConfig = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === "db" ? { ...node, status: "failed" as const } : node,
      ),
    };
    render(<DiagramCanvas diagram={failing} playing={false} />);
    expect(screen.getByText("Failed")).toBeTruthy();
  });

  it("never squishes text with a textLength attribute", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing={false} />,
    );
    expect(container.querySelectorAll("text[textLength]").length).toBe(0);
  });

  it("wraps a long label onto two lines instead of squeezing it", () => {
    const wrapping: DiagramConfig = {
      nodes: [
        {
          id: "replica",
          kind: "db",
          label: "Replica → Primary",
          x: 20,
          y: 150,
        },
        { id: "kv", kind: "db", label: "Key-Value Store", x: 280, y: 150 },
      ],
      edges: [],
      caption: "Wrapping check.",
    };
    render(<DiagramCanvas diagram={wrapping} playing={false} />);
    // "Replica → Primary" is 148px at 14px bold in a 134px inner width,
    // so it wraps; "Key-Value Store" is 130px and stays on one line.
    expect(screen.getByText("Replica →")).toBeTruthy();
    expect(screen.getByText("Primary")).toBeTruthy();
    expect(screen.getByText("Key-Value Store")).toBeTruthy();
  });

  it("keeps every node rect inside the 720x400 viewBox", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing={false} />,
    );
    // Node boxes are exactly 150x100; the active-node halo is 158x108.
    const nodeRects = [...container.querySelectorAll("rect")].filter(
      (rect) =>
        rect.getAttribute("width") === "150" &&
        rect.getAttribute("height") === "100",
    );
    expect(nodeRects.length).toBe(diagram.nodes.length);
    for (const rect of nodeRects) {
      const x = Number(rect.getAttribute("x"));
      const y = Number(rect.getAttribute("y"));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + 150).toBeLessThanOrEqual(720);
      expect(y + 100).toBeLessThanOrEqual(400);
    }
  });

  it("draws the isometric slab inside each node footprint by default", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing={false} />,
    );
    const tops = [...container.querySelectorAll('[data-testid="slab-top"]')];
    const sides = [...container.querySelectorAll('[data-testid="slab-side"]')];
    expect(tops.length).toBe(diagram.nodes.length);
    expect(sides.length).toBe(diagram.nodes.length);
    for (const [index, node] of diagram.nodes.entries()) {
      for (const polygon of [tops[index], sides[index]]) {
        const points = polygon
          .getAttribute("points")
          ?.split(" ")
          .map((pair) => pair.split(",").map(Number));
        expect(points?.length).toBe(4);
        for (const [x, y] of points ?? []) {
          expect(x).toBeGreaterThanOrEqual(node.x);
          expect(x).toBeLessThanOrEqual(node.x + 150);
          expect(y).toBeGreaterThanOrEqual(node.y);
          expect(y).toBeLessThanOrEqual(node.y + 100);
        }
      }
    }
  });

  it("renders the flat rect with no slab in 2D mode", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing={false} view="2d" />,
    );
    expect(
      container.querySelector('[data-testid="slab-top"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="slab-side"]'),
    ).toBeNull();
    const nodeRects = [...container.querySelectorAll("rect")].filter(
      (rect) =>
        rect.getAttribute("width") === "150" &&
        rect.getAttribute("height") === "100",
    );
    expect(nodeRects.length).toBe(diagram.nodes.length);
  });

  it("carries a forward and a return particle on the active edge", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing speed={2} />,
    );
    const forward = container.querySelector('[data-testid="sim-particle"]');
    const back = container.querySelector(
      '[data-testid="sim-particle-return"]',
    );
    expect(forward).not.toBeNull();
    expect(back).not.toBeNull();
    // Request travels in amber, the response comes back in cobalt.
    expect(forward?.getAttribute("fill")).toBe("var(--amber)");
    expect(back?.getAttribute("fill")).toBe("var(--accent)");
    expect(forward?.getAttribute("fill")).not.toBe(
      back?.getAttribute("fill"),
    );
    // At speed 2 the 2.4s base duration halves to 1.2s, and the
    // return particle starts halfway through the cycle.
    const forwardMotion = forward?.querySelector("animateMotion");
    const backMotion = back?.querySelector("animateMotion");
    expect(forwardMotion?.getAttribute("dur")).toBe("1.2s");
    expect(backMotion?.getAttribute("dur")).toBe("1.2s");
    expect(backMotion?.getAttribute("begin")).toBe("-0.6s");
    // The return path runs the other way: it starts at the server.
    expect(backMotion?.getAttribute("path")).toContain("M 355 200");
  });

  it("dims an edge out of a failed node unless the edge is active", () => {
    const failing: DiagramConfig = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === "server" ? { ...node, status: "failed" as const } : node,
      ),
      activeEdgeIds: [],
    };
    const { container } = render(
      <DiagramCanvas diagram={failing} playing={false} />,
    );
    // Edge lines carry the arrow marker; lucide icons contain
    // <line> elements too, so the marker is what picks edges out.
    const lines = [
      ...container.querySelectorAll('line[marker-end="url(#sim-arrow)"]'),
    ];
    expect(lines.length).toBe(2);
    // user->server leaves a healthy node: full strength.
    expect(lines[0].parentElement?.getAttribute("opacity")).toBeNull();
    // server->db leaves the failed server: dimmed.
    expect(lines[1].parentElement?.getAttribute("opacity")).toBe("0.35");

    const { container: activeContainer } = render(
      <DiagramCanvas
        diagram={{ ...failing, activeEdgeIds: ["server->db"] }}
        playing={false}
      />,
    );
    const activeLines = [
      ...activeContainer.querySelectorAll(
        'line[marker-end="url(#sim-arrow)"]',
      ),
    ];
    expect(activeLines[1].parentElement?.getAttribute("opacity")).toBeNull();
  });

  it("shows a pulsing ring on degraded and failed nodes only", () => {
    const failing: DiagramConfig = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === "db" ? { ...node, status: "degraded" as const } : node,
      ),
    };
    const { container } = render(
      <DiagramCanvas diagram={failing} playing={false} />,
    );
    const ring = container.querySelector('[data-testid="health-ring"]');
    expect(ring).not.toBeNull();
    expect(ring?.getAttribute("class")).toContain("sim-pulse");
    expect(screen.getByText("Degraded")).toBeTruthy();

    const { container: healthyContainer } = render(
      <DiagramCanvas diagram={diagram} playing={false} />,
    );
    expect(
      healthyContainer.querySelector('[data-testid="health-ring"]'),
    ).toBeNull();
  });

  it("shows one queue mark idle and three when the queue is active", () => {
    const queueDiagram: DiagramConfig = {
      nodes: [
        { id: "user", kind: "user", label: "User", x: 20, y: 150 },
        { id: "queue", kind: "queue", label: "Queue", x: 280, y: 150 },
        { id: "worker", kind: "server", label: "Worker", x: 520, y: 150 },
      ],
      edges: [
        { from: "user", to: "queue" },
        { from: "queue", to: "worker" },
      ],
      caption: "Queue check.",
    };
    const { container, unmount } = render(
      <DiagramCanvas diagram={queueDiagram} playing={false} />,
    );
    expect(
      container.querySelectorAll('[data-testid="queue-mark"]').length,
    ).toBe(1);
    unmount();

    const activeByNode = render(
      <DiagramCanvas
        diagram={{ ...queueDiagram, activeNodeIds: ["queue"] }}
        playing={false}
      />,
    );
    expect(
      activeByNode.container.querySelectorAll('[data-testid="queue-mark"]')
        .length,
    ).toBe(3);
    activeByNode.unmount();

    // Active through an edge counts too: the queue is on user->queue.
    const activeByEdge = render(
      <DiagramCanvas
        diagram={{ ...queueDiagram, activeEdgeIds: ["user->queue"] }}
        playing={false}
      />,
    );
    expect(
      activeByEdge.container.querySelectorAll('[data-testid="queue-mark"]')
        .length,
    ).toBe(3);
  });

  it("fills nodes from the diagram CSS variables, not fixed colours", () => {
    const { container } = render(
      <DiagramCanvas diagram={diagram} playing={false} />,
    );
    const nodeRects = [...container.querySelectorAll("rect")].filter(
      (rect) =>
        rect.getAttribute("width") === "150" &&
        rect.getAttribute("height") === "100",
    );
    expect(nodeRects.length).toBe(diagram.nodes.length);
    for (const rect of nodeRects) {
      expect(rect.getAttribute("fill")).toMatch(/^var\(--diagram-fill-/);
    }
  });

  it("renders the new node kinds with their own variable fills", () => {
    const kinds: DiagramConfig = {
      nodes: [
        { id: "redis", kind: "redis", label: "Redis", x: 20, y: 20 },
        { id: "kafka", kind: "kafka", label: "Kafka", x: 200, y: 20 },
        { id: "k8s", kind: "k8s", label: "Kubernetes", x: 380, y: 20 },
        { id: "docker", kind: "docker", label: "Docker", x: 20, y: 150 },
        {
          id: "monitoring",
          kind: "monitoring",
          label: "Monitoring",
          x: 200,
          y: 150,
        },
        { id: "security", kind: "security", label: "WAF", x: 380, y: 150 },
      ],
      edges: [],
      caption: "New kinds check.",
    };
    const { container } = render(
      <DiagramCanvas diagram={kinds} playing={false} />,
    );
    expect(screen.getByText("Redis")).toBeTruthy();
    expect(screen.getByText("Kafka")).toBeTruthy();
    expect(screen.getByText("Kubernetes")).toBeTruthy();
    expect(screen.getByText("Docker")).toBeTruthy();
    expect(screen.getByText("Monitoring")).toBeTruthy();
    expect(screen.getByText("WAF")).toBeTruthy();
    const nodeRects = [...container.querySelectorAll("rect")].filter(
      (rect) =>
        rect.getAttribute("width") === "150" &&
        rect.getAttribute("height") === "100",
    );
    expect(nodeRects.length).toBe(6);
    expect(
      nodeRects.map((rect) => rect.getAttribute("fill")),
    ).toEqual([
      "var(--diagram-fill-redis)",
      "var(--diagram-fill-kafka)",
      "var(--diagram-fill-k8s)",
      "var(--diagram-fill-docker)",
      "var(--diagram-fill-monitoring)",
      "var(--diagram-fill-security)",
    ]);
  });
});

describe("DiagramCanvas mobile layout", () => {
  it("does not force a 600px minimum width that crops the diagram on a phone", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    const svg = screen.getByTestId("lesson-diagram");
    expect(svg.getAttribute("class")).not.toContain("min-w-[600px]");
    expect(svg.getAttribute("class")).toContain("w-full");
  });

  it("gives the zoom controls a touch-sized height", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    for (const name of ["Zoom in", "Zoom out", "Reset view"]) {
      expect(
        screen.getByRole("button", { name }).getAttribute("class"),
      ).toContain("min-h-10");
    }
  });
});

describe("DiagramCanvas zoom and pan", () => {
  it("zooms in on the Zoom in button and back out with Reset view", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    const svg = screen.getByTestId("lesson-diagram");
    expect(svg.getAttribute("viewBox")).toBe("0 0 720 400");
    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const zoomed = svg.getAttribute("viewBox")!;
    const width = Number(zoomed.split(" ")[2]);
    expect(width).toBeLessThan(720);
    expect(screen.getByText("125%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset view" }));
    expect(svg.getAttribute("viewBox")).toBe("0 0 720 400");
  });

  it("zooms out no further than the whole diagram", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    const svg = screen.getByTestId("lesson-diagram");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(svg.getAttribute("viewBox")).toBe("0 0 720 400");
  });

  it("pans the view when dragged", () => {
    render(<DiagramCanvas diagram={diagram} playing={false} />);
    const svg = screen.getByTestId("lesson-diagram");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const before = svg.getAttribute("viewBox")!;
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
    expect(svg.getAttribute("viewBox")).not.toBe(before);
  });
});
