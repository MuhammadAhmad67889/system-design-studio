import { describe, expect, it } from "vitest";
import { INTERVIEW_PROBLEMS } from "@/data/interview-problems";
import { RUBRIC_CRITERIA, scoreArchitecture } from "@/lib/arena-rubric";
import { parseArenaSessions, serializeArenaSessions, newArenaSession, upsertArenaSession } from "@/lib/interview-sessions";
import { getLesson } from "@/lib/content";
import { findTemplate, templateToProject } from "@/data/lab-templates";
import { difficultyTone } from "@/components/ui/Badge";

describe("interview problems", () => {
  it("has exactly the 10 problems the brief names", () => {
    expect(INTERVIEW_PROBLEMS.map((problem) => problem.id)).toEqual([
      "url-shortener",
      "chat-application",
      "social-media-feed",
      "video-streaming",
      "ride-sharing",
      "ecommerce",
      "notification-system",
      "distributed-file-storage",
      "search-engine",
      "rate-limiter",
    ]);
  });

  it("covers all four difficulty levels, including Expert", () => {
    const levels = new Set(INTERVIEW_PROBLEMS.map((problem) => problem.difficulty));
    expect(levels.has("Beginner")).toBe(true);
    expect(levels.has("Intermediate")).toBe(true);
    expect(levels.has("Advanced")).toBe(true);
    expect(levels.has("Expert")).toBe(true);
    expect(INTERVIEW_PROBLEMS.filter((problem) => problem.difficulty === "Expert")).toHaveLength(3);
  });

  it("gives every problem requirements, estimates, hints, and a real starter template", () => {
    for (const problem of INTERVIEW_PROBLEMS) {
      expect(problem.requirements.length).toBeGreaterThanOrEqual(5);
      expect(problem.estimates.length).toBeGreaterThanOrEqual(3);
      expect(problem.hints.length).toBeGreaterThanOrEqual(3);
      expect(findTemplate(problem.starterTemplateId)).toBeDefined();
      if (problem.lessonId) expect(getLesson(problem.lessonId)).toBeDefined();
    }
  });

  it("maps Expert to its own badge tone", () => {
    expect(difficultyTone("Expert")).toBe("sky");
    expect(difficultyTone("Advanced")).toBe("lilac");
    expect(difficultyTone("Beginner")).toBe("leaf");
    expect(difficultyTone("Intermediate")).toBe("amber");
  });
});

describe("arena rubric", () => {
  it("has the 10 evaluation criteria the brief names", () => {
    expect(RUBRIC_CRITERIA).toHaveLength(10);
    expect(RUBRIC_CRITERIA.map((criterion) => criterion.title)).toContain("Scalability");
    expect(RUBRIC_CRITERIA.map((criterion) => criterion.title)).toContain("Technical trade-offs");
  });

  it("scores a strong three-tier design high and names its evidence", () => {
    const result = scoreArchitecture(templateToProject(findTemplate("three-tier")!), [
      "Cache in front of the database trades freshness for speed.",
      "A load balancer adds cost but removes the single server failure.",
    ]);
    expect(result.max).toBe(20);
    expect(result.total).toBeGreaterThanOrEqual(14);
    expect(result.percent).toBe(Math.round((result.total / 20) * 100));
    for (const entry of result.scores) {
      expect(entry.evidence.length).toBeGreaterThan(0);
      expect(entry.score).toBeGreaterThanOrEqual(0);
      expect(entry.score).toBeLessThanOrEqual(2);
    }
  });

  it("scores a monolith low on scalability and caching", () => {
    const result = scoreArchitecture(templateToProject(findTemplate("monolith")!), []);
    const scalability = result.scores.find((entry) => entry.criterionId === "scalability")!;
    const caching = result.scores.find((entry) => entry.criterionId === "caching")!;
    const tradeoffs = result.scores.find((entry) => entry.criterionId === "tradeoffs")!;
    expect(scalability.score).toBe(0);
    expect(caching.score).toBe(0);
    expect(tradeoffs.score).toBe(0);
    expect(tradeoffs.evidence).toContain("No trade-off notes");
  });

  it("gives a trade-off point for one written note and two for two", () => {
    const project = templateToProject(findTemplate("three-tier")!);
    const one = scoreArchitecture(project, ["One trade-off."]);
    const two = scoreArchitecture(project, ["First trade-off.", "Second trade-off."]);
    expect(one.scores.find((entry) => entry.criterionId === "tradeoffs")!.score).toBe(1);
    expect(two.scores.find((entry) => entry.criterionId === "tradeoffs")!.score).toBe(2);
  });
});

describe("arena sessions", () => {
  it("round-trips sessions and drops corrupt entries", () => {
    const session = newArenaSession("url-shortener");
    const stored = serializeArenaSessions([session, { broken: true } as never]);
    const loaded = parseArenaSessions(stored);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].problemId).toBe("url-shortener");
  });

  it("returns an empty list for corrupt JSON", () => {
    expect(parseArenaSessions("not json")).toEqual([]);
    expect(parseArenaSessions(null)).toEqual([]);
  });

  it("upserts a session to the front without duplicating it", () => {
    const session = newArenaSession("chat-application");
    const list = upsertArenaSession([session], { ...session, projectId: "p1" });
    expect(list).toHaveLength(1);
    expect(list[0].projectId).toBe("p1");
  });
});
