import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { act, cleanup, render, screen } from "@testing-library/react";
import ProjectsPage from "@/app/projects/page";
import { SAVED_PROJECTS_KEY } from "@/lib/dashboard";

// One valid saved project, shaped the way the Design Lab writes it.
const SEED_PROJECT = {
  id: "project-seed-shop",
  name: "Seed Shop",
  updatedAt: "2026-11-29T10:00:00.000Z",
  nodes: [
    {
      id: "node-1",
      kind: "service",
      label: "Shop API",
      x: 100,
      y: 100,
      data: { label: "Shop API", kind: "service" },
    },
  ],
  edges: [],
};

function seedSavedProject(): void {
  window.localStorage.setItem(
    SAVED_PROJECTS_KEY,
    JSON.stringify([SEED_PROJECT]),
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("ProjectsPage saved projects", () => {
  it("does not read saved projects during the first render", () => {
    // The server render has no localStorage, so the first render must
    // match it: the seeded project stays out of the HTML.
    seedSavedProject();
    const html = renderToString(<ProjectsPage />);
    expect(html).not.toContain("Seed Shop");
    expect(html).toContain("No saved projects yet.");
  });

  it("shows the saved project once mounted", () => {
    seedSavedProject();
    render(<ProjectsPage />);
    expect(screen.getByText("Seed Shop")).toBeTruthy();
    expect(screen.getByText("1 saved project.")).toBeTruthy();
  });

  it("shows the empty state when nothing is saved", () => {
    render(<ProjectsPage />);
    expect(screen.getByText("No saved projects yet.")).toBeTruthy();
  });

  it("still deletes a project after loading it", () => {
    seedSavedProject();
    render(<ProjectsPage />);
    act(() => {
      screen
        .getByRole("button", { name: "Delete project Seed Shop" })
        .click();
    });
    act(() => {
      screen.getByRole("button", { name: "Delete project" }).click();
    });
    expect(screen.getByText("No saved projects yet.")).toBeTruthy();
    expect(screen.getByText("Deleted “Seed Shop”.")).toBeTruthy();
  });
});
