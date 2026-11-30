import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CommandPalette } from "@/components/command-palette/CommandPalette";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

afterEach(() => {
  cleanup();
  pushMock.mockClear();
});

function openPalette() {
  render(<CommandPalette open onClose={() => {}} />);
  return screen.getByRole("combobox", { name: "Search the studio" });
}

describe("CommandPalette", () => {
  it("renders nothing when closed", () => {
    const { container } = render(<CommandPalette open={false} onClose={() => {}} />);
    expect(container.innerHTML).toBe("");
  });

  it("asks for at least two characters before searching", () => {
    openPalette();
    expect(
      screen.getByText(/Type at least two characters/i),
    ).toBeTruthy();
  });

  it("shows results from the search index for a query", () => {
    const input = openPalette();
    fireEvent.change(input, { target: { value: "cache" } });
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("option").length).toBeLessThanOrEqual(8);
  });

  it("navigates to the highlighted result on Enter", () => {
    const input = openPalette();
    fireEvent.change(input, { target: { value: "cache" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(String(pushMock.mock.calls[0][0])).toMatch(/^\//);
  });

  it("moves the highlight with ArrowDown and opens that result", () => {
    const input = openPalette();
    fireEvent.change(input, { target: { value: "cache" } });
    const options = screen.getAllByRole("option");
    expect(options.length).toBeGreaterThan(1);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(String(pushMock.mock.calls[0][0])).toMatch(/^\//);
  });

  it("navigates on click", () => {
    const input = openPalette();
    fireEvent.change(input, { target: { value: "cache" } });
    const first = screen.getAllByRole("option")[0];
    const button = first.querySelector("button");
    if (!button) throw new Error("expected a button in the option");
    act(() => {
      button.click();
    });
    expect(pushMock).toHaveBeenCalledTimes(1);
  });

  it("calls onClose on Escape", () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    const input = screen.getByRole("combobox", { name: "Search the studio" });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says so plainly when nothing matches", () => {
    const input = openPalette();
    fireEvent.change(input, { target: { value: "zzzqqqx" } });
    expect(screen.getByText(/No results for/i)).toBeTruthy();
  });
});
