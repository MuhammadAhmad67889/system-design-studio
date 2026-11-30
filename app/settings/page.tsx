"use client";

/*
 * Settings: theme, motion, and progress reset.
 *
 * Theme is owned by the ThemeProvider: the mode (light / dark /
 * system) is stored under `sds-theme-mode`, and the provider
 * applies it and follows the device setting while the mode is
 * "system". This page only writes the mode through the provider.
 *
 * Reduced motion is stored under `sds-reduce-motion` and applied
 * as the `.reduce-motion` class on <html> — the same reductions
 * globals.css applies under prefers-reduced-motion. The layout
 * pre-paint script re-applies the class on every load, so the
 * choice survives a reload; this page toggles the class right away
 * so the change shows without one.
 *
 * Progress reset clears the progress store (lessons, bookmarks,
 * quiz scores, labs, activity, streak) through the store's own
 * setState, so the persisted copy updates with it. Saved Design
 * Lab projects live under a different key and are left alone.
 * Reset asks first through the shared ConfirmDialog.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { Moon, RotateCcw, Sun, SunMoon } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { useProgressStore } from "@/store/progress-store";
import { emptyProgressPatch } from "@/lib/dashboard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

type ProgressPatch = Parameters<typeof useProgressStore.setState>[0];

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

type ThemeMode = "light" | "dark" | "system";

/* ------------------------------------------------------------------ */
/* Reduced motion                                                      */
/* ------------------------------------------------------------------ */

type ReduceMotionChoice = "system" | "reduce";
const REDUCE_MOTION_KEY = "sds-reduce-motion";
function readReduceMotionChoice(): ReduceMotionChoice {
  if (typeof window === "undefined") return "system";
  return window.localStorage.getItem(REDUCE_MOTION_KEY) === "reduce"
    ? "reduce"
    : "system";
}

/* The class is what globals.css keys the reductions off; the layout
   script puts it back on every load. */
function applyReduceMotionChoice(choice: ReduceMotionChoice): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(
    "reduce-motion",
    choice === "reduce",
  );
}

/*
 * The theme actually showing, read from the <html> class instead of
 * the provider's state. The provider starts at the server default
 * (dark) and applies the stored mode after mount, so rendering its
 * state as text here would say "Dark" for a stored light pick until
 * that effect runs — and the class is already right before first
 * paint (the layout script sets it). useSyncExternalStore with a
 * dark server snapshot is the safe way to read it: no state set
 * inside an effect, and it cannot disagree with the server render
 * during hydration.
 */
