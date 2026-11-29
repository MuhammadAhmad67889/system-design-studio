"use client";

/*
 * Theme provider: light / dark toggle stored in localStorage.
 * The `.dark` class on <html> drives the CSS variables in globals.css.
 * Light is the default; a stored pick wins, otherwise the system
 * preference decides (see readInitialTheme).
 *
 * The state is read in the initializer (client only). That means the
 * first client render can differ from the server render in dark mode
 * — which is safe here because nothing in the tree renders from the
 * theme value: the TopNav toggle shows both icons and hides one with
 * CSS tied to the `.dark` class, and the pre-paint script in
 * app/layout.tsx already put the right class on <html> before first
 * paint, so there is no flash and no hydration mismatch (error #418).
 * The effect below only keeps the class and the stored value in sync
 * when the theme changes.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type Theme = "light" | "dark";

const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void }>({
  theme: "light",
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

const STORAGE_KEY = "sds-theme";

/* Client only. The stored value wins; with nothing stored, the
   system preference decides. */
function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  if (typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(readInitialTheme);

  /* Keep the <html> class and the stored value in sync with the
     theme. Runs on mount too, but the pre-paint script already set
     the class, so it only confirms it. */
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "light" ? "dark" : "light"));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}
