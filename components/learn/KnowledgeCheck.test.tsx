import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { KnowledgeCheck } from "@/components/learn/KnowledgeCheck";

// No global test setup in this repo, so unmount after each test.
afterEach(cleanup);

const check = {
  question: "What is 2 + 2?",
  options: ["3", "4", "5", "6"],
  answerIndex: 1,
  explanation: "2 + 2 equals 4.",
};

describe("KnowledgeCheck", () => {
  it("shows the question and four options", () => {
    render(<KnowledgeCheck check={check} />);
    expect(screen.getByText("What is 2 + 2?")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
  });

  it("says Correct and shows the explanation for the right answer", () => {
    render(<KnowledgeCheck check={check} />);
    fireEvent.click(screen.getByText("4"));
    expect(screen.getByText("Correct.")).toBeTruthy();
    expect(screen.getByText("2 + 2 equals 4.")).toBeTruthy();
  });

  it("says Not quite for a wrong answer", () => {
    render(<KnowledgeCheck check={check} />);
    fireEvent.click(screen.getByText("3"));
    expect(screen.getByText(/Not quite/)).toBeTruthy();
    expect(screen.getByText("2 + 2 equals 4.")).toBeTruthy();
  });

  it("resets when Try again is clicked", () => {
    render(<KnowledgeCheck check={check} />);
    fireEvent.click(screen.getByText("4"));
    expect(screen.getByText("Correct.")).toBeTruthy();
    fireEvent.click(screen.getByText("Try again"));
    expect(screen.queryByText("Correct.")).toBeNull();
  });
});
