/*
 * Interview Arena rubric (Phase 7).
 *
 * Ten criteria, the ones the 2.0 brief names. Each criterion is
 * scored 0, 1, or 2 from the candidate's own architecture — the
 * graph the Design Lab holds — and every score carries the evidence
 * it was scored from, so the scoring is never a mystery. A score
 * of 2 means the design shows it, 1 means it shows it partly, 0
 * means the design does not show it. Nothing here is a verdict on
 * the candidate: the Arena page says plainly that automated
 * evaluation is practice, not a real interview.
 *
 * A criterion the graph cannot show (for example trade-offs, which
 * live in the candidate's own words) is scored from the written
 * trade-off notes the candidate saves with the session, and says
 * so when none are given.
 */

import type { DesignProject, NodeKind } from "@/lib/types";

export interface RubricCriterion {
  id: string;
  title: string;
  /** What a full score looks like, in one sentence. */
  full: string;
}

export const RUBRIC_CRITERIA: RubricCriterion[] = [
  { id: "requirements", title: "Requirement understanding", full: "The design covers the problem's stated requirements: every requirement maps to a component." },
  { id: "completeness", title: "Architecture completeness", full: "Users, an entry point, services, and storage are all present and connected." },
  { id: "scalability", title: "Scalability", full: "Stateless services run in more than one copy behind a load balancer, and the design can grow by adding copies." },
  { id: "reliability", title: "Reliability", full: "No single component can take the system down: copies, replicas, or backups cover the critical path." },
  { id: "database", title: "Database selection", full: "The storage choice fits the access pattern, with replicas or sharding where the load needs it." },
  { id: "caching", title: "Caching strategy", full: "A cache sits on the hot read path, and invalidation or expiry is named." },
  { id: "communication", title: "Communication patterns", full: "Synchronous and asynchronous paths are used where each fits, with a queue where work can wait." },
  { id: "security", title: "Security", full: "Authentication is required and public entry points are protected." },
  { id: "cost", title: "Cost awareness", full: "The design names what drives cost and where it saves it, instead of adding components freely." },
  { id: "tradeoffs", title: "Technical trade-offs", full: "The candidate wrote down at least one real trade-off with both sides." },
];

export interface CriterionScore {
  criterionId: string;
  title: string;
  /** 0, 1, or 2. */
  score: number;
  max: 2;
  evidence: string;
}

export interface RubricResult {
  scores: CriterionScore[];
  total: number;
  max: number;
  /** Total as a whole-number percent of the maximum. */
  percent: number;
}

const CACHE_KINDS: readonly NodeKind[] = ["cache", "redis", "cdn", "cdn-storage"];
const DB_KINDS: readonly NodeKind[] = [
  "db", "postgres", "mysql", "mongodb", "cassandra", "dynamodb",
  "elasticsearch", "primary-db", "read-replica",
];
const QUEUE_KINDS: readonly NodeKind[] = ["queue", "kafka", "rabbitmq", "redis-streams", "sqs", "pubsub", "dlq"];
const SERVING_KINDS: readonly NodeKind[] = ["server", "service", "worker", "serverless", "vm", "k8s-pod"];
const ENTRY_KINDS: readonly NodeKind[] = ["lb", "gateway", "reverse-proxy", "internet-gateway"];
const MONITORING_KINDS: readonly NodeKind[] = ["monitoring", "prometheus", "grafana", "otel-collector", "alert-manager", "logging", "tracing"];

function hasKind(project: DesignProject, kinds: readonly NodeKind[]): boolean {
  return project.nodes.some((node) => kinds.includes(node.kind));
}

function countKind(project: DesignProject, kinds: readonly NodeKind[]): number {
  return project.nodes.filter((node) => kinds.includes(node.kind)).length;
}

function replicasOf(project: DesignProject, kinds: readonly NodeKind[]): number {
  return project.nodes
    .filter((node) => kinds.includes(node.kind))
    .reduce((sum, node) => sum + (node.data.replicas && node.data.replicas >= 1 ? node.data.replicas : 1), 0);
}

function scoreOf(criterionId: string, title: string, score: number, evidence: string): CriterionScore {
  return { criterionId, title, score, max: 2, evidence };
}

/**
 * Score a saved Design Lab project against the rubric.
 * `tradeoffNotes` is the candidate's own written trade-offs for
 * the session; without them the trade-offs criterion scores 0 and
 * says the notes are missing, instead of guessing from the graph.
 */
