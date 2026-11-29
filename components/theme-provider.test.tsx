import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider, useTheme } from "@/components/theme-provider";

// No global test setup in this repo, so unmount after each test.
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
});

/* Small probe that surfaces the provider's theme, the way TopNav does. */
function Probe() {
  const { theme, toggleTheme } = useTheme();
  return (
    <>
      <p>theme is {theme}</p>
      <button type="button" onClick={toggleTheme}>
        Toggle theme
      </button>
    </>
  );
}

describe("ThemeProvider", () => {
  it("applies a stored dark theme after mount", () => {
    window.localStorage.setItem("sds-theme", "dark");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("leaves the page light for a stored light theme", () => {
    window.localStorage.setItem("sds-theme", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("toggles the theme and the <html> class together", () => {
    window.localStorage.setItem("sds-theme", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    act(() => {
      screen.getByRole("button", { name: "Toggle theme" }).click();
    });
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("sds-theme")).toBe("dark");
  });
});
