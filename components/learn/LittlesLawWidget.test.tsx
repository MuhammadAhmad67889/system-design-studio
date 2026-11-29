import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LittlesLawWidget } from "@/components/learn/LittlesLawWidget";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

describe("LittlesLawWidget", () => {
  it("starts on the lesson's worked example: 8 × 0.25 = 2", () => {
    render(<LittlesLawWidget />);
    expect(screen.getByText(/L = 8 × 0.25 = 2 requests/)).toBeTruthy();
    expect(screen.getByLabelText(/Arrival rate/)).toBeTruthy();
    expect(screen.getByLabelText(/Time in system/)).toBeTruthy();
  });

  it("recomputes live when the arrival-rate slider moves", () => {
    render(<LittlesLawWidget />);
    fireEvent.change(screen.getByLabelText(/Arrival rate/), {
      target: { value: "10" },
    });
    expect(screen.getByText(/L = 10 × 0.25 = 2.5 requests/)).toBeTruthy();
  });

  it("recomputes live when the time-in-system slider moves", () => {
    render(<LittlesLawWidget />);
    fireEvent.change(screen.getByLabelText(/Time in system/), {
      target: { value: "0.5" },
    });
    expect(screen.getByText(/L = 8 × 0.5 = 4 requests/)).toBeTruthy();
  });
});
