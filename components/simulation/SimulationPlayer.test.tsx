import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SimulationPlayer } from "@/components/simulation/SimulationPlayer";
import { MetricStrip } from "@/components/simulation/MetricStrip";
import { useSimulationStore } from "@/store/simulation-store";
import type { Lesson } from "@/lib/types";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

function resetStore() {
  useSimulationStore.setState({
    step: 0,
    stepCount: 1,
    playing: false,
    speed: 1,
  });
}

// jsdom has no matchMedia, but the player reads the system
// reduced-motion setting through it. Motion is off in these tests.
function stubMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const lesson: Lesson = {
  id: "test-lesson",
  chapterId: "test-chapter",
  number: 1,
  title: "Test Lesson",
  durationMin: 5,
  difficulty: "Beginner",
  intro: "A test lesson.",
  objectives: ["Check the player"],
  steps: [
    {
      id: "step-1",
      title: "First step",
      explanation: "The first step explains the start.",
      metrics: [{ label: "Latency", value: "10ms" }],
      changed: [],
      takeaway: "Start small.",
      diagram: {
        nodes: [
          {
            id: "user",
            kind: "user",
            label: "User",
            x: 20,
            y: 150,
          },
        ],
        edges: [],
        caption: "One user, nothing else yet.",
      },
    },
    {
      id: "step-2",
      title: "Second step",
      explanation: "The second step explains the end.",
      metrics: [{ label: "Latency", value: "20ms" }],
      changed: ["A server joined."],
      takeaway: "Finish strong.",
      diagram: {
        nodes: [
          {
            id: "user",
            kind: "user",
            label: "User",
            x: 20,
            y: 150,
          },
        ],
        edges: [],
        caption: "Still one user, one step later.",
      },
    },
  ],
  summary: "Two steps, one user.",
};

describe("SimulationPlayer", () => {
  beforeEach(() => {
    resetStore();
    stubMatchMedia();
  });

  it("offers speeds 0.5x, 1x, 2x and 3x", () => {
    render(<SimulationPlayer lesson={lesson} />);
    const select = screen.getByLabelText("Speed") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([
      "0.5",
      "1",
      "2",
      "3",
    ]);
  });

  it("shows 2.6s per step at the default 1x speed", () => {
    render(<SimulationPlayer lesson={lesson} />);
    expect(screen.getByText("2.6s per step at 1x")).toBeTruthy();
  });

  it("updates the per-step time when the speed changes", () => {
    render(<SimulationPlayer lesson={lesson} />);
    const select = screen.getByLabelText("Speed");
    fireEvent.change(select, { target: { value: "2" } });
    expect(screen.getByText("1.3s per step at 2x")).toBeTruthy();
    fireEvent.change(select, { target: { value: "0.5" } });
    expect(screen.getByText("5.2s per step at 0.5x")).toBeTruthy();
  });

  it("renders a step scrubber bounded by the step count", () => {
    render(<SimulationPlayer lesson={lesson} />);
    const scrubber = screen.getByLabelText("Go to step") as HTMLInputElement;
    expect(scrubber.type).toBe("range");
    expect(scrubber.min).toBe("0");
    expect(scrubber.max).toBe("1");
    expect(scrubber.value).toBe("0");
    expect(scrubber.getAttribute("aria-valuetext")).toBe("First step");
  });

  it("jumps to the chosen step from the scrubber", () => {
    render(<SimulationPlayer lesson={lesson} />);
    const scrubber = screen.getByLabelText("Go to step");
    fireEvent.change(scrubber, { target: { value: "1" } });
    expect(screen.getByText("Step 2 of 2")).toBeTruthy();
    expect(screen.getByText("Second step")).toBeTruthy();
  });

  it("defaults to the isometric view and switches to 2D", () => {
    render(<SimulationPlayer lesson={lesson} />);
    const twoD = screen.getByLabelText("2D view");
    const iso = screen.getByLabelText("Isometric view");
    expect(iso.getAttribute("aria-pressed")).toBe("true");
    expect(twoD.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(twoD);
    expect(twoD.getAttribute("aria-pressed")).toBe("true");
    expect(iso.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("MetricStrip", () => {
  it("renders duplicate labels without a key warning", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <MetricStrip
        metrics={[
          { label: "Latency", value: "10ms" },
          { label: "Latency", value: "20ms" },
        ]}
      />,
    );
    expect(screen.getByText("10ms")).toBeTruthy();
    expect(screen.getByText("20ms")).toBeTruthy();
    expect(screen.getAllByText("Latency").length).toBe(2);
    expect(
      errorSpy.mock.calls.some((call) =>
        String(call[0]).includes("unique \"key\""),
      ),
    ).toBe(false);
    errorSpy.mockRestore();
  });
});
