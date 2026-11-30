import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TopBar } from "@/components/layout/TopBar";
import { ThemeProvider } from "@/components/theme-provider";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.classList.remove("light");
});

describe("TopBar", () => {
  it("opens the palette from the search button and the menu from the menu button", () => {
    const onOpenMenu = vi.fn();
    const onOpenPalette = vi.fn();
    render(
      <ThemeProvider>
        <TopBar onOpenMenu={onOpenMenu} onOpenPalette={onOpenPalette} />
      </ThemeProvider>,
    );
    act(() => {
      screen.getByRole("button", { name: /Search \(Ctrl\+K\)/i }).click();
    });
    expect(onOpenPalette).toHaveBeenCalledTimes(1);
    act(() => {
      screen.getByRole("button", { name: "Open menu" }).click();
    });
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it("toggles the theme from the toggle button", () => {
    render(
      <ThemeProvider>
        <TopBar onOpenMenu={() => {}} onOpenPalette={() => {}} />
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    act(() => {
      screen.getByRole("button", { name: "Switch theme" }).click();
    });
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("light");
  });
});
