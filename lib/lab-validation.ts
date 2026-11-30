/*
 * Architecture validation engine.
 *
 * Rule-based findings over the Design Lab graph. Every finding names
 * the nodes and edges involved, carries a severity, and says plainly
 * whether it is a definite problem or a conditional one — a
 * conditional finding always states its condition ("this would be a
 * problem if…"). There is deliberately no overall score: a single
 * number cannot say whether an architecture is ready for production,
 * and presenting one would pretend otherwise.
 *
 * The rules read only what the graph and the node configs say. A
 * rule that needs information the graph does not carry (for example
 * real traffic) says so in its condition instead of guessing.
 */

import type { LabNodeData, NodeKind } from "@/lib/types";

export type ValidationSeverity =
  | "Critical"
  | "High"
  | "Medium"
  | "Low"
  | "Informational";

export type ValidationRule =
  | "single-point-of-failure"
  | "missing-redundancy"
  | "unprotected-public-endpoint"
  | "missing-authentication"
  | "missing-rate-limiting"
  | "database-bottleneck"
  | "insufficient-capacity"
  | "missing-caching"
  | "missing-monitoring"
  | "unbounded-queue"
  | "missing-retry"
  | "missing-disaster-recovery"
  | "poorly-defined-dependencies";

export interface ValidationFinding {
  id: string;
  rule: ValidationRule;
  severity: ValidationSeverity;
  title: string;
  description: string;
  nodeIds: string[];
  edgeIds: string[];
  /** True when the graph itself proves the problem; false when it depends on the stated condition. */
  definite: boolean;
  /** For conditional findings: the "if…" that would make it a problem. */
  condition?: string;
  recommendation: string;
}

export interface ValidationNode {
  id: string;
  kind: NodeKind;
  label: string;
  data: LabNodeData;
}

export interface ValidationEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  kind?: string;
}

const DB_KINDS: readonly NodeKind[] = [
  "db",
  "postgres",
  "mysql",
  "mongodb",
  "cassandra",
  "dynamodb",
  "elasticsearch",
  "primary-db",
  "read-replica",
];

const STORAGE_KINDS: readonly NodeKind[] = [
  ...DB_KINDS,
  "object-storage",
  "block-storage",
  "file-storage",
  "distributed-storage",
  "cdn-storage",
];

const CACHE_KINDS: readonly NodeKind[] = [
  "cache",
  "redis",
  "cdn",
  "cdn-storage",
];

const QUEUE_KINDS: readonly NodeKind[] = [
  "queue",
  "kafka",
  "rabbitmq",
  "redis-streams",
  "sqs",
  "pubsub",
  "dlq",
];

const MONITORING_KINDS: readonly NodeKind[] = [
  "monitoring",
  "prometheus",
  "grafana",
  "otel-collector",
  "alert-manager",
  "logging",
  "tracing",
];

const AUTH_KINDS: readonly NodeKind[] = [
  "auth-service",
  "authz-service",
  "oauth-provider",
  "jwt-service",
];

const ENTRY_KINDS: readonly NodeKind[] = [
  "lb",
  "gateway",
  "reverse-proxy",
  "internet-gateway",
  "waf",
  "firewall",
];

const SERVING_KINDS: readonly NodeKind[] = [
  "server",
  "service",
  "worker",
  "serverless",
  "vm",
  "k8s-pod",
  "gateway",
  "lb",
];

function effectiveReplicas(node: ValidationNode): number {
  return node.data.replicas && node.data.replicas >= 1
    ? node.data.replicas
    : 1;
}

function labelOf(nodes: ValidationNode[], id: string): string {
  return nodes.find((node) => node.id === id)?.label ?? id;
}

