/*
 * Cloud cost pricing dataset and maths (Phase 7).
 *
 * The dataset is HAND-MAINTAINED and ILLUSTRATIVE: the numbers are
 * rounded values taken from the public list-price pages of the three
 * providers, noted on 2026-11-30. They are not live vendor prices —
 * real prices change, vary by region, and depend on discounts the
 * calculator cannot know. The page that shows these numbers says so
 * next to every result, and the dataset date lives in the data file
 * itself so a stale dataset is visible, not hidden.
 *
 * Source basis: public list-price pages for on-demand compute,
 * object storage, managed database storage, data transfer, load
 * balancing, serverless requests, and CDN egress, as published by
 * each provider. Values below are rounded to three significant
 * figures for teaching, not quoted to the cent.
 */

export const PRICING_DATASET_DATE = "2026-11-30";
export const PRICING_DATASET_NOTE =
  "Illustrative estimates from a hand-maintained dataset dated 2026-11-30, based on public list prices. Not live vendor pricing: check the provider's current price page before budgeting.";

export type CostProviderId = "aws" | "gcp" | "azure";

export interface CostProvider {
  id: CostProviderId;
  name: string;
  /** Price per instance-hour for a general-purpose instance of this size. */
  computePerHour: Record<ComputeSize, number>;
  /** Object storage, per GB per month. */
  storagePerGbMonth: number;
  /** Managed database instance, per hour for a small instance. */
  dbPerHour: number;
  /** Managed database storage, per GB per month. */
  dbStoragePerGbMonth: number;
  /** Data transfer out, per GB. */
  transferPerGb: number;
  /** Load balancer, per hour. */
  lbPerHour: number;
  /** Load balancer data processed, per GB. */
  lbPerGb: number;
  /** Serverless invocations, per million requests. */
  serverlessPerMillionRequests: number;
  /** Serverless compute, per GB-second. */
  serverlessPerGbSecond: number;
  /** CDN egress, per GB. */
  cdnPerGb: number;
}

export type ComputeSize = "small" | "medium" | "large" | "xlarge";

export const COMPUTE_SIZES: { id: ComputeSize; label: string; vcpus: number; memoryGb: number }[] = [
  { id: "small", label: "Small (2 vCPU, 4 GB)", vcpus: 2, memoryGb: 4 },
  { id: "medium", label: "Medium (4 vCPU, 8 GB)", vcpus: 4, memoryGb: 8 },
  { id: "large", label: "Large (8 vCPU, 16 GB)", vcpus: 8, memoryGb: 16 },
  { id: "xlarge", label: "Extra large (16 vCPU, 32 GB)", vcpus: 16, memoryGb: 32 },
];

export const COST_PROVIDERS: CostProvider[] = [
  {
    id: "aws",
    name: "AWS",
    computePerHour: { small: 0.042, medium: 0.083, large: 0.166, xlarge: 0.333 },
    storagePerGbMonth: 0.023,
    dbPerHour: 0.017,
    dbStoragePerGbMonth: 0.115,
    transferPerGb: 0.09,
    lbPerHour: 0.0225,
    lbPerGb: 0.008,
    serverlessPerMillionRequests: 0.2,
    serverlessPerGbSecond: 0.0000167,
    cdnPerGb: 0.085,
  },
  {
    id: "gcp",
    name: "Google Cloud",
    computePerHour: { small: 0.048, medium: 0.095, large: 0.19, xlarge: 0.38 },
    storagePerGbMonth: 0.02,
    dbPerHour: 0.019,
    dbStoragePerGbMonth: 0.115,
    transferPerGb: 0.085,
    lbPerHour: 0.025,
    lbPerGb: 0.008,
    serverlessPerMillionRequests: 0.4,
    serverlessPerGbSecond: 0.0000167,
    cdnPerGb: 0.08,
  },
  {
    id: "azure",
    name: "Azure",
    computePerHour: { small: 0.042, medium: 0.084, large: 0.168, xlarge: 0.336 },
    storagePerGbMonth: 0.021,
    dbPerHour: 0.018,
    dbStoragePerGbMonth: 0.115,
    transferPerGb: 0.087,
    lbPerHour: 0.0225,
    lbPerGb: 0.008,
    serverlessPerMillionRequests: 0.2,
    serverlessPerGbSecond: 0.0000167,
    cdnPerGb: 0.087,
  },
];

export function getCostProvider(id: string): CostProvider | undefined {
  return COST_PROVIDERS.find((provider) => provider.id === id);
}

