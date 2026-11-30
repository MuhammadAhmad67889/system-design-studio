/*
 * Core content types for System Design Studio.
 *
 * Everything the UI renders comes from these shapes, so lessons,
 * cheatsheets, case studies and quizzes are data — never hardcoded pages.
 * The data layer is local-first: typed data files in `data/`. A Supabase
 * backend can replace those files later without changing the UI, because
 * every read goes through the helpers in `lib/content.ts`.
 */

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

/** A single metric shown in a lesson's metric strip. */
export interface SimMetric {
  label: string;
  value: string;
  unit?: string;
  /** Visual tone; never the only signal — the label always carries meaning. */
  tone?: 'default' | 'good' | 'warn' | 'bad';
}

export type NodeKind =
  | 'user'
  | 'client'
  | 'dns'
  | 'lb'
  | 'gateway'
  | 'reverse-proxy'
  | 'firewall'
  | 'waf'
  | 'nat-gateway'
  | 'vpn'
  | 'internet-gateway'
  | 'server'
  | 'vm'
  | 'k8s-pod'
  | 'k8s-node'
  | 'serverless'
  | 'worker'
  | 'db'
  | 'postgres'
  | 'mysql'
  | 'mongodb'
  | 'cassandra'
  | 'dynamodb'
  | 'elasticsearch'
  | 'read-replica'
  | 'primary-db'
  | 'cache'
  | 'queue'
  | 'cdn'
  | 'object-storage'
  | 'block-storage'
  | 'file-storage'
  | 'distributed-storage'
  | 'cdn-storage'
  | 'service'
  | 'auth-service'
  | 'redis'
  | 'kafka'
  | 'rabbitmq'
  | 'redis-streams'
  | 'sqs'
  | 'pubsub'
  | 'dlq'
  | 'k8s'
  | 'docker'
  | 'monitoring'
  | 'prometheus'
  | 'grafana'
  | 'otel-collector'
  | 'alert-manager'
  | 'logging'
  | 'tracing'
  | 'security'
  | 'authz-service'
  | 'oauth-provider'
  | 'jwt-service'
  | 'iam'
  | 'secrets-manager'
  | 'encryption-service'
  | 'cloud-region';

export type NodeStatus = 'healthy' | 'busy' | 'degraded' | 'failed' | 'idle';

/** One box in a simulation diagram. Positions are in a 720x400 viewBox. */
export interface DiagramNode {
  id: string;
  kind: NodeKind;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  status?: NodeStatus;
  /** Short note shown under the node, e.g. "1 of 3 servers". */
  note?: string;
}

export type EdgeKind = 'request' | 'response' | 'replication' | 'async';

/** A connection between two diagram nodes. */
export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  kind?: EdgeKind;
}

/** Everything a simulation step needs to draw. */
export interface DiagramConfig {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /** Node ids to highlight in this step. */
  activeNodeIds?: string[];
  /** Edge ids ("from->to") that carry particles in this step. */
  activeEdgeIds?: string[];
  /** One-line plain-text summary of the diagram, for screen readers. */
  caption: string;
}

/** One numbered step inside a lesson. */
export interface LessonStep {
  id: string;
  title: string;
  explanation: string;
  metrics: SimMetric[];
  /** What changed compared with the previous step. */
  changed: string[];
  goodToKnow?: string;
  takeaway: string;
  diagram: DiagramConfig;
}

export interface LessonFormula {
  name: string;
  expression: string;
  note: string;
}