function useShownTheme(): "light" | "dark" {
  return useSyncExternalStore(
    (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      return () => observer.disconnect();
    },
    () =>
      document.documentElement.classList.contains("light")
        ? "light"
        : "dark",
    () => "dark",
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function SettingsPage() {
  const { themeMode, setThemeMode } = useTheme();
  const shownTheme = useShownTheme();
  // The choice starts at the server default so the first client
  // render matches the server HTML, which has no localStorage. The
  // stored choice is applied once, after mount, in the effect below.
  const [reduceMotion, setReduceMotion] =
    useState<ReduceMotionChoice>("system");
  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML. This runs once by design,
    // so the cascading renders the rule below warns about do not apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduceMotion((current) => {
      const stored = readReduceMotionChoice();
      return stored === current ? current : stored;
    });
  }, []);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState("");

  function handleThemeMode(mode: ThemeMode) {
    // The provider stores the mode and applies it (and, for
    // "system", follows the device from here on).
    setThemeMode(mode);
  }

  function handleReduceMotion(choice: ReduceMotionChoice) {
    setReduceMotion(choice);
    window.localStorage.setItem(REDUCE_MOTION_KEY, choice);
    applyReduceMotionChoice(choice);
  }

  function handleResetProgress() {
    useProgressStore.setState(
      emptyProgressPatch() as unknown as ProgressPatch,
    );
    setConfirmingReset(false);
    setResetMessage(
      "Progress cleared. Lessons, bookmarks, quiz scores, labs, activity and streak are now empty. Saved Design Lab projects were not touched.",
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold sm:text-4xl">Settings</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          Appearance, motion and your learning progress. Everything here
          is stored in this browser only.
        </p>
      </header>

      {/* Theme */}
      <section aria-label="Theme" className="mt-8">
        <Card className="p-5 sm:p-6">
          <h2 className="text-xl font-bold">Theme</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            System follows your device setting. Your choice is stored on
            this device only.
          </p>
          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Theme choice"
          >
            <Button
              variant={themeMode === "light" ? "primary" : "secondary"}
              size="sm"
              onClick={() => handleThemeMode("light")}
              aria-pressed={themeMode === "light"}
            >
              <Sun className="h-4 w-4" aria-hidden />
              Light
            </Button>
            <Button
              variant={themeMode === "dark" ? "primary" : "secondary"}
              size="sm"
              onClick={() => handleThemeMode("dark")}
              aria-pressed={themeMode === "dark"}
            >
              <Moon className="h-4 w-4" aria-hidden />
              Dark
            </Button>
            <Button
              variant={themeMode === "system" ? "primary" : "secondary"}
              size="sm"
              onClick={() => handleThemeMode("system")}
              aria-pressed={themeMode === "system"}
            >
              <SunMoon className="h-4 w-4" aria-hidden />
              System
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted">
            Currently showing: {shownTheme === "dark" ? "Dark" : "Light"}.
          </p>
        </Card>
      </section>

      {/* Reduced motion */}
      <section aria-label="Motion" className="mt-4">
        <Card className="p-5 sm:p-6">
          <h2 className="text-xl font-bold">Motion</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Lesson simulations, the Playground and the Design Lab animate
            by default. System follows your device setting; Reduce motion
            turns the animations off even when your device allows them.
          </p>
          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Motion choice"
          >
            <Button
              variant={reduceMotion === "system" ? "primary" : "secondary"}
              size="sm"
              onClick={() => handleReduceMotion("system")}
              aria-pressed={reduceMotion === "system"}
            >
              System
            </Button>
            <Button
              variant={reduceMotion === "reduce" ? "primary" : "secondary"}
              size="sm"
              onClick={() => handleReduceMotion("reduce")}
              aria-pressed={reduceMotion === "reduce"}
            >
              Reduce motion
            </Button>
          </div>
        </Card>
      </section>

      {/* Progress reset */}
      <section aria-label="Reset progress" className="mt-4">
        <Card className="p-5 sm:p-6">
          <h2 className="text-xl font-bold">Reset progress</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Clears completed lessons, bookmarks, quiz best scores, lab
            progress, recent activity and your streak on this device.
            Saved Design Lab projects are not touched.
          </p>
          <div className="mt-4">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmingReset(true)}
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset progress
            </Button>
          </div>
          {resetMessage && (
            <p className="mt-3 text-sm text-muted" role="status">
              {resetMessage}
            </p>
          )}
        </Card>
      </section>

      {/* Not available yet */}
      <section aria-label="Not available yet" className="mt-4">
        <Card className="p-5 sm:p-6">
          <h2 className="text-xl font-bold">Not available yet</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            These need an account, and there is no account system yet.
            They are listed here so the gap is plain, not hidden.
          </p>
          <ul className="mt-4 space-y-4">
            <li className="flex flex-wrap items-center gap-2">
              <Badge>Not available</Badge>
              <span className="font-bold">Profile</span>
              <span className="text-sm text-muted">
                — no account exists yet, so there is no profile to show.
              </span>
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <Badge>Not available</Badge>
              <span className="font-bold">Cloud sync</span>
              <span className="text-sm text-muted">
                — progress lives in this browser only and does not sync
                to other devices yet.
              </span>
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <Badge>Not available</Badge>
              <span className="font-bold">Sharing</span>
              <span className="text-sm text-muted">
                — designs cannot be shared with other people yet.
              </span>
            </li>
          </ul>
        </Card>
      </section>

      <ConfirmDialog
        open={confirmingReset}
        title="Reset progress?"
        message="Clears completed lessons, bookmarks, quiz best scores, lab progress, recent activity and your streak on this device. This cannot be undone. Saved Design Lab projects are not touched."
        confirmLabel="Reset progress"
        onConfirm={handleResetProgress}
        onCancel={() => setConfirmingReset(false)}
      />
    </div>
  );
}