/** Everything one architecture needs to be priced. All counts are per month. */
export interface CostInputs {
  providerId: CostProviderId;
  computeInstances: number;
  computeSize: ComputeSize;
  /** Hours each instance runs in the month; 730 is a full month. */
  computeHoursPerMonth: number;
  storageGb: number;
  dbInstances: number;
  dbStorageGb: number;
  transferGb: number;
  lbHours: number;
  lbGb: number;
  /** Serverless invocations, in millions. */
  serverlessRequestsM: number;
  /** Serverless compute, in GB-seconds. */
  serverlessGbSeconds: number;
  cdnGb: number;
  /** Total requests the system serves in a month, in millions. Used for cost per million requests. */
  requestsPerMonthM: number;
}

export const DEFAULT_COST_INPUTS: CostInputs = {
  providerId: "aws",
  computeInstances: 2,
  computeSize: "small",
  computeHoursPerMonth: 730,
  storageGb: 100,
  dbInstances: 1,
  dbStorageGb: 20,
  transferGb: 100,
  lbHours: 730,
  lbGb: 100,
  serverlessRequestsM: 0,
  serverlessGbSeconds: 0,
  cdnGb: 100,
  requestsPerMonthM: 10,
};

export type CostService =
  | "compute"
  | "storage"
  | "database"
  | "transfer"
  | "loadBalancing"
  | "serverless"
  | "cdn";

export const COST_SERVICE_LABELS: Record<CostService, string> = {
  compute: "Compute",
  storage: "Storage",
  database: "Database",
  transfer: "Data transfer",
  loadBalancing: "Load balancing",
  serverless: "Serverless",
  cdn: "CDN",
};

export interface CostBreakdown {
  provider: CostProvider;
  byService: Record<CostService, number>;
  /** Estimated cost for one month, in dollars. */
  monthly: number;
  /** Monthly cost times 12. */
  annual: number;
  /** Monthly cost per million requests served, or 0 when no requests are given. */
  costPerMillionRequests: number;
  /** Each service's share of the monthly total, 0..1. */
  distribution: Record<CostService, number>;
}

function safe(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Price one architecture from the dataset. Every line is quantity times the dataset rate. */
export function calculateCost(inputs: CostInputs): CostBreakdown {
  const provider = getCostProvider(inputs.providerId) ?? COST_PROVIDERS[0];
  const hours = safe(inputs.computeHoursPerMonth);
  const byService: Record<CostService, number> = {
    compute: safe(inputs.computeInstances) * provider.computePerHour[inputs.computeSize] * hours,
    storage: safe(inputs.storageGb) * provider.storagePerGbMonth,
    database:
      safe(inputs.dbInstances) * provider.dbPerHour * hours +
      safe(inputs.dbStorageGb) * provider.dbStoragePerGbMonth,
    transfer: safe(inputs.transferGb) * provider.transferPerGb,
    loadBalancing: safe(inputs.lbHours) * provider.lbPerHour + safe(inputs.lbGb) * provider.lbPerGb,
    serverless:
      safe(inputs.serverlessRequestsM) * provider.serverlessPerMillionRequests +
      safe(inputs.serverlessGbSeconds) * provider.serverlessPerGbSecond,
    cdn: safe(inputs.cdnGb) * provider.cdnPerGb,
  };
  const monthly = (Object.values(byService) as number[]).reduce((sum, value) => sum + value, 0);
  const requestsM = safe(inputs.requestsPerMonthM);
  const distribution = Object.fromEntries(
    (Object.entries(byService) as [CostService, number][]).map(([service, value]) => [
      service,
      monthly > 0 ? value / monthly : 0,
    ]),
  ) as Record<CostService, number>;
  return {
    provider,
    byService,
    monthly,
    annual: monthly * 12,
    costPerMillionRequests: requestsM > 0 ? monthly / requestsM : 0,
    distribution,
  };
}

/** Two architectures priced side by side, with the difference in plain numbers. */
export interface CostComparison {
  first: CostBreakdown;
  second: CostBreakdown;
  monthlyDifference: number;
  annualDifference: number;
  /** "first" when the first architecture is cheaper, "second" when the second is, "equal" when they match. */
  cheaper: "first" | "second" | "equal";
}

export function compareCosts(firstInputs: CostInputs, secondInputs: CostInputs): CostComparison {
  const first = calculateCost(firstInputs);
  const second = calculateCost(secondInputs);
  const monthlyDifference = Math.abs(first.monthly - second.monthly);
  const cheaper =
    first.monthly < second.monthly ? "first" : second.monthly < first.monthly ? "second" : "equal";
  return {
    first,
    second,
    monthlyDifference,
    annualDifference: monthlyDifference * 12,
    cheaper,
  };
}