/** One quick check at the end of a lesson: a single question with four options. */
export interface LessonKnowledgeCheck {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

/** One hands-on exercise for a lesson: a small task the learner does, not just reads. */
export interface LessonExercise {
  title: string;
  task: string;
  steps: string[];
  successCriteria: string;
}

export interface Lesson {
  id: string;
  chapterId: string;
  number: number;
  title: string;
  durationMin: number;
  difficulty: Difficulty;
  intro: string;
  objectives: string[];
  steps: LessonStep[];
  summary: string;
  /** True while the lesson has no full content yet. The UI shows it as coming soon. */
  comingSoon?: boolean;
  formulas?: LessonFormula[];
  relatedCheatsheets?: string[];
  relatedCaseStudies?: string[];
  /*
   * Phase 6 additions. Every field is optional: a lesson shows only
   * the sections it actually carries, never placeholder text. The
   * content lives in data/lesson-extras.ts and is merged onto the
   * lessons in lib/content.ts, so the 40 lessons themselves are
   * untouched.
   */
  /** The idea in one or two plain sentences, no jargon. */
  simpleExplanation?: string;
  /** The same idea with the precise terms the lesson teaches. */
  technicalExplanation?: string;
  /** What this approach is good for. */
  advantages?: string[];
  /** What it costs, or where it falls short. */
  disadvantages?: string[];
  /** Mistakes learners and teams commonly make with this idea. */
  commonMistakes?: string[];
  knowledgeCheck?: LessonKnowledgeCheck;
  practicalExercise?: LessonExercise;
  /**
   * Playground scenario this lesson links to, e.g. 'cache-miss'.
   * Only the four simulation-linked lessons carry one.
   */
  simulationScenario?: ScenarioId;
  /** Plain sentence explaining what the linked scenario shows. */
  simulationBlurb?: string;
}

/** Playground scenario ids, re-declared here so the lesson type does not import the engine. */
export type ScenarioId =
  | 'baseline' | 'traffic-spike' | 'db-failure' | 'cache-miss'
  | 'server-overload' | 'autoscaling' | 'replication-lag'
  | 'queue-congestion' | 'network-latency';

export type ChapterColor = 'leaf' | 'amber' | 'sky' | 'lilac';

export interface Chapter {
  id: string;
  number: number;
  title: string;
  tagline: string;
  color: ChapterColor;
  lessons: Lesson[];
}

export interface CheatsheetSection {
  heading: string;
  body: string;
  bullets?: string[];
  formula?: string;
}

export interface Cheatsheet {
  id: string;
  title: string;
  category: string;
  summary: string;
  difficulty: Difficulty;
  readMin: number;
  sections: CheatsheetSection[];
  relatedLessons?: string[];
}

export interface CaseStudy {
  id: string;
  title: string;
  difficulty: Difficulty;
  estMin: number;
  problem: string;
  requirements: string[];
  estimates: { label: string; value: string; note: string }[];
  apis: { method: string; path: string; desc: string }[];
  dataModel: string[];
  architecture: string[];
  tradeoffs: { choice: string; pro: string; con: string }[];
  bottlenecks: string[];
  /*
   * Phase 6 additions (all four sections on every study). Cost
   * considerations name cost drivers and trade-offs in words only:
   * there is no pricing dataset in this phase, so no prices appear.
   */
  /** Non-functional requirements, grouped by quality (e.g. availability, latency). */
  nonFunctionalRequirements: { category: string; items: string[] }[];
  /** Things that can go wrong, what breaks, and how the design answers. */
  failureScenarios: { scenario: string; impact: string; mitigation: string }[];
  /** How the design grows when the exercise assumptions grow. */
  scalingStrategies: { trigger: string; approach: string }[];
  /** What drives cost up or down, and the trade-off behind each driver. No prices. */
  costConsiderations: { driver: string; tradeoff: string }[];
}

export interface QuizQuestion {
  id: string;
  topic: string;
  difficulty: Difficulty;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  hint: string;
  lessonId?: string;
}

/** One entry in the client-side search index. */
export interface SearchEntry {
  kind: 'lesson' | 'cheatsheet' | 'case-study' | 'quiz' | 'lab';
  id: string;
  title: string;
  subtitle: string;
  href: string;
  keywords: string;
}

/** Capacity as a number with a unit, so validation, cost and simulation can compute from it. */
export type CapacityUnit =
  | 'req/s'
  | 'GB'
  | 'vCPU'
  | 'messages'
  | 'connections'
  | 'items';

export interface NodeCapacity {
  value: number;
  unit: CapacityUnit;
}

/** What a node does when a call it makes fails. */
export type FailureBehaviour = 'fail-fast' | 'retry' | 'fallback' | 'degrade';

/** A node on the Design Lab canvas. */
export interface LabNodeData {
  label: string;
  kind: NodeKind;
  description?: string;
  /** Structured capacity: a number plus its unit. Old free-text capacities are migrated on load. */
  capacity?: NodeCapacity;
  /** Typical added latency this node contributes, in milliseconds. */
  latencyMs?: number;
  /** Availability target, 0–100. */
  availabilityPct?: number;
  /** Running copies of this node; 1 means a single copy. */
  replicas?: number;
  /** Deployment region, e.g. "eu-west-1". Free text, kept short. */
  region?: string;
  /** Maximum simultaneous connections this node accepts. */
  maxConnections?: number;
  failureBehaviour?: FailureBehaviour;
  /** Requests per second this node accepts before it starts refusing; unset means no limit configured. */
  rateLimitRps?: number;
  /** True when callers must prove who they are before this node answers. */
  requiresAuth?: boolean;
  /** True when this node is reachable directly from the internet. */
  isPublic?: boolean;
  /** True when this node's data is backed up on a schedule. */
  backupEnabled?: boolean;
  /** Extra key/value settings the owner adds; shown in the inspector, stored as-is. */
  customProperties?: Record<string, string>;
  status?: NodeStatus;
}

/** One saved snapshot of a project, for version history. */
export interface ProjectVersion {
  id: string;
  label: string;
  createdAt: string;
  nodes: DesignProject['nodes'];
  edges: DesignProject['edges'];
}

export interface DesignProject {
  id: string;
  name: string;
  updatedAt: string;
  nodes: { id: string; kind: NodeKind; label: string; x: number; y: number; data: LabNodeData }[];
  edges: { id: string; source: string; target: string; label?: string; kind?: EdgeKind }[];
  /** Saved versions, oldest first. Local only; nothing here syncs anywhere. */
  versions?: ProjectVersion[];
}

/*
 * Guided labs: one hands-on exercise per chapter. A lab is data —
 * steps the learner follows on the Design Lab canvas, a starter
 * template that loads onto the canvas, checks that read the canvas,
 * and a solution template the learner can reveal and load.
 */

/** One node in a lab template (starter or solution). Flow coordinates. */
export interface LabTemplateNode {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
  description?: string;
  capacity?: string;
}

export interface LabTemplateEdge {
  from: string;
  to: string;
  label?: string;
}

/** Nodes and edges a lab loads onto the canvas. */
export interface LabTemplate {
  nodes: LabTemplateNode[];
  edges: LabTemplateEdge[];
}

/**
 * One check on the learner's canvas. Auto checks are evaluated by
 * `evaluateLabCheck` in lib/labs.ts; a `self` check is a checklist
 * item the learner ticks themselves and is always labelled as such
 * in the UI — it never pretends to verify anything.
 */
export type LabCheck =
  | {
      id: string;
      kind: 'has-node';
      nodeKind: NodeKind;
      minCount: number;
      /** Optional label substring the node must carry, e.g. 'Metrics'. */
      label?: string;
      text: string;
    }
  | {
      id: string;
      kind: 'has-edge';
      fromKind: NodeKind;
      toKind: NodeKind;
      text: string;
    }
  | {
      id: string;
      kind: 'has-path';
      fromKind: NodeKind;
      toKind: NodeKind;
      text: string;
    }
  | {
      id: string;
      kind: 'no-direct-edge';
      fromKind: NodeKind;
      toKind: NodeKind;
      text: string;
    }
  | { id: string; kind: 'self'; text: string };

/** One numbered step inside a lab. Plain language, one job per step. */
export interface LabStep {
  id: string;
  title: string;
  instruction: string;
  hint: string;
  /** Palette item id to point the learner at, e.g. 'lb'. */
  paletteItemId?: string;
}

export interface Lab {
  id: string;
  chapterId: string;
  number: number;
  title: string;
  goal: string;
  whyItMatters: string;
  difficulty: Difficulty;
  estMin: number;
  steps: LabStep[];
  starter: LabTemplate;
  checks: LabCheck[];
  solution: {
    title: string;
    explanation: string;
    template: LabTemplate;
  };
  relatedLessons: string[];
}