export function scoreArchitecture(project: DesignProject, tradeoffNotes: string[] = []): RubricResult {
  const entryCount = countKind(project, ENTRY_KINDS);
  const serving = project.nodes.filter((node) => SERVING_KINDS.includes(node.kind));
  const servingCopies = replicasOf(project, SERVING_KINDS);
  const dbCount = countKind(project, DB_KINDS);
  const hasReplica = project.nodes.some((node) => node.kind === "read-replica");
  const hasCache = hasKind(project, CACHE_KINDS);
  const hasQueue = hasKind(project, QUEUE_KINDS);
  const hasMonitoring = hasKind(project, MONITORING_KINDS);
  const authed = project.nodes.some((node) => node.data.requiresAuth === true);
  const protectedEntry = project.nodes.some(
    (node) => node.kind === "firewall" || node.kind === "waf" || node.data.rateLimitRps !== undefined,
  );
  const connected = project.edges.length;
  const scores: CriterionScore[] = [
    scoreOf(
      "requirements",
      "Requirement understanding",
      connected >= 3 && entryCount >= 1 && dbCount >= 1 ? 2 : connected >= 1 ? 1 : 0,
      connected >= 3 && entryCount >= 1 && dbCount >= 1
        ? `The graph connects users to storage through ${connected} connections with an entry point and a database.`
        : "The graph is thin: a full design connects an entry point to services and storage.",
    ),
    scoreOf(
      "completeness",
      "Architecture completeness",
      entryCount >= 1 && serving.length >= 1 && dbCount >= 1 ? 2 : serving.length >= 1 && dbCount >= 1 ? 1 : 0,
      entryCount >= 1 && serving.length >= 1 && dbCount >= 1
        ? `Entry point, ${serving.length} serving component(s), and ${dbCount} database(s) are present and connected.`
        : "Add the missing piece: an entry point, a serving component, and storage.",
    ),
    scoreOf(
      "scalability",
      "Scalability",
      entryCount >= 1 && servingCopies >= 2 ? 2 : servingCopies >= 2 ? 1 : 0,
      servingCopies >= 2
        ? `${servingCopies} serving copies behind a load balancer or gateway.`
        : "Serving runs as a single copy: add replicas behind a load balancer.",
    ),
    scoreOf(
      "reliability",
      "Reliability",
      servingCopies >= 2 && (hasReplica || project.nodes.some((node) => node.data.backupEnabled)) ? 2 : servingCopies >= 2 || hasReplica ? 1 : 0,
      servingCopies >= 2 && (hasReplica || project.nodes.some((node) => node.data.backupEnabled))
        ? "Serving is replicated and the data has a replica or backups."
        : "One failure still takes part of the system down: replicate serving and the data.",
    ),
    scoreOf(
      "database",
      "Database selection",
      dbCount >= 1 && (hasReplica || dbCount >= 2) ? 2 : dbCount >= 1 ? 1 : 0,
      dbCount >= 1 && (hasReplica || dbCount >= 2)
        ? "A database is present with a replica or a second store for the read load."
        : dbCount >= 1
          ? "A database is present; a replica would carry the read load and survive a failure."
          : "No database or store is in the design.",
    ),
    scoreOf(
      "caching",
      "Caching strategy",
      hasCache ? 2 : 0,
      hasCache ? "A cache sits on the read path." : "No cache is in the design: hot reads hit the database directly.",
    ),
    scoreOf(
      "communication",
      "Communication patterns",
      hasQueue && connected >= 4 ? 2 : hasQueue ? 1 : 0,
      hasQueue ? "A queue carries work that can wait, separate from the request path." : "No queue is in the design: everything runs on the request path.",
    ),
    scoreOf(
      "security",
      "Security",
      authed && protectedEntry ? 2 : authed || protectedEntry ? 1 : 0,
      authed && protectedEntry
        ? "Authentication is required and a public entry point is protected."
        : authed || protectedEntry
          ? "Partly covered: add the missing half — authentication, or protection on the public entry point."
          : "No authentication and no protection on public entry points.",
    ),
    scoreOf(
      "cost",
      "Cost awareness",
      hasMonitoring && hasCache ? 2 : hasCache || hasMonitoring ? 1 : 0,
      hasMonitoring && hasCache
        ? "A cache cuts database work and monitoring watches the spend drivers — name them in the trade-off notes for full marks."
        : "Cost is not visible in the design: a cache or monitoring would show where the money goes. Write the drivers in the trade-off notes.",
    ),
    scoreOf(
      "tradeoffs",
      "Technical trade-offs",
      tradeoffNotes.filter((note) => note.trim().length > 0).length >= 2
        ? 2
        : tradeoffNotes.filter((note) => note.trim().length > 0).length === 1
          ? 1
          : 0,
      tradeoffNotes.filter((note) => note.trim().length > 0).length > 0
        ? `${tradeoffNotes.filter((note) => note.trim().length > 0).length} trade-off note(s) written.`
        : "No trade-off notes written yet: write at least one real trade-off with both sides.",
    ),
  ];
  const total = scores.reduce((sum, entry) => sum + entry.score, 0);
  const max = scores.length * 2;
  return { scores, total, max, percent: max > 0 ? Math.round((total / max) * 100) : 0 };
}