/** Nodes reachable from `starts` following edges, optionally skipping one node. */
function reachableFrom(
  starts: string[],
  edges: ValidationEdge[],
  skipId?: string,
): Set<string> {
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    if (!outgoing.has(edge.source)) outgoing.set(edge.source, []);
    outgoing.get(edge.source)?.push(edge.target);
  }
  const seen = new Set<string>();
  const queue = [...starts];
  for (const start of starts) seen.add(start);
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (current === skipId) continue;
    for (const next of outgoing.get(current) ?? []) {
      if (next === skipId || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

export function validateArchitecture(
  nodes: ValidationNode[],
  edges: ValidationEdge[],
): ValidationFinding[] {
  const findings: ValidationFinding[] = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const hasKind = (kinds: readonly NodeKind[]) =>
    nodes.some((node) => kinds.includes(node.kind));
  const kindOf = (id: string) => byId.get(id)?.kind;

  // --- Single point of failure -------------------------------------
  // A node is a single point of failure when removing it leaves no
  // path from any user-facing entry to any database or store, while
  // such a path existed with it in place. Replicas of 2 or more
  // mean the node itself is redundant, so it is not flagged.
  const sources = nodes.filter(
    (node) => node.kind === "user" || node.kind === "client",
  );
  const entryNodes =
    sources.length > 0
      ? sources
      : nodes.filter(
          (node) =>
            !edges.some((edge) => edge.target === node.id) &&
            node.kind !== "user",
        );
  const sinks = nodes.filter((node) => DB_KINDS.includes(node.kind));
  if (entryNodes.length > 0 && sinks.length > 0) {
    const baseline = reachableFrom(
      entryNodes.map((node) => node.id),
      edges,
    );
    const sinkReached = sinks.some((sink) => baseline.has(sink.id));
    if (sinkReached) {
      for (const node of nodes) {
        if (node.kind === "user" || node.kind === "client") continue;
        if (!baseline.has(node.id)) continue;
        if (effectiveReplicas(node) >= 2) continue;
        const without = reachableFrom(
          entryNodes.map((entry) => entry.id),
          edges,
          node.id,
        );
        if (sinks.some((sink) => without.has(sink.id))) continue;
        const critical =
          node.kind === "lb" ||
          node.kind === "gateway" ||
          DB_KINDS.includes(node.kind);
        findings.push({
          id: `spof-${node.id}`,
          rule: "single-point-of-failure",
          severity: critical ? "Critical" : "High",
          title: `${node.label} is a single point of failure`,
          description: `Every path from ${entryNodes.map((entry) => entry.label).join(", ")} to storage runs through ${node.label}. If it goes down, no request can reach the data.`,
          nodeIds: [node.id],
          edgeIds: edges
            .filter((edge) => edge.source === node.id || edge.target === node.id)
            .map((edge) => edge.id),
          definite: true,
          recommendation: `Run at least 2 copies of ${node.label} (set replicas to 2 or more) or add a second node that offers the same path.`,
        });
      }
    }
  }

  // --- Missing redundancy -------------------------------------------
  // A serving, database or cache node with one copy and no sibling
  // of the same kind has nothing to take over when it fails.
  for (const node of nodes) {
    const redundantKind =
      SERVING_KINDS.includes(node.kind) || DB_KINDS.includes(node.kind);
    if (!redundantKind) continue;
    if (effectiveReplicas(node) >= 2) continue;
    const sibling = nodes.some(
      (other) => other.id !== node.id && other.kind === node.kind,
    );
    if (sibling) continue;
    // A node already flagged as a single point of failure does not
    // need the same warning twice.
    if (findings.some((finding) => finding.id === `spof-${node.id}`)) continue;
    findings.push({
      id: `redundancy-${node.id}`,
      rule: "missing-redundancy",
      severity: "Medium",
      title: `${node.label} has no redundancy`,
      description: `${node.label} runs as a single copy with no second node of the same kind.`,
      nodeIds: [node.id],
      edgeIds: [],
      definite: false,
      condition: "This would be a problem if the node fails, is restarted for a deploy, or needs maintenance while traffic is flowing.",
      recommendation: `Set replicas to 2 or more on ${node.label}, or add a second ${node.label} node behind the same entry point.`,
    });
  }

  // --- Unprotected public endpoints ----------------------------------
  // An entry point that anyone on the internet can reach, with no
  // firewall or WAF in front of it and no authentication required.
  const hasShield = hasKind(["firewall", "waf", "security"]);
  for (const node of nodes) {
    const isEntry =
      ENTRY_KINDS.includes(node.kind) || node.data.isPublic === true;
    if (!isEntry) continue;
    // A rate limit, required authentication, or a firewall/WAF in
    // front of the entry point all count as protection: the finding
    // is for an entry point with none of them.
    if (hasShield) continue;
    if (node.data.requiresAuth === true) continue;
    if (node.data.rateLimitRps !== undefined && node.data.rateLimitRps > 0) {
      continue;
    }
    const isPublic = node.data.isPublic === true;
    findings.push({
      id: `public-${node.id}`,
      rule: "unprotected-public-endpoint",
      severity: "High",
      title: `${node.label} is reachable without protection`,
      description: isPublic
        ? `${node.label} is marked as reachable directly from the internet, with no firewall or WAF in front of it and no authentication required.`
        : `${node.label} is an entry point with no firewall or WAF in front of it and no authentication required.`,
      nodeIds: [node.id],
      edgeIds: [],
      definite: isPublic,
      condition: isPublic
        ? undefined
        : "This would be a problem if this entry point is reachable from the internet rather than only from inside a private network.",
      recommendation: `Put a firewall or WAF in front of ${node.label}, require authentication on it, or both.`,
    });
  }

  // --- Missing authentication ---------------------------------------
  const hasAuth = hasKind(AUTH_KINDS);
  if (!hasAuth) {
    const exposed = nodes.filter(
      (node) =>
        (node.kind === "server" ||
          node.kind === "service" ||
          node.kind === "gateway" ||
          node.kind === "worker") &&
        node.data.requiresAuth !== true,
    );
    for (const node of exposed) {
      findings.push({
        id: `auth-${node.id}`,
        rule: "missing-authentication",
        severity: "Medium",
        title: `${node.label} has no authentication`,
        description: `${node.label} does not require callers to prove who they are, and the design has no authentication service, authorization service, OAuth provider, or JWT service anywhere.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if this service handles requests from users or other services that need identity checks. Internal-only traffic between trusted services may not need it.",
        recommendation: `Add an authentication service and set "Requires authentication" on ${node.label}, or confirm the service only ever receives trusted internal traffic.`,
      });
    }
  }

  // --- Missing rate limiting -----------------------------------------
  const hasLimitedEntry = nodes.some(
    (node) =>
      ENTRY_KINDS.includes(node.kind) &&
      node.data.rateLimitRps !== undefined &&
      node.data.rateLimitRps > 0,
  );
  if (!hasLimitedEntry) {
    for (const node of nodes) {
      if (!ENTRY_KINDS.includes(node.kind) && node.kind !== "server") continue;
      if (node.data.rateLimitRps !== undefined && node.data.rateLimitRps > 0) continue;
      findings.push({
        id: `ratelimit-${node.id}`,
        rule: "missing-rate-limiting",
        severity: node.data.isPublic === true ? "High" : "Medium",
        title: `${node.label} has no rate limit`,
        description: `${node.label} accepts requests with no configured limit, so one client can flood it.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if this endpoint receives traffic from the internet or from clients you do not control.",
        recommendation: `Set a rate limit in requests per second on ${node.label}.`,
      });
    }
  }

  // --- Database bottlenecks ------------------------------------------
  for (const node of nodes) {
    if (!DB_KINDS.includes(node.kind)) continue;
    const readers = new Set(
      edges
        .filter((edge) => edge.target === node.id)
        .map((edge) => edge.source),
    );
    if (readers.size < 3) continue;
    if (hasKind(["read-replica"])) continue;
    findings.push({
      id: `db-bottleneck-${node.id}`,
      rule: "database-bottleneck",
      severity: "Medium",
      title: `${node.label} serves many readers with no replica`,
      description: `${readers.size} different nodes connect to ${node.label} and there is no read replica to share the load.`,
      nodeIds: [node.id, ...readers],
      edgeIds: edges
        .filter((edge) => edge.target === node.id)
        .map((edge) => edge.id),
      definite: false,
      condition: "This would be a problem if read traffic grows: every read hits the one database, and reads will slow down writes.",
      recommendation: `Add a read replica and send reads to it, keeping writes on ${node.label}.`,
    });
  }

  // --- Insufficient capacity -----------------------------------------
  for (const node of nodes) {
    const capacity = node.data.capacity;
    if (!capacity) {
      findings.push({
        id: `capacity-unset-${node.id}`,
        rule: "insufficient-capacity",
        severity: "Informational",
        title: `${node.label} has no capacity set`,
        description: `${node.label} has no capacity number, so capacity cannot be checked for it.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: true,
        recommendation: `Set a capacity on ${node.label} in the properties panel.`,
      });
      continue;
    }
    if (capacity.unit !== "req/s") continue;
    if (capacity.value >= 100) continue;
    const onPath = edges.some(
      (edge) => edge.source === node.id || edge.target === node.id,
    );
    if (!onPath) continue;
    findings.push({
      id: `capacity-low-${node.id}`,
      rule: "insufficient-capacity",
      severity: "Medium",
      title: `${node.label} has very low capacity`,
      description: `${node.label} is configured for ${capacity.value} requests per second, which is low for a node on a request path.`,
      nodeIds: [node.id],
      edgeIds: [],
      definite: false,
      condition: `This would be a problem if traffic to ${node.label} rises above ${capacity.value} requests per second.`,
      recommendation: `Raise the capacity on ${node.label} or add replicas to share the load.`,
    });
  }

  // --- Missing caching ------------------------------------------------
  if (hasKind(DB_KINDS) && !hasKind(CACHE_KINDS)) {
    const dbNode = nodes.find((node) => DB_KINDS.includes(node.kind));
    const reader = nodes.find(
      (node) =>
        (node.kind === "server" || node.kind === "service") &&
        edges.some((edge) => edge.source === node.id && kindOf(edge.target) && DB_KINDS.includes(kindOf(edge.target) as NodeKind)),
    );
    if (dbNode && reader) {
      findings.push({
        id: "caching-missing",
        rule: "missing-caching",
        severity: "Low",
        title: "Reads hit the database directly",
        description: `${reader.label} reads from ${dbNode.label} with no cache anywhere in the design, so repeated reads all hit the database.`,
        nodeIds: [reader.id, dbNode.id],
        edgeIds: edges
          .filter((edge) => edge.source === reader.id && edge.target === dbNode.id)
          .map((edge) => edge.id),
        definite: false,
        condition: "This would be a problem if the same data is read often: a cache would answer those reads without touching the database.",
        recommendation: `Add a cache node between ${reader.label} and ${dbNode.label} for data that is read often and changes rarely.`,
      });
    }
  }

  // --- Missing monitoring ---------------------------------------------
  if (nodes.length > 0 && !hasKind(MONITORING_KINDS)) {
    findings.push({
      id: "monitoring-missing",
      rule: "missing-monitoring",
      severity: "Medium",
      title: "Nothing watches this system",
      description:
        "The design has no monitoring, logging, tracing, or alerting component, so failures and slowdowns would go unnoticed.",
      nodeIds: [],
      edgeIds: [],
      definite: false,
      condition: "This would be a problem if this system runs in production, where someone needs to know when it breaks.",
      recommendation: "Add a monitoring or logging node and connect the services to it.",
    });
  }

  // --- Unbounded queues -------------------------------------------------
  for (const node of nodes) {
    if (!QUEUE_KINDS.includes(node.kind)) continue;
    if (node.kind === "dlq") continue;
    if (!hasKind(["dlq"])) {
      findings.push({
        id: `queue-dlq-${node.id}`,
        rule: "unbounded-queue",
        severity: "Medium",
        title: `${node.label} has no dead-letter queue`,
        description: `Messages that keep failing on ${node.label} have nowhere to go, so they are retried forever or dropped silently.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if a message can fail repeatedly, for example when a consumer has a bug or a downstream service is down.",
        recommendation: `Add a dead-letter queue and route messages there after a few failed attempts.`,
      });
    }
    if (!node.data.capacity) {
      findings.push({
        id: `queue-cap-${node.id}`,
        rule: "unbounded-queue",
        severity: "Low",
        title: `${node.label} has no maximum depth set`,
        description: `${node.label} has no capacity set, so there is no stated limit on how many messages it can hold.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if producers outrun consumers for a while: the queue would grow without a stated bound.",
        recommendation: `Set a capacity on ${node.label} and decide what happens when it fills.`,
      });
    }
  }

  // --- Missing retry strategies ----------------------------------------
  for (const node of nodes) {
    const retryKind =
      node.kind === "server" ||
      node.kind === "service" ||
      node.kind === "worker";
    if (!retryKind) continue;
    if (node.data.failureBehaviour !== undefined) continue;
    const callsOut = edges.some((edge) => edge.source === node.id);
    if (!callsOut) continue;
    findings.push({
      id: `retry-${node.id}`,
      rule: "missing-retry",
      severity: "Low",
      title: `${node.label} has no failure behaviour set`,
      description: `${node.label} calls other nodes but has no failure behaviour configured, so a failed call has no stated outcome.`,
      nodeIds: [node.id],
      edgeIds: edges
        .filter((edge) => edge.source === node.id)
        .map((edge) => edge.id),
      definite: false,
      condition: "This would be a problem if a call from this node fails: without a retry, fallback, or fail-fast rule the result is undefined.",
      recommendation: `Set a failure behaviour on ${node.label}: retry, fall back to a safe answer, degrade gracefully, or fail fast.`,
    });
  }

  // --- Missing disaster recovery ---------------------------------------
  const regions = new Set(
    nodes
      .map((node) => node.data.region)
      .filter((region): region is string => Boolean(region)),
  );
  for (const node of nodes) {
    if (!STORAGE_KINDS.includes(node.kind)) continue;
    // A read replica copies the primary; its own disaster recovery
    // is the primary's, so it is not flagged on its own.
    if (node.kind === "read-replica") continue;
    if (node.data.backupEnabled !== true) {
      findings.push({
        id: `dr-${node.id}`,
        rule: "missing-disaster-recovery",
        severity: "High",
        title: `${node.label} has no backups`,
        description: `${node.label} holds data but has no backup enabled, so losing it means losing the data.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if the primary copy is lost, for example through a disk failure, a bad deploy, or an accidental delete.",
        recommendation: `Enable backups on ${node.label} and check that a restore actually works.`,
      });
    } else if (regions.size <= 1) {
      findings.push({
        id: `dr-region-${node.id}`,
        rule: "missing-disaster-recovery",
        severity: "Medium",
        title: `${node.label} lives in a single region`,
        description: `${node.label} is backed up, but every node in the design sits in one region or has no region set.`,
        nodeIds: [node.id],
        edgeIds: [],
        definite: false,
        condition: "This would be a problem if the whole region fails: backups in the same region go down with it.",
        recommendation: "Keep a copy of the data in a second region, or confirm a single region is acceptable for this system.",
      });
    }
  }

  // --- Poorly defined dependencies --------------------------------------
  const unlabeled = edges.filter(
    (edge) => !edge.label || edge.label.trim() === "",
  );
  if (unlabeled.length > 0) {
    findings.push({
      id: "deps-unlabeled-edges",
      rule: "poorly-defined-dependencies",
      severity: "Low",
      title: `${unlabeled.length} connection${unlabeled.length === 1 ? " has" : "s have"} no label`,
      description: unlabeled
        .map(
          (edge) =>
            `${labelOf(nodes, edge.source)} to ${labelOf(nodes, edge.target)}`,
        )
        .join("; "),
      nodeIds: [],
      edgeIds: unlabeled.map((edge) => edge.id),
      definite: true,
      recommendation: "Label each connection with what flows across it, for example \"reads\" or \"publishes events\".",
    });
  }
  for (const node of nodes) {
    if (node.kind === "user" || node.kind === "client") continue;
    const connected = edges.some(
      (edge) => edge.source === node.id || edge.target === node.id,
    );
    if (connected) continue;
    findings.push({
      id: `deps-isolated-${node.id}`,
      rule: "poorly-defined-dependencies",
      severity: "Low",
      title: `${node.label} is not connected to anything`,
      description: `${node.label} sits on the canvas with no connections, so it plays no part in the design.`,
      nodeIds: [node.id],
      edgeIds: [],
      definite: true,
      recommendation: `Connect ${node.label} to the rest of the design, or remove it.`,
    });
  }

  return findings;
}

/** Count findings by severity, for the panel's filter labels. */
export function countBySeverity(
  findings: ValidationFinding[],
): Record<ValidationSeverity, number> {
  const counts: Record<ValidationSeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Informational: 0,
  };
  for (const finding of findings) counts[finding.severity]++;
  return counts;
}
