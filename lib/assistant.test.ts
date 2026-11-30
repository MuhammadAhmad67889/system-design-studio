import { describe, expect, it } from "vitest";
import { answerExplain, generateSpecFromPrompt, reviewArchitecture, ASSISTANT_DEMO_NOTE } from "@/lib/assistant";
import { answerSimulationQuestion, parsePlaygroundSnapshot, serializePlaygroundSnapshot } from "@/lib/playground-snapshot";
import { templateToProject, findTemplate } from "@/data/lab-templates";
import type { PlaygroundMetrics } from "@/lib/engine/model";

describe("assistant demo mode", () => {
  it("labels itself as demo, answering from the built-in guide", () => {
    expect(ASSISTANT_DEMO_NOTE).toContain("Demo mode");
    expect(ASSISTANT_DEMO_NOTE).toContain("not from a live model");
  });

  it("explains a load balancer from the palette with lesson sources", () => {
    const answer = answerExplain("What does a load balancer do?");
    expect(answer.text).toContain("Load Balancer");
    expect(answer.text).toContain("Spreads incoming requests");
    expect(answer.sources.length).toBeGreaterThan(0);
  });

  it("says plainly when a question matches nothing in the guide", () => {
    const answer = answerExplain("zqxwv teleporter flux");
    expect(answer.text).toContain("could not find");
    expect(answer.sources).toHaveLength(0);
  });

  it("reviews a template project and names its findings", () => {
    const template = findTemplate("three-tier");
    expect(template).toBeDefined();
    const summary = reviewArchitecture(templateToProject(template!));
    expect(summary.text).toContain("Three-tier application");
    expect(summary.findingCount).toBeGreaterThanOrEqual(0);
  });

  it("flags a single server with no cache as a bottleneck risk", () => {
    const template = findTemplate("monolith");
    const summary = reviewArchitecture(templateToProject(template!));
    expect(summary.findingCount).toBeGreaterThan(0);
    expect(summary.text).toMatch(/single point of failure|caching/i);
  });

  it("generates a chat spec from a chat prompt and labels it demo-made", () => {
    const result = generateSpecFromPrompt("Design a scalable chat application");
    expect(result.spec).not.toBeNull();
    expect(result.spec!.name).toContain("Chat");
    expect(result.spec!.summary).toContain("Demo-mode generation");
    expect(result.spec!.nodes.length).toBeGreaterThan(2);
  });

  it("refuses an unmatched prompt instead of inventing a design", () => {
    const result = generateSpecFromPrompt("Design a quantum toaster");
    expect(result.spec).toBeNull();
    expect(result.note).toContain("Demo mode can generate");
  });
});

function metrics(): PlaygroundMetrics {
  return {
    timeSec: 20,
    offeredRps: 400,
    servedRps: 200,
    throughputRps: 200,
    latencyMs: 2524,
    utilization: 1,
    errorRate: 0.5,
    queueDepth: 500,
    serverCount: 2,
    cacheHitRate: 0.8,
    dbLoadRps: 20,
  };
}

describe("playground snapshot Q&A", () => {
  it("serializes and parses a snapshot round-trip", () => {
    const snapshot = serializePlaygroundSnapshot("traffic-spike", metrics(), ["Scaled out"], 100);
    const parsed = parsePlaygroundSnapshot(JSON.stringify(snapshot));
    expect(parsed.snapshot).not.toBeNull();
    expect(parsed.snapshot!.scenario).toBe("traffic-spike");
    expect(parsed.snapshot!.latencyMs).toBe(2524);
  });

  it("rejects JSON that is not a snapshot", () => {
    expect(parsePlaygroundSnapshot("{}").snapshot).toBeNull();
    expect(parsePlaygroundSnapshot("not json").error).toContain("not valid JSON");
  });

  it("answers a latency question from the snapshot's own numbers", () => {
    const snapshot = serializePlaygroundSnapshot("traffic-spike", metrics(), []);
    const answer = answerSimulationQuestion("Why did latency increase?", snapshot);
    expect(answer).toContain("2524 ms");
    expect(answer).toContain("queue");
  });

  it("answers an error question with the snapshot error rate", () => {
    const snapshot = serializePlaygroundSnapshot("traffic-spike", metrics(), [], 100);
    const answer = answerSimulationQuestion("Why are requests failing?", snapshot);
    expect(answer).toContain("50%");
    expect(answer).toContain("100 requests have been dropped");
  });

  it("answers a queue question with the snapshot queue depth", () => {
    const snapshot = serializePlaygroundSnapshot("traffic-spike", metrics(), []);
    expect(answerSimulationQuestion("Why is my queue growing?", snapshot)).toContain("500 requests");
  });
});
