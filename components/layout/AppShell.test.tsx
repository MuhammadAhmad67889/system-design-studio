import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { AppShell } from "@/components/layout/AppShell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));

const COLLAPSED_KEY = "sds-sidebar-collapsed";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

/** The sidebar element, the only <aside> the shell renders. */
function sidebarElement(container: HTMLElement): HTMLElement {
  const aside = container.querySelector("aside");
  if (!aside) throw new Error("AppShell rendered without a sidebar");
  return aside;
}

describe("AppShell sidebar collapse", () => {
  it("does not read the stored collapse choice during the first render", () => {
    // The server render has no localStorage, so the first render must
    // match it: with collapsed stored, the sidebar still starts
    // expanded and the labels are in the HTML.
    window.localStorage.setItem(COLLAPSED_KEY, "true");
    const html = renderToString(
      <AppShell>
        <p>Page content</p>
      </AppShell>,
    );
    expect(html).toContain("Dashboard");
    expect(html).toContain("Page content");
    expect(html).not.toContain("w-[68px]");
  });

  it("applies the stored collapse choice once mounted", () => {
    window.localStorage.setItem(COLLAPSED_KEY, "true");
    const { container } = render(
      <AppShell>
        <p>Page content</p>
      </AppShell>,
    );
    expect(sidebarElement(container).className).toContain("w-[68px]");
    // Labels are gone from the visible nav; only tooltips keep them.
    // (The footer lists the sections too, so the check is scoped to
    // the sidebar.)
    expect(
      within(sidebarElement(container)).getAllByText("Calculators").length,
    ).toBe(1);
  });

  it("stays expanded when nothing is stored", () => {
    const { container } = render(
      <AppShell>
        <p>Page content</p>
      </AppShell>,
    );
    expect(sidebarElement(container).className).toContain("w-64");
    expect(
      within(sidebarElement(container)).getByRole("link", {
        name: "Dashboard",
      }),
    ).toBeTruthy();
  });

  it("still toggles and remembers the choice", () => {
    const { container } = render(
      <AppShell>
        <p>Page content</p>
      </AppShell>,
    );
    act(() => {
      screen.getByRole("button", { name: "Collapse sidebar" }).click();
    });
    expect(sidebarElement(container).className).toContain("w-[68px]");
    expect(window.localStorage.getItem(COLLAPSED_KEY)).toBe("true");
    act(() => {
      screen.getByRole("button", { name: "Expand sidebar" }).click();
    });
    expect(sidebarElement(container).className).toContain("w-64");
    expect(window.localStorage.getItem(COLLAPSED_KEY)).toBe("false");
  });

  it("starts collapsed from storage, then expands on toggle", () => {
    window.localStorage.setItem(COLLAPSED_KEY, "true");
    const { container } = render(
      <AppShell>
        <p>Page content</p>
      </AppShell>,
    );
    expect(sidebarElement(container).className).toContain("w-[68px]");
    act(() => {
      screen.getByRole("button", { name: "Expand sidebar" }).click();
    });
    expect(sidebarElement(container).className).toContain("w-64");
    expect(window.localStorage.getItem(COLLAPSED_KEY)).toBe("false");
  });
});
