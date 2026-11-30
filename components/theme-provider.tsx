"use client";

/*
 * Theme provider: owns the theme mode, stored under `sds-theme-mode`.
 *
 * The mode is "light", "dark" or "system". "system" follows the
 * device setting through matchMedia, including live changes while
 * the page is open. With nothing stored, dark is the default — a
 * fresh visitor gets dark. An older `sds-theme` value (the key the
 * provider used before modes existed) is read once as a fallback
 * so an existing stored pick is not lost; only `sds-theme-mode`
 * is ever written.
 *
 * The resolved theme ("light" | "dark") is what the `.dark` /
 * `.light` class on <html> and the TopBar toggle read. Toggling
 * flips the resolved theme and stores it as an explicit mode, so
 * the toggle leaves "system" behind. The pre-paint script in
 * app/layout.tsx mirrors this logic exactly, so there is no flash.
 *
 * The state starts at the server default (dark) so the first client
 * render matches the server HTML exactly. Reading the stored mode in
 * the initializer instead would make the client render differ from
 * the server render for a stored light pick — and React keeps the
 * server DOM for attribute differences, so the Settings buttons
 * would show the wrong pressed state until the next click. The
 * stored mode is applied once, after mount, in the effect below;
 * the pre-paint script already put the right class on <html> before
 * first paint, so there is no flash — only the buttons' pressed
 * states correct themselves a beat after load. The sync effect
 * below only keeps the class and the stored value in sync when the
 * mode changes.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Theme = "light" | "dark";
export type ThemeMode = "light" | "dark" | "system";

interface ThemeContextValue {
  /** The theme actually showing: the mode, resolved for "system". */
  theme: Theme;
  /** The stored mode, as picked in Settings or by the toggle. */
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  /** Flip the resolved theme; stores the result as an explicit mode. */
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  themeMode: "dark",
  setThemeMode: () => {},
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

const MODE_KEY = "sds-theme-mode";
const LEGACY_KEY = "sds-theme";

/* Client only. The stored mode wins; with nothing stored, dark is
   the default. A legacy `sds-theme` pick is honoured when no mode
   was ever stored, so upgrading keeps the visitor's old choice. */
function readInitialMode(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(MODE_KEY);
  if (stored === "light" || stored === "dark" || stored === "system") {
    return stored;
  }
  const legacy = window.localStorage.getItem(LEGACY_KEY);
  if (legacy === "light" || legacy === "dark") return legacy;
  return "dark";
}

function systemPrefersDark(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** A mode resolves to a concrete theme; "system" reads the device. */
function resolveTheme(mode: ThemeMode): Theme {
  if (mode === "system") return systemPrefersDark() ? "dark" : "light";
  return mode;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The mode starts at the server default so the first client render
  // matches the server HTML, which has no localStorage. The stored
  // mode is applied once, after mount, in the effect below; a stored
  // light or system pick shows its button pressed a beat after load.
  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");
  const [theme, setTheme] = useState<Theme>("dark");

  /* True until the sync effect below has run once. On that first run
     the state is still the server default, so a stored mode that
     differs is left for the mount effect below to apply — applying
     the default here would flash the wrong theme and overwrite the
     stored pick before the state catches up. */
  const firstSyncRun = useRef(true);

  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML. This runs once by design,
    // so the cascading renders the rule below warns about do not apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThemeMode((current) => {
      const stored = readInitialMode();
      return stored === current ? current : stored;
    });
  }, []);

  /* Keep the <html> class, the resolved theme and the stored mode
     in sync. Runs on mount too, but the pre-paint script already
     set the class, so it only confirms it — unless a stored mode
     differs from the server default, in which case the mount effect
     above applies it first and this run is skipped (the state update
     re-runs this effect with the stored mode). Exactly one of .dark /
     .light is present, so the token blocks in globals.css never
     fight. While the mode is "system", device changes re-resolve
     the theme live. */
  useEffect(() => {
    if (firstSyncRun.current) {
      firstSyncRun.current = false;
      if (readInitialMode() !== themeMode) return undefined;
    }
    function apply(resolved: Theme) {
      setTheme(resolved);
      document.documentElement.classList.toggle("dark", resolved === "dark");
      document.documentElement.classList.toggle("light", resolved === "light");
    }
    apply(resolveTheme(themeMode));
    try {
      window.localStorage.setItem(MODE_KEY, themeMode);
    } catch {
      // Full or blocked storage must not break the page.
    }
    if (themeMode !== "system") return undefined;
    if (typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      apply(event.matches ? "dark" : "light");
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [themeMode]);

  const toggleTheme = useCallback(() => {
    setThemeMode((current) =>
      resolveTheme(current) === "light" ? "dark" : "light",
    );
  }, []);

  return (
    <ThemeContext.Provider
      value={{ theme, themeMode, setThemeMode, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
