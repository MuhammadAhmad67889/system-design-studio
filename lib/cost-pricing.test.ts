import { describe, expect, it } from "vitest";
import { calculateCost, compareCosts, DEFAULT_COST_INPUTS, PRICING_DATASET_DATE } from "@/lib/cost-pricing";

describe("cost pricing", () => {
  it("labels the dataset with its date", () => {
    expect(PRICING_DATASET_DATE).toBe("2026-11-30");
  });

  it("prices compute from instances times hours times the dataset rate", () => {
    const result = calculateCost({ ...DEFAULT_COST_INPUTS, computeInstances: 2, computeSize: "small", computeHoursPerMonth: 730 });
    expect(result.byService.compute).toBeCloseTo(2 * 0.042 * 730, 6);
  });

  it("monthly times 12 is the annual cost", () => {
    const result = calculateCost(DEFAULT_COST_INPUTS);
    expect(result.annual).toBeCloseTo(result.monthly * 12, 6);
    expect(result.monthly).toBeGreaterThan(0);
  });

  it("cost per million requests divides the monthly total by requests served", () => {
    const result = calculateCost({ ...DEFAULT_COST_INPUTS, requestsPerMonthM: 10 });
    expect(result.costPerMillionRequests).toBeCloseTo(result.monthly / 10, 6);
  });

  it("cost per million requests is 0 when no requests are given", () => {
    const result = calculateCost({ ...DEFAULT_COST_INPUTS, requestsPerMonthM: 0 });
    expect(result.costPerMillionRequests).toBe(0);
  });

  it("distribution shares add up to 1", () => {
    const result = calculateCost(DEFAULT_COST_INPUTS);
    const total = Object.values(result.distribution).reduce((sum, share) => sum + share, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it("a provider with higher compute rates costs more for the same inputs", () => {
    const aws = calculateCost({ ...DEFAULT_COST_INPUTS, providerId: "aws" });
    const gcp = calculateCost({ ...DEFAULT_COST_INPUTS, providerId: "gcp" });
    expect(gcp.monthly).toBeGreaterThan(aws.monthly);
  });

  it("two-architecture comparison names the cheaper side and the difference", () => {
    const comparison = compareCosts(
      { ...DEFAULT_COST_INPUTS, providerId: "aws", computeInstances: 2 },
      { ...DEFAULT_COST_INPUTS, providerId: "aws", computeInstances: 10 },
    );
    expect(comparison.cheaper).toBe("first");
    expect(comparison.monthlyDifference).toBeCloseTo(comparison.second.monthly - comparison.first.monthly, 6);
    expect(comparison.annualDifference).toBeCloseTo(comparison.monthlyDifference * 12, 6);
  });

  it("equal architectures compare as equal with no difference", () => {
    const comparison = compareCosts(DEFAULT_COST_INPUTS, DEFAULT_COST_INPUTS);
    expect(comparison.cheaper).toBe("equal");
    expect(comparison.monthlyDifference).toBe(0);
  });
});
