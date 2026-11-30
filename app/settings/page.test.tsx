import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { cleanup, render, screen, within, act } from "@testing-library/react";
import SettingsPage from "@/app/settings/page";
import { ThemeProvider } from "@/components/theme-provider";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.classList.remove("light");
  document.documentElement.classList.remove("reduce-motion");
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.classList.remove("light");
  document.documentElement.classList.remove("reduce-motion");
});

function seedStoredChoices(): void {
  window.localStorage.setItem("sds-theme-mode", "light");
  window.localStorage.setItem("sds-reduce-motion", "reduce");
}

/* The pressed state of one choice button, by group and label. */
function pressed(groupLabel: string, name: string): boolean {
  const group = screen.getByRole("group", { name: groupLabel });
  return (
    within(group).getByRole("button", { name }).getAttribute("aria-pressed") ===
    "true"
  );
}

/* The pressed state of one choice button in server HTML. */
function serverPressed(
  html: string,
  groupLabel: string,
  name: string,
): boolean {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const group = [...doc.querySelectorAll('[role="group"]')].find(
    (element) => element.getAttribute("aria-label") === groupLabel,
  );
  const button = [...(group?.querySelectorAll("button") ?? [])].find((item) =>
    item.textContent?.includes(name),
  );
  return button?.getAttribute("aria-pressed") === "true";
}

describe("SettingsPage stored choices", () => {
  it("shows the server defaults in the first render", () => {
    // The server render has no localStorage, so the first render must
    // match it: the stored picks stay out of the pressed states.
    seedStoredChoices();
    const html = renderToString(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>,
    );
    expect(serverPressed(html, "Theme choice", "Dark")).toBe(true);
    expect(serverPressed(html, "Theme choice", "Light")).toBe(false);
    expect(serverPressed(html, "Motion choice", "System")).toBe(true);
    expect(serverPressed(html, "Motion choice", "Reduce motion")).toBe(false);
  });

  it("shows the stored choices pressed once mounted", () => {
    seedStoredChoices();
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>,
    );
    expect(pressed("Theme choice", "Light")).toBe(true);
    expect(pressed("Theme choice", "Dark")).toBe(false);
    expect(pressed("Motion choice", "Reduce motion")).toBe(true);
    expect(pressed("Motion choice", "System")).toBe(false);
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("shows the defaults pressed when nothing is stored", () => {
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>,
    );
    expect(pressed("Theme choice", "Dark")).toBe(true);
    expect(pressed("Theme choice", "Light")).toBe(false);
    expect(pressed("Motion choice", "System")).toBe(true);
    expect(pressed("Motion choice", "Reduce motion")).toBe(false);
  });

  it("still switches the theme after the stored mode loads", () => {
    seedStoredChoices();
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>,
    );
    expect(pressed("Theme choice", "Light")).toBe(true);
    const group = screen.getByRole("group", { name: "Theme choice" });
    act(() => {
      within(group)
        .getByRole("button", { name: "System" })
        .click();
    });
    expect(pressed("Theme choice", "System")).toBe(true);
    expect(pressed("Theme choice", "Light")).toBe(false);
    expect(window.localStorage.getItem("sds-theme-mode")).toBe("system");
  });
});
