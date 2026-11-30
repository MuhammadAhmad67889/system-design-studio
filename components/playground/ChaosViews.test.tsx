import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { usePlaygroundStore } from "@/store/playground-store";
import { ChaosControls } from "@/components/playground/ChaosControls";
import { ChaosComparison } from "@/components/playground/ChaosComparison";
import { ChaosReport } from "@/components/playground/ChaosReport";

function store() {
  return usePlaygroundStore.getState();
}

/** Advance the store by `seconds` of wall time at speed 1. */
function advanceSeconds(seconds: number): void {
  for (let i = 0; i < seconds; i += 1) {
    store().advance(1);
  }
}

beforeEach(() => {
  store().setScenario("baseline");
  store().setMaxDurationSec(300);
  store().reset();
});

afterEach(cleanup);

/** A finished database-crash experiment, with its recorded run. */
function finishedExperiment() {
  store().play();
  advanceSeconds(5);
  store().startExperiment({
    type: "database-crash",
    targetNodeId: "db",
    targetEdgeId: null,
    severity: 1,
    durationSec: 10,
  });
  advanceSeconds(15);
  const experiment = store().experiments[0]!;
  expect(experiment.status).toBe("ended");
  return experiment;
}

describe("ChaosControls", () => {
  it("offers every failure type, a target, severity, duration, and a start button", () => {
    render(<ChaosControls />);
    expect(screen.getByText("Experiment controls")).toBeTruthy();
    const typeSelect = screen.getByLabelText("Failure type");
    expect(typeSelect.querySelectorAll("option")).toHaveLength(18);
    expect(screen.getByText("Database crash")).toBeTruthy();
    expect(screen.getByLabelText("Target node")).toBeTruthy();
    expect(screen.getByText("Duration")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Start experiment" }),
    ).toBeTruthy();
    expect(screen.getByText("None. The system is healthy.")).toBeTruthy();
  });

  it("shows the saturation model note when a saturation type is picked", () => {
    render(<ChaosControls />);
    const typeSelect = screen.getByLabelText(
      "Failure type",
    ) as HTMLSelectElement;
    expect(
      screen.queryByText(/modelled as reduced serving capacity/i),
    ).toBeNull();
    fireEvent.change(typeSelect, { target: { value: "cpu-saturation" } });
    expect(
      screen.getByText(/modelled as reduced serving capacity/i),
    ).toBeTruthy();
  });

  it("shows a running experiment with its remaining time and a stop button", () => {
    store().play();
    advanceSeconds(2);
    store().startExperiment({
      type: "cache-crash",
      targetNodeId: "cache",
      targetEdgeId: null,
      severity: 1,
      durationSec: 30,
    });
    render(<ChaosControls />);
    expect(screen.getByText("Running now")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Stop experiment" }),
    ).toBeTruthy();
    expect(screen.getByText("Start experiment")).toHaveProperty("disabled", true);
  });
});

describe("ChaosComparison", () => {
  it("shows the before, during, and after columns with the baseline time labelled", () => {
    const experiment = finishedExperiment();
    render(<ChaosComparison experiment={experiment} />);
    expect(screen.getByText("Before / after comparison")).toBeTruthy();
    expect(screen.getByText(/baseline t=5\.0s/)).toBeTruthy();
    expect(screen.getByText("Before")).toBeTruthy();
    expect(screen.getByText("During")).toBeTruthy();
    expect(screen.getByText("After")).toBeTruthy();
    expect(screen.getByText("Error rate")).toBeTruthy();
    expect(screen.getByText("Latency")).toBeTruthy();
    expect(screen.getByText("Throughput")).toBeTruthy();
    expect(screen.getByText("Queue depth")).toBeTruthy();
  });

  it("prints each unit once in the Change column (no '+53 ms ms')", () => {
    const experiment = finishedExperiment();
    render(<ChaosComparison experiment={experiment} />);
    // The change cell formats the delta with its unit already attached;
    // appending the unit again used to print "+53 ms ms" / "0 waiting waiting".
    expect(screen.queryByText(/ms ms/)).toBeNull();
    expect(screen.queryByText(/req\/s req\/s/)).toBeNull();
    expect(screen.queryByText(/waiting waiting/)).toBeNull();
    expect(screen.queryByText(/% points/)).toBeNull();
    const latencyRow = screen.getByText("Latency").closest("tr")!;
    const changeCell = latencyRow.querySelector("td:last-child")!;
    expect(changeCell.textContent).toMatch(/^[+-]?\d+ ms$/);
  });

  it("says plainly that there is no experiment yet", () => {
    render(<ChaosComparison experiment={null} />);
    expect(screen.getByText(/No experiment yet/)).toBeTruthy();
  });
});

describe("ChaosReport", () => {
  it("shows the architecture, the impact, and lessons computed from the run", () => {
    const experiment = finishedExperiment();
    render(<ChaosReport experiment={experiment} />);
    expect(screen.getByText("Experiment report")).toBeTruthy();
    expect(screen.getByText("Initial architecture")).toBeTruthy();
    expect(screen.getByText("Injected failure")).toBeTruthy();
    expect(screen.getByText("What happened")).toBeTruthy();
    expect(screen.getByText("Requests impacted")).toBeTruthy();
    expect(screen.getByText("Lessons learned")).toBeTruthy();
    // The lessons carry the recorded numbers, not canned text.
    expect(screen.getByText(/Latency rose from/)).toBeTruthy();
    expect(screen.getByText(/failed requests in total/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Export report (JSON)" }),
    ).toBeTruthy();
  });
});
