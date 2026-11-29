import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Button, mergeClasses } from "@/components/ui/Button";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

describe("mergeClasses", () => {
  it("keeps the last class in each conflicting group", () => {
    expect(
      mergeClasses("h-12 px-5 rounded-md bg-ink", "h-auto px-4 rounded-full"),
    ).toBe("h-auto px-4 rounded-full bg-ink");
  });

  it("keeps variant-prefixed classes apart from unprefixed ones", () => {
    expect(mergeClasses("px-5", "sm:px-4")).toBe("px-5 sm:px-4");
  });

  it("treats text size and text colour as different groups", () => {
    expect(mergeClasses("text-sm text-ink", "text-white")).toBe(
      "text-sm text-white",
    );
  });
});

describe("Button", () => {
  it("renders a button with the primary style by default", () => {
    render(<Button onClick={() => {}}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.className).toContain("bg-accent");
    expect(button.className).toContain("h-12");
  });

  it("passes disabled and aria attributes through", () => {
    render(
      <Button disabled aria-pressed={false}>
        Submit
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Submit" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("renders a link when href is given", () => {
    render(<Button href="/learn">Start learning</Button>);
    expect(
      screen.getByRole("link", { name: "Start learning" }).getAttribute("href"),
    ).toBe("/learn");
  });
});
