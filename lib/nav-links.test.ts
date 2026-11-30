import { describe, expect, it } from "vitest";
import { NAV_LINKS, SIDEBAR_LINKS } from "@/lib/nav-links";

describe("SIDEBAR_LINKS", () => {
  it("has the 11 sidebar entries in order", () => {
    expect(SIDEBAR_LINKS.map((link) => link.label)).toEqual([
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
    ]);
    expect(SIDEBAR_LINKS.map((link) => link.href)).toEqual([
      "/dashboard",
      "/learn",
      "/design-lab",
      "/playground",
      "/simulations",
      "/case-studies",
      "/interview-arena",
      "/cheatsheets",
      "/calculator",
      "/projects",
      "/settings",
    ]);
  });

  it("gives every entry a distinct href and an icon", () => {
    const hrefs = SIDEBAR_LINKS.map((link) => link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const link of SIDEBAR_LINKS) {
      expect(link.href.startsWith("/")).toBe(true);
      // Lucide icons are forward-ref components (objects), not plain
      // functions, so check the value is a renderable component.
      expect(["function", "object"]).toContain(typeof link.icon);
    }
  });

  it("keeps NAV_LINKS as the same list for the footer", () => {
    expect(NAV_LINKS).toBe(SIDEBAR_LINKS);
  });
});
