import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MetricStrip } from "@/components/simulation/MetricStrip";

afterEach(() => {
  cleanup();
});

describe("MetricStrip", () => {
  it("renders one unified metric card per metric, with markers", () => {
    render(
      <MetricStrip
        metrics={[
          { label: "Latency", value: "400", unit: "ms", tone: "warn" },
          { label: "Errors", value: "0", unit: "%", tone: "good" },
        ]}
      />,
    );
    expect(screen.getByText("Latency")).toBeTruthy();
    expect(screen.getByText("Watch")).toBeTruthy();
    expect(screen.getByText("Good")).toBeTruthy();
  });

  it("renders nothing for an empty metric list", () => {
    const { container } = render(<MetricStrip metrics={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
