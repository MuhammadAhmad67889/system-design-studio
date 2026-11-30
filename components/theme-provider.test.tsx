import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  ThemeProvider,
  useTheme,
  type ThemeMode,
} from "@/components/theme-provider";

// No global test setup in this repo, so unmount after each test.
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.classList.remove("light");
});

/* The OS setting, as the provider sees it through matchMedia. */
let osDark = true;
let changeListeners: Array<(event: { matches: boolean }) => void> = [];

/* jsdom's matchMedia never matches and never fires, so the tests
   stand in for the OS setting with a controllable fake. */
function installMatchMedia() {
  changeListeners = [];
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? osDark : false,
      media: query,
      addEventListener: (
        _type: string,
        listener: (event: { matches: boolean }) => void,
      ) => {
        changeListeners.push(listener);
      },
      removeEventListener: (
        _type: string,
        listener: (event: { matches: boolean }) => void,
      ) => {
        changeListeners = changeListeners.filter((item) => item !== listener);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  });
}

/* Flip the OS setting and tell the provider, the way a real device change does. */
function setOsDark(value: boolean) {
  osDark = value;
  act(() => {
    for (const listener of [...changeListeners]) listener({ matches: value });
  });
}

/* Small probe that surfaces the provider's theme and mode, the way
   Settings and TopBar do. */
function Probe() {
  const { theme, themeMode, setThemeMode, toggleTheme } = useTheme();
  return (
    <>
      <p>theme is {theme}</p>
      <p>mode is {themeMode}</p>
      <button type="button" onClick={toggleTheme}>
        Toggle theme
      </button>
      {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
        <button key={mode} type="button" onClick={() => setThemeMode(mode)}>
          Set {mode}
        </button>
      ))}
    </>
  );
}

describe("ThemeProvider", () => {
  it("applies a stored dark mode after mount", () => {
    window.localStorage.setItem("sds-theme-mode", "dark");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(screen.getByText("mode is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
  });

  it("leaves the page light for a stored light mode", () => {
    window.localStorage.setItem("sds-theme-mode", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(screen.getByText("mode is light")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.classList.contains("light")).toBe(true);
  });

  it("defaults to dark when nothing is stored", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(screen.getByText("mode is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("dark");
  });

  it("follows a dark device in system mode", () => {
    installMatchMedia();
    osDark = true;
    window.localStorage.setItem("sds-theme-mode", "system");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("mode is system")).toBeTruthy();
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("follows a light device in system mode", () => {
    installMatchMedia();
    osDark = false;
    window.localStorage.setItem("sds-theme-mode", "system");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("mode is system")).toBeTruthy();
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(document.documentElement.classList.contains("light")).toBe(true);
  });

  it("follows the device live while the mode is system", () => {
    installMatchMedia();
    osDark = true;
    window.localStorage.setItem("sds-theme-mode", "system");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is dark")).toBeTruthy();
    setOsDark(false);
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("system");
    setOsDark(true);
    expect(screen.getByText("theme is dark")).toBeTruthy();
  });

  it("ignores device changes once the mode is explicit", () => {
    installMatchMedia();
    osDark = true;
    window.localStorage.setItem("sds-theme-mode", "dark");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    setOsDark(false);
    expect(screen.getByText("theme is dark")).toBeTruthy();
  });

  it("stores an explicit mode and shows it", () => {
    installMatchMedia();
    osDark = true;
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    act(() => {
      screen.getByRole("button", { name: "Set system" }).click();
    });
    expect(screen.getByText("mode is system")).toBeTruthy();
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("system");
  });

  it("toggles the theme and the <html> class together", () => {
    window.localStorage.setItem("sds-theme-mode", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    act(() => {
      screen.getByRole("button", { name: "Toggle theme" }).click();
    });
    expect(screen.getByText("theme is dark")).toBeTruthy();
    expect(screen.getByText("mode is dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("dark");
  });

  it("toggles from system mode into an explicit mode", () => {
    installMatchMedia();
    osDark = true;
    window.localStorage.setItem("sds-theme-mode", "system");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    act(() => {
      screen.getByRole("button", { name: "Toggle theme" }).click();
    });
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(screen.getByText("mode is light")).toBeTruthy();
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("light");
  });

  it("honours an older sds-theme pick when no mode was stored", () => {
    window.localStorage.setItem("sds-theme", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("theme is light")).toBeTruthy();
    expect(screen.getByText("mode is light")).toBeTruthy();
  });

  it("renders the server default in the first render", () => {
    // The first client render must match the server HTML, which has
    // no localStorage: a stored light pick stays out of it and is
    // applied after mount instead. Otherwise the buttons that read
    // the mode would keep the server DOM (React does not patch
    // attribute differences during hydration).
    window.localStorage.setItem("sds-theme-mode", "light");
    const html = renderToString(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(html).toContain("mode is <!-- -->dark");
    expect(html).not.toContain("mode is <!-- -->light");
  });

  it("does not overwrite the stored mode on mount", () => {
    // The mount sync must not clobber the stored pick: the sync
    // effect's first run skips applying the server default, so the
    // stored value survives the load untouched.
    window.localStorage.setItem("sds-theme-mode", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText("mode is light")).toBeTruthy();
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("light");
  });
});
