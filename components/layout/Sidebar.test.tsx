import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Sidebar } from "@/components/layout/Sidebar";
import { ChapterTree } from "@/components/learn/ChapterTree";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn/l1",
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
});

describe("Sidebar", () => {
  it("lists all 11 sections and marks the current one", () => {
    render(<Sidebar collapsed={false} onToggleCollapse={() => {}} />);
    for (const label of [
      "Dashboard",
      "Learn",
      "Design Studio",
      "Playground",
      "Simulations",
      "Case Studies",
      "Interview Arena",
      "Cheatsheets",
      "Calculators",
      "My Projects",
      "Settings",
    ]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
    expect(
      screen.getByRole("link", { name: "Learn" }).getAttribute("aria-current"),
    ).toBe("page");
  });

  it("shows the course tree when expanded", () => {
    const { container } = render(
      <Sidebar collapsed={false} onToggleCollapse={() => {}} />,
    );
    expect(
      container.querySelectorAll('a[href^="/learn/"]').length,
    ).toBeGreaterThan(0);
  });

  it("hides labels and keeps icon buttons labelled when collapsed", () => {
    render(<Sidebar collapsed onToggleCollapse={() => {}} />);
    // The only "Calculators" text left is the tooltip bubble; the
    // visible label is gone.
    expect(screen.getAllByText("Calculators").length).toBe(1);
    expect(
      screen.getByRole("link", { name: "Calculators" }),
    ).toBeTruthy();
    expect(screen.getByRole("tooltip", { name: "Calculators" })).toBeTruthy();
  });

  it("calls the collapse handler from the toggle", () => {
    const onToggleCollapse = vi.fn();
    render(<Sidebar collapsed={false} onToggleCollapse={onToggleCollapse} />);
    act(() => {
      screen.getByRole("button", { name: "Collapse sidebar" }).click();
    });
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });
});

describe("ChapterTree", () => {
  it("renders all 40 lessons", () => {
    const { container } = render(<ChapterTree />);
    expect(
      container.querySelectorAll('a[href^="/learn/"]').length,
    ).toBe(40);
  });

  it("marks the active lesson", () => {
    const { container } = render(<ChapterTree activeLessonId="l1" />);
    const active = container.querySelector('a[href="/learn/l1"]');
    expect(active?.getAttribute("aria-current")).toBe("page");
  });
});
