import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LabProperties from "./LabProperties";
import type { LabFlowNode } from "./LabCanvas";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

function selectedNode(): LabFlowNode {
  return {
    id: "node-1",
    type: "lab",
    position: { x: 0, y: 0 },
    data: {
      label: "App Server",
      kind: "server",
      description: "Runs the app.",
      capacity: { value: 4, unit: "vCPU" },
      latencyMs: 20,
      availabilityPct: 99.9,
      replicas: 2,
      region: "eu-west-1",
      maxConnections: 1000,
      failureBehaviour: "retry",
      rateLimitRps: 5000,
      requiresAuth: true,
      isPublic: false,
      backupEnabled: true,
      customProperties: { team: "platform" },
      status: "healthy",
    },
  };
}

describe("LabProperties", () => {
  it("shows structured capacity as a number plus its unit", () => {
    render(
      <LabProperties
        selectedNode={selectedNode()}
        selectedEdge={null}
        onUpdateNode={vi.fn()}
        onDeleteNode={vi.fn()}
        onUpdateEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
      />,
    );
    const value = screen.getByLabelText("Capacity value") as HTMLInputElement;
    expect(value.value).toBe("4");
    const unit = screen.getByLabelText("Capacity unit") as HTMLSelectElement;
    expect(unit.value).toBe("vCPU");
  });

  it("shows latency, availability, replicas, region, connections, failure behaviour and rate limit", () => {
    render(
      <LabProperties
        selectedNode={selectedNode()}
        selectedEdge={null}
        onUpdateNode={vi.fn()}
        onDeleteNode={vi.fn()}
        onUpdateEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
      />,
    );
    expect(
      (screen.getByLabelText("Latency in milliseconds") as HTMLInputElement).value,
    ).toBe("20");
    expect(
      (screen.getByLabelText("Availability percent") as HTMLInputElement).value,
    ).toBe("99.9");
    expect(
      (screen.getByLabelText("Replica count") as HTMLInputElement).value,
    ).toBe("2");
    expect(screen.getByDisplayValue("eu-west-1")).toBeDefined();
    expect(
      (screen.getByLabelText("Maximum connections") as HTMLInputElement).value,
    ).toBe("1000");
    expect(screen.getByDisplayValue("Retry")).toBeDefined();
    expect(
      (
        screen.getByLabelText(
          "Rate limit in requests per second",
        ) as HTMLInputElement
      ).value,
    ).toBe("5000");
  });

  it("shows the auth, public and backup flags and custom properties", () => {
    const { container } = render(
      <LabProperties
        selectedNode={selectedNode()}
        selectedEdge={null}
        onUpdateNode={vi.fn()}
        onDeleteNode={vi.fn()}
        onUpdateEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
      />,
    );
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(3);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect((checkboxes[2] as HTMLInputElement).checked).toBe(true);
    expect(
      screen.getByLabelText("Remove custom property team"),
    ).toBeDefined();
    expect(document.body.textContent).toContain("platform");
  });

  it("shows a plain hint when nothing is selected", () => {
    render(
      <LabProperties
        selectedNode={null}
        selectedEdge={null}
        onUpdateNode={vi.fn()}
        onDeleteNode={vi.fn()}
        onUpdateEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
      />,
    );
    expect(screen.getByText(/Select a node or an edge/)).toBeDefined();
  });
});
