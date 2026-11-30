import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Tooltip } from "@/components/ui/Tooltip";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { MetricCard } from "@/components/ui/MetricCard";

afterEach(() => {
  cleanup();
});

describe("ConfirmDialog", () => {
  it("renders nothing when closed", () => {
    const { container } = render(
      <ConfirmDialog
        open={false}
        title="Delete project?"
        message="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("confirms and cancels through the buttons", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete project?"
        message="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole("alertdialog", { name: "Delete project?" })).toBeTruthy();
    act(() => {
      screen.getByRole("button", { name: "Delete" }).click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    act(() => {
      screen.getByRole("button", { name: "Cancel" }).click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape", () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete project?"
        message="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => {}}
        onCancel={onCancel}
      />,
    );
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape" }),
      );
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("Tooltip", () => {
  it("renders its label as a tooltip for the wrapped control", () => {
    const { container } = render(
      <Tooltip label="Collapse sidebar">
        <button type="button" aria-label="Collapse sidebar">
          X
        </button>
      </Tooltip>,
    );
    // Hidden tooltips use display: none, so they are not in the
    // accessibility tree until hover/focus shows them.
    const bubble = container.querySelector('[role="tooltip"]');
    expect(bubble?.textContent).toBe("Collapse sidebar");
    expect(
      screen.getByRole("button", { name: "Collapse sidebar" }),
    ).toBeTruthy();
  });

  it("takes no layout space while hidden and stays inside the viewport", () => {
    const { container } = render(
      <Tooltip label="Collapse sidebar">
        <button type="button" aria-label="Collapse sidebar">
          X
        </button>
      </Tooltip>,
    );
    const bubble = container.querySelector('[role="tooltip"]');
    expect(bubble?.className).toContain("hidden");
    expect(bubble?.className).toContain("group-hover/tooltip:block");
    expect(bubble?.className).toContain("group-focus-within/tooltip:block");
    expect(bubble?.className).toContain("max-w-[calc(100vw-1rem)]");
  });
});

describe("FormControls", () => {
  it("renders a shared input, textarea and select", () => {
    render(
      <>
        <Input aria-label="Name" value="abc" onChange={() => {}} />
        <Textarea aria-label="Notes" value="n" onChange={() => {}} />
        <Select aria-label="Kind" value="a" onChange={() => {}}>
          <option value="a">A</option>
          <option value="b">B</option>
        </Select>
      </>,
    );
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.getByLabelText("Notes")).toBeTruthy();
    expect(screen.getByLabelText("Kind")).toBeTruthy();
  });
});

describe("MetricCard", () => {
  it("shows the marker text and extra content below the value", () => {
    render(
      <MetricCard label="Latency" value="400" unit="ms" tone="warn" marker="Watch">
        <p>extra content</p>
      </MetricCard>,
    );
    expect(screen.getByText("Latency")).toBeTruthy();
    expect(screen.getByText("Watch")).toBeTruthy();
    expect(screen.getByText("extra content")).toBeTruthy();
  });
});
