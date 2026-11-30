import { describe, expect, it } from "vitest";
import {
  countBySeverity,
  validateArchitecture,
  type ValidationEdge,
  type ValidationNode,
} from "./lab-validation";
import type { LabNodeData, NodeKind } from "./types";

function node(
  id: string,
  kind: NodeKind,
  label: string,
  data: Partial<LabNodeData> = {},
): ValidationNode {
  return {
    id,
    kind,
    label,
    data: {
      label,
      kind,
      capacity: { value: 5000, unit: "req/s" },
      replicas: 2,
      region: "eu-west-1",
      failureBehaviour: "retry",
      requiresAuth: true,
      rateLimitRps: 10000,
      backupEnabled: true,
      status: "healthy",
      ...data,
    },
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  label = "requests",
): ValidationEdge {
  return { id, source, target, label, kind: "request" };
}

/** A healthy three-tier graph: users, LB, two servers, DB + replica, cache, monitoring. */
function healthyGraph(): { nodes: ValidationNode[]; edges: ValidationEdge[] } {
  const nodes = [
    node("users", "client", "Users", {
      capacity: { value: 10000, unit: "connections" },
      replicas: undefined,
      requiresAuth: undefined,
      failureBehaviour: undefined,
      rateLimitRps: undefined,
    }),
    node("lb", "lb", "Load Balancer", { requiresAuth: undefined }),
    node("app-1", "server", "App Server 1"),
    node("app-2", "server", "App Server 2"),
    node("db", "primary-db", "Primary Database", {
      capacity: { value: 500, unit: "GB" },
      replicas: 1,
    }),
    node("replica", "read-replica", "Read Replica", {
      capacity: { value: 500, unit: "GB" },
      replicas: 1,
    }),
    node("cache", "cache", "Cache", {
      capacity: { value: 8, unit: "GB" },
      replicas: 1,
      requiresAuth: undefined,
    }),
    node("monitoring", "monitoring", "Monitoring", {
      capacity: { value: 1000, unit: "GB" },
      requiresAuth: undefined,
    }),
  ];
  const edges = [
    edge("e1", "users", "lb"),
    edge("e2", "lb", "app-1"),
    edge("e3", "lb", "app-2"),
    edge("e4", "app-1", "db"),
    edge("e5", "app-2", "db"),
    edge("e6", "app-1", "replica"),
    edge("e7", "app-1", "cache"),
    edge("e8", "db", "replica", "replication"),
    edge("e9", "app-1", "monitoring", "metrics"),
  ];
  return { nodes, edges };
}

describe("validateArchitecture", () => {
  it("finds nothing structural on a healthy graph except honest conditionals", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    // The primary database has one copy and lives in one region, so
    // two conditional findings are honest, not a clean bill of health.
    const definite = findings.filter((finding) => finding.definite);
    expect(definite).toEqual([]);
    expect(findings.every((finding) => finding.definite === false)).toBe(true);
    expect(findings.map((finding) => finding.rule)).toEqual(
      expect.arrayContaining(["missing-redundancy", "missing-disaster-recovery"]),
    );
  });

  it("flags a single load balancer as a definite single point of failure", () => {
    const { nodes, edges } = healthyGraph();
    const single = nodes.map((item) =>
      item.id === "lb" ? node("lb", "lb", "Load Balancer", { requiresAuth: undefined, replicas: 1 }) : item,
    );
    const findings = validateArchitecture(single, edges);
    const spof = findings.find(
      (finding) => finding.rule === "single-point-of-failure",
    );
    expect(spof).toBeDefined();
    expect(spof?.definite).toBe(true);
    expect(spof?.severity).toBe("Critical");
    expect(spof?.nodeIds).toEqual(["lb"]);
  });

  it("stays silent on single points of failure when the balancer is redundant", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    expect(
      findings.filter((finding) => finding.rule === "single-point-of-failure"),
    ).toEqual([]);
  });

  it("flags a lone worker as missing redundancy, conditionally", () => {
    const { nodes, edges } = healthyGraph();
    // A worker on a side path: removing it never breaks the
    // users-to-database path, so it is redundancy, not a SPOF.
    const withWorker = [
      ...nodes,
      node("worker", "worker", "Report Worker", { replicas: 1 }),
    ];
    const withWorkerEdges = [
      ...edges,
      edge("e10", "app-1", "worker", "queues reports"),
      edge("e11", "worker", "db", "writes reports"),
    ];
    const findings = validateArchitecture(withWorker, withWorkerEdges);
    const finding = findings.find(
      (item) => item.rule === "missing-redundancy" && item.nodeIds[0] === "worker",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
    expect(finding?.condition).toContain("if the node fails");
  });

  it("flags a public gateway with no protection at all, definitely", () => {
    const nodes = [
      node("users", "client", "Users", {
        capacity: { value: 10000, unit: "connections" },
        replicas: undefined,
        requiresAuth: undefined,
        failureBehaviour: undefined,
        rateLimitRps: undefined,
      }),
      node("gateway", "gateway", "API Gateway", {
        isPublic: true,
        requiresAuth: undefined,
        rateLimitRps: undefined,
      }),
      node("app", "server", "App Server"),
      node("db", "primary-db", "Primary Database", {
        capacity: { value: 500, unit: "GB" },
        replicas: 1,
      }),
      node("monitoring", "monitoring", "Monitoring", {
        capacity: { value: 1000, unit: "GB" },
        requiresAuth: undefined,
      }),
    ];
    const edges = [
      edge("e1", "users", "gateway"),
      edge("e2", "gateway", "app"),
      edge("e3", "app", "db"),
    ];
    const findings = validateArchitecture(nodes, edges);
    const finding = findings.find(
      (item) => item.rule === "unprotected-public-endpoint",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(true);
    expect(finding?.severity).toBe("High");
  });

  it("does not flag a public entry point that has a rate limit", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    expect(
      findings.filter(
        (finding) => finding.rule === "unprotected-public-endpoint",
      ),
    ).toEqual([]);
  });

  it("flags services with no authentication when the graph has no auth service", () => {
    const nodes = [
      node("users", "client", "Users", {
        capacity: { value: 10000, unit: "connections" },
        replicas: undefined,
        requiresAuth: undefined,
        failureBehaviour: undefined,
        rateLimitRps: undefined,
      }),
      node("app", "server", "App Server", { requiresAuth: undefined }),
      node("db", "primary-db", "Primary Database", {
        capacity: { value: 500, unit: "GB" },
        replicas: 1,
      }),
      node("monitoring", "monitoring", "Monitoring", {
        capacity: { value: 1000, unit: "GB" },
        requiresAuth: undefined,
      }),
    ];
    const edges = [
      edge("e1", "users", "app"),
      edge("e2", "app", "db"),
    ];
    const findings = validateArchitecture(nodes, edges);
    const finding = findings.find(
      (item) => item.rule === "missing-authentication",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
    expect(finding?.condition).toContain("if this service handles requests");
  });

  it("stays silent on authentication when services require it", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    expect(
      findings.filter((finding) => finding.rule === "missing-authentication"),
    ).toEqual([]);
  });

  it("flags a gateway with no rate limit", () => {
    const { nodes, edges } = healthyGraph();
    const unlimited = nodes.map((item) =>
      item.id === "lb"
        ? node("lb", "lb", "Load Balancer", {
            requiresAuth: undefined,
            rateLimitRps: undefined,
          })
        : item,
    );
    const findings = validateArchitecture(unlimited, edges);
    expect(
      findings.some((finding) => finding.rule === "missing-rate-limiting"),
    ).toBe(true);
  });

  it("flags a database serving three readers with no replica", () => {
    const nodes = [
      node("users", "client", "Users", {
        capacity: { value: 10000, unit: "connections" },
        replicas: undefined,
        requiresAuth: undefined,
        failureBehaviour: undefined,
        rateLimitRps: undefined,
      }),
      node("a", "server", "Service A"),
      node("b", "server", "Service B"),
      node("c", "server", "Service C"),
      node("db", "primary-db", "Primary Database", {
        capacity: { value: 500, unit: "GB" },
        replicas: 1,
      }),
      node("monitoring", "monitoring", "Monitoring", {
        capacity: { value: 1000, unit: "GB" },
        requiresAuth: undefined,
      }),
    ];
    const edges = [
      edge("e1", "users", "a"),
      edge("e2", "a", "db"),
      edge("e3", "b", "db"),
      edge("e4", "c", "db"),
    ];
    const findings = validateArchitecture(nodes, edges);
    const finding = findings.find(
      (item) => item.rule === "database-bottleneck",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
    expect(finding?.nodeIds).toContain("db");
  });

  it("flags an unset capacity as informational and definite", () => {
    const { nodes, edges } = healthyGraph();
    const unset = nodes.map((item) =>
      item.id === "app-1"
        ? { ...item, data: { ...item.data, capacity: undefined } }
        : item,
    );
    const findings = validateArchitecture(unset, edges);
    const finding = findings.find(
      (item) =>
        item.rule === "insufficient-capacity" && item.nodeIds[0] === "app-1",
    );
    expect(finding).toBeDefined();
    expect(finding?.severity).toBe("Informational");
    expect(finding?.definite).toBe(true);
  });

  it("flags very low request capacity, conditionally", () => {
    const { nodes, edges } = healthyGraph();
    const small = nodes.map((item) =>
      item.id === "app-1"
        ? node("app-1", "server", "App Server 1", {
            capacity: { value: 10, unit: "req/s" },
          })
        : item,
    );
    const findings = validateArchitecture(small, edges);
    const finding = findings.find(
      (item) =>
        item.rule === "insufficient-capacity" && item.nodeIds[0] === "app-1",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
    expect(finding?.condition).toContain("10 requests per second");
  });

  it("flags reads with no cache anywhere in the design", () => {
    const nodes = [
      node("users", "client", "Users", {
        capacity: { value: 10000, unit: "connections" },
        replicas: undefined,
        requiresAuth: undefined,
        failureBehaviour: undefined,
        rateLimitRps: undefined,
      }),
      node("app", "server", "App Server"),
      node("db", "primary-db", "Primary Database", {
        capacity: { value: 500, unit: "GB" },
        replicas: 1,
      }),
      node("monitoring", "monitoring", "Monitoring", {
        capacity: { value: 1000, unit: "GB" },
        requiresAuth: undefined,
      }),
    ];
    const edges = [edge("e1", "users", "app"), edge("e2", "app", "db")];
    const findings = validateArchitecture(nodes, edges);
    expect(
      findings.some((finding) => finding.rule === "missing-caching"),
    ).toBe(true);
  });

  it("flags a design with no monitoring at all", () => {
    const { nodes, edges } = healthyGraph();
    const blind = nodes.filter((item) => item.kind !== "monitoring");
    const findings = validateArchitecture(blind, edges);
    const finding = findings.find(
      (item) => item.rule === "missing-monitoring",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
    expect(finding?.condition).toContain("runs in production");
  });

  it("flags a queue with no dead-letter queue", () => {
    const nodes = [
      node("users", "client", "Users", {
        capacity: { value: 10000, unit: "connections" },
        replicas: undefined,
        requiresAuth: undefined,
        failureBehaviour: undefined,
        rateLimitRps: undefined,
      }),
      node("app", "server", "App Server"),
      node("queue", "queue", "Queue", {
        capacity: { value: 100000, unit: "messages" },
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("db", "primary-db", "Primary Database", {
        capacity: { value: 500, unit: "GB" },
        replicas: 1,
      }),
      node("monitoring", "monitoring", "Monitoring", {
        capacity: { value: 1000, unit: "GB" },
        requiresAuth: undefined,
      }),
    ];
    const edges = [
      edge("e1", "users", "app"),
      edge("e2", "app", "queue", "publishes"),
      edge("e3", "app", "db"),
    ];
    const findings = validateArchitecture(nodes, edges);
    const finding = findings.find(
      (item) => item.rule === "unbounded-queue" && item.nodeIds[0] === "queue",
    );
    expect(finding).toBeDefined();
    expect(finding?.definite).toBe(false);
  });

  it("flags a service with no failure behaviour set", () => {
    const { nodes, edges } = healthyGraph();
    const unset = nodes.map((item) =>
      item.id === "app-1"
        ? node("app-1", "server", "App Server 1", { failureBehaviour: undefined })
        : item,
    );
    const findings = validateArchitecture(unset, edges);
    expect(
      findings.some(
        (finding) =>
          finding.rule === "missing-retry" && finding.nodeIds[0] === "app-1",
      ),
    ).toBe(true);
  });

  it("flags a database with no backups", () => {
    const { nodes, edges } = healthyGraph();
    const unbacked = nodes.map((item) =>
      item.id === "db"
        ? node("db", "primary-db", "Primary Database", {
            capacity: { value: 500, unit: "GB" },
            replicas: 1,
            backupEnabled: undefined,
          })
        : item,
    );
    const findings = validateArchitecture(unbacked, edges);
    const finding = findings.find(
      (item) =>
        item.rule === "missing-disaster-recovery" && item.nodeIds[0] === "db",
    );
    expect(finding).toBeDefined();
    expect(finding?.severity).toBe("High");
    expect(finding?.definite).toBe(false);
  });

  it("flags unlabeled edges and isolated nodes as definite", () => {
    const { nodes, edges } = healthyGraph();
    const messy = [
      ...nodes,
      node("orphan", "service", "Orphan Service"),
    ];
    const messyEdges = [
      ...edges,
      { id: "e-mystery", source: "users", target: "app-2", kind: "request" },
    ];
    const findings = validateArchitecture(messy, messyEdges);
    const unlabeled = findings.find(
      (item) =>
        item.rule === "poorly-defined-dependencies" &&
        item.edgeIds.includes("e-mystery"),
    );
    expect(unlabeled).toBeDefined();
    expect(unlabeled?.definite).toBe(true);
    const isolated = findings.find(
      (item) =>
        item.rule === "poorly-defined-dependencies" &&
        item.nodeIds[0] === "orphan",
    );
    expect(isolated).toBeDefined();
    expect(isolated?.definite).toBe(true);
  });

  it("never produces a readiness score", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    const text = JSON.stringify(findings).toLowerCase();
    expect(text).not.toContain("readiness");
    expect(text).not.toContain("score");
    expect(text).not.toContain("production-ready");
  });

  it("counts findings by severity", () => {
    const { nodes, edges } = healthyGraph();
    const findings = validateArchitecture(nodes, edges);
    const counts = countBySeverity(findings);
    const total =
      counts.Critical +
      counts.High +
      counts.Medium +
      counts.Low +
      counts.Informational;
    expect(total).toBe(findings.length);
  });
});
