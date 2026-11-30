/*
 * Design Lab palette data (Phase 7 move).
 *
 * The component cards live here, in a plain module with no client
 * directive, because the canvas, the properties panel, and the AI
 * assistant all need the same descriptions: the assistant answers
 * explain questions from these descriptions, and the server-side
 * API route cannot read named exports out of a client component.
 * The draggable cards themselves stay in components/lab/LabPalette.tsx.
 */

import {
  Activity,
  Archive,
  ArrowLeftRight,
  BadgeCheck,
  BellRing,
  Boxes,
  Cloud,
  CloudLightning,
  Cog,
  Container,
  Copy,
  Cpu,
  Database,
  DatabaseZap,
  DoorOpen,
  FileLock,
  FileText,
  Fingerprint,
  Folder,
  Gauge,
  GitBranch,
  Globe,
  HardDrive,
  Inbox,
  KeyRound,
  Layers,
  ListOrdered,
  Lock,
  LockKeyhole,
  MessagesSquare,
  Network,
  Package,
  Rabbit,
  Radar,
  Radio,
  Repeat,
  Rss,
  Search,
  Server,
  ServerCog,
  Share2,
  Shield,
  ShieldCheck,
  ShieldHalf,
  TrendingUp,
  UserCheck,
  Users,
  Waves,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { NodeCapacity, NodeKind } from "@/lib/types";

export interface PaletteItem {
  id: string;
  kind: NodeKind;
  label: string;
  description: string;
  capacity?: NodeCapacity;
  icon: LucideIcon;
}

export interface PaletteGroup {
  category: string;
  tint: string;
  items: PaletteItem[];
}

function cap(value: number, unit: NodeCapacity["unit"]): NodeCapacity {
  return { value, unit };
}

export const PALETTE_GROUPS: PaletteGroup[] = [
  {
    category: "Networking",
    tint: "bg-sky",
    items: [
      {
        id: "users",
        kind: "client",
        label: "Users",
        description: "People using the product from their browsers.",
        capacity: cap(10000, "connections"),
        icon: Users,
      },
      {
        id: "dns",
        kind: "dns",
        label: "DNS",
        description: "Resolves domain names to server addresses.",
        capacity: cap(10000, "req/s"),
        icon: Globe,
      },
      {
        id: "cdn",
        kind: "cdn",
        label: "CDN",
        description: "Serves static assets from edge locations close to users.",
        capacity: cap(1000, "GB"),
        icon: Cloud,
      },
      {
        id: "lb",
        kind: "lb",
        label: "Load Balancer",
        description: "Spreads incoming requests across healthy servers.",
        capacity: cap(50000, "req/s"),
        icon: Network,
      },
      {
        id: "gateway",
        kind: "gateway",
        label: "API Gateway",
        description:
          "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        icon: DoorOpen,
      },
      {
        id: "reverse-proxy",
        kind: "reverse-proxy",
        label: "Reverse Proxy",
        description:
          "Sits in front of servers and forwards requests to the right one.",
        capacity: cap(20000, "req/s"),
        icon: ArrowLeftRight,
      },
      {
        id: "firewall",
        kind: "firewall",
        label: "Firewall",
        description: "Blocks traffic that breaks the network rules.",
        capacity: cap(10000, "req/s"),
        icon: ShieldHalf,
      },
      {
        id: "waf",
        kind: "waf",
        label: "WAF",
        description:
          "Filters web requests for attacks like injection and cross-site scripting.",
        capacity: cap(10000, "req/s"),
        icon: ShieldCheck,
      },
      {
        id: "nat-gateway",
        kind: "nat-gateway",
        label: "NAT Gateway",
        description:
          "Lets private servers reach the internet without exposing them to it.",
        capacity: cap(20000, "req/s"),
        icon: Repeat,
      },
      {
        id: "vpn",
        kind: "vpn",
        label: "VPN",
        description:
          "Encrypted tunnel into a private network from outside it.",
        capacity: cap(1000, "connections"),
        icon: Lock,
      },
      {
        id: "internet-gateway",
        kind: "internet-gateway",
        label: "Internet Gateway",
        description:
          "The door between a private network and the public internet.",
        capacity: cap(50000, "req/s"),
        icon: Radio,
      },
    ],
  },
  {
    category: "Compute",
    tint: "bg-leaf",
    items: [
      {
        id: "web-server",
        kind: "server",
        label: "Web Server",
        description: "Serves pages and static content to browsers.",
        capacity: cap(4, "vCPU"),
        icon: Server,
      },
      {
        id: "app-server",
        kind: "server",
        label: "App Server",
        description: "Runs the application logic and talks to storage.",
        capacity: cap(4, "vCPU"),
        icon: ServerCog,
      },
      {
        id: "vm",
        kind: "vm",
        label: "Virtual Machine",
        description:
          "A whole machine running on shared hardware, with its own operating system.",
        capacity: cap(4, "vCPU"),
        icon: Cpu,
      },
      {
        id: "container",
        kind: "docker",
        label: "Container",
        description:
          "Packages a service and its dependencies into a portable unit.",
        capacity: cap(2, "vCPU"),
        icon: Container,
      },
      {
        id: "k8s-pod",
        kind: "k8s-pod",
        label: "Kubernetes Pod",
        description:
          "The smallest unit Kubernetes runs: one or more containers that share a network.",
        capacity: cap(2, "vCPU"),
        icon: Package,
      },
      {
        id: "k8s-node",
        kind: "k8s-node",
        label: "Kubernetes Node",
        description: "One machine in a Kubernetes cluster that runs pods.",
        capacity: cap(8, "vCPU"),
        icon: Layers,
      },
      {
        id: "serverless-function",
        kind: "serverless",
        label: "Serverless Function",
        description:
          "Runs code on demand without a server to manage; you pay per run.",
        capacity: cap(1000, "req/s"),
        icon: CloudLightning,
      },
      {
        id: "worker",
        kind: "worker",
        label: "Worker",
        description: "Picks jobs off a queue and runs them in the background.",
        capacity: cap(2, "vCPU"),
        icon: Cog,
      },
      {
        id: "microservice",
        kind: "service",
        label: "Microservice",
        description: "One small service that owns a single capability.",
        capacity: cap(2, "vCPU"),
        icon: Boxes,
      },
    ],
  },
  {
    category: "Databases",
    tint: "bg-amber",
    items: [
      {
        id: "primary-db",
        kind: "primary-db",
        label: "Primary Database",
        description:
          "The database that takes all writes; replicas copy from it.",
        capacity: cap(500, "GB"),
        icon: Database,
      },
      {
        id: "postgres",
        kind: "postgres",
        label: "PostgreSQL",
        description:
          "Relational database for structured data that must stay consistent.",
        capacity: cap(500, "GB"),
        icon: Database,
      },
      {
        id: "mysql",
        kind: "mysql",
        label: "MySQL",
        description:
          "Relational database for structured data and common web workloads.",
        capacity: cap(500, "GB"),
        icon: Database,
      },
      {
        id: "mongodb",
        kind: "mongodb",
        label: "MongoDB",
        description:
          "Document database for flexible records that change shape often.",
        capacity: cap(1000, "GB"),
        icon: Database,
      },
      {
        id: "cassandra",
        kind: "cassandra",
        label: "Cassandra",
        description:
          "Wide-column database for huge write volumes spread across many machines.",
        capacity: cap(1000, "GB"),
        icon: Database,
      },
      {
        id: "dynamodb",
        kind: "dynamodb",
        label: "DynamoDB",
        description:
          "Key-value database that scales reads and writes without managing servers.",
        capacity: cap(1000, "GB"),
        icon: Database,
      },
      {
        id: "elasticsearch",
        kind: "elasticsearch",
        label: "Elasticsearch",
        description:
          "Search and analytics store for full-text search over large document sets.",
        capacity: cap(500, "GB"),
        icon: Search,
      },
      {
        id: "read-replica",
        kind: "read-replica",
        label: "Read Replica",
        description:
          "A copy of the primary database that answers reads and takes load off it.",
        capacity: cap(500, "GB"),
        icon: Copy,
      },
      {
        id: "sql-db",
        kind: "db",
        label: "SQL Database",
        description:
          "Relational store for structured data that must stay consistent.",
        capacity: cap(500, "GB"),
        icon: Database,
      },
      {
        id: "nosql-db",
        kind: "db",
        label: "NoSQL Database",
        description: "Document or key-value store for flexible, fast reads.",
        capacity: cap(1000, "GB"),
        icon: DatabaseZap,
      },
      {
        id: "redis",
        kind: "redis",
        label: "Redis",
        description:
          "In-memory data store for caching, sessions and queues.",
        capacity: cap(8, "GB"),
        icon: DatabaseZap,
      },
    ],
  },
  {
    category: "Messaging",
    tint: "bg-lilac",
    items: [
      {
        id: "queue",
        kind: "queue",
        label: "Queue",
        description: "Holds jobs until a worker is free to process them.",
        capacity: cap(100000, "messages"),
        icon: ListOrdered,
      },
      {
        id: "event-bus",
        kind: "queue",
        label: "Event Bus",
        description:
          "Publishes events so services can react without calling each other.",
        capacity: cap(10000, "messages"),
        icon: Waypoints,
      },
      {
        id: "kafka",
        kind: "kafka",
        label: "Kafka",
        description:
          "Distributed event log for streaming events between services.",
        capacity: cap(10000, "messages"),
        icon: MessagesSquare,
      },
      {
        id: "rabbitmq",
        kind: "rabbitmq",
        label: "RabbitMQ",
        description:
          "Message broker that routes jobs to workers through queues and exchanges.",
        capacity: cap(10000, "messages"),
        icon: Rabbit,
      },
      {
        id: "redis-streams",
        kind: "redis-streams",
        label: "Redis Streams",
        description:
          "Append-only log inside Redis for streaming events between services.",
        capacity: cap(10000, "messages"),
        icon: Waves,
      },
      {
        id: "sqs",
        kind: "sqs",
        label: "SQS",
        description:
          "Managed queue that holds messages until a worker picks them up.",
        capacity: cap(100000, "messages"),
        icon: Inbox,
      },
      {
        id: "pubsub",
        kind: "pubsub",
        label: "Pub/Sub",
        description:
          "Publish-subscribe messaging: publishers send, subscribers receive.",
        capacity: cap(10000, "messages"),
        icon: Rss,
      },
      {
        id: "dlq",
        kind: "dlq",
        label: "Dead-Letter Queue",
        description:
          "Holds messages that failed too many times, so they can be inspected instead of lost.",
        capacity: cap(10000, "messages"),
        icon: Archive,
      },
    ],
  },
  {
    category: "Storage",
    tint: "bg-amber",
    items: [
      {
        id: "cache",
        kind: "cache",
        label: "Cache / Redis",
        description: "In-memory store for hot data and session state.",
        capacity: cap(8, "GB"),
        icon: Zap,
      },
      {
        id: "object-storage",
        kind: "object-storage",
        label: "Object Storage",
        description: "Durable blob storage for files, images and backups.",
        capacity: cap(1000, "GB"),
        icon: Package,
      },
      {
        id: "block-storage",
        kind: "block-storage",
        label: "Block Storage",
        description:
          "Raw disk volumes attached to a machine, for databases and filesystems.",
        capacity: cap(500, "GB"),
        icon: HardDrive,
      },
      {
        id: "file-storage",
        kind: "file-storage",
        label: "File Storage",
        description:
          "Shared filesystem that several machines can mount at once.",
        capacity: cap(500, "GB"),
        icon: Folder,
      },
      {
        id: "distributed-storage",
        kind: "distributed-storage",
        label: "Distributed Storage",
        description:
          "Storage spread across many machines so no single disk holds everything.",
        capacity: cap(1000, "GB"),
        icon: Share2,
      },
      {
        id: "cdn-storage",
        kind: "cdn-storage",
        label: "CDN Storage",
        description:
          "Content stored at edge locations so it is served close to users.",
        capacity: cap(1000, "GB"),
        icon: Cloud,
      },
      {
        id: "search-index",
        kind: "service",
        label: "Search Index",
        description: "Full-text index for fast search across documents.",
        capacity: cap(10000000, "items"),
        icon: Search,
      },
    ],
  },
  {
    category: "Security",
    tint: "bg-sky",
    items: [
      {
        id: "security",
        kind: "security",
        label: "Security",
        description:
          "Filters malicious traffic and enforces access rules.",
        capacity: cap(10000, "req/s"),
        icon: Shield,
      },
      {
        id: "auth-service",
        kind: "auth-service",
        label: "Auth Service",
        description: "Issues and checks login sessions and tokens.",
        capacity: cap(5000, "req/s"),
        icon: KeyRound,
      },
      {
        id: "authz-service",
        kind: "authz-service",
        label: "Authorization Service",
        description:
          "Decides what an authenticated user or service is allowed to do.",
        capacity: cap(5000, "req/s"),
        icon: UserCheck,
      },
      {
        id: "oauth-provider",
        kind: "oauth-provider",
        label: "OAuth Provider",
        description:
          "Lets users sign in with another service instead of a new password.",
        capacity: cap(5000, "req/s"),
        icon: Fingerprint,
      },
      {
        id: "jwt-service",
        kind: "jwt-service",
        label: "JWT Service",
        description:
          "Issues and checks signed tokens that prove who a caller is.",
        capacity: cap(10000, "req/s"),
        icon: BadgeCheck,
      },
      {
        id: "iam",
        kind: "iam",
        label: "IAM",
        description:
          "Manages identities and what each one may access.",
        capacity: cap(5000, "req/s"),
        icon: Users,
      },
      {
        id: "secrets-manager",
        kind: "secrets-manager",
        label: "Secrets Manager",
        description:
          "Stores passwords, keys and tokens so they are never hardcoded.",
        capacity: cap(1000, "items"),
        icon: LockKeyhole,
      },
      {
        id: "encryption-service",
        kind: "encryption-service",
        label: "Encryption Service",
        description:
          "Encrypts data at rest and in transit so only the right keys can read it.",
        capacity: cap(10000, "req/s"),
        icon: FileLock,
      },
    ],
  },
  {
    category: "Monitoring",
    tint: "bg-surface",
    items: [
      {
        id: "monitoring",
        kind: "monitoring",
        label: "Monitoring",
        description:
          "Watches health, latency and errors across the system.",
        capacity: cap(1000, "GB"),
        icon: Activity,
      },
      {
        id: "prometheus",
        kind: "prometheus",
        label: "Prometheus",
        description:
          "Collects numeric metrics from services and stores them as time series.",
        capacity: cap(100000, "items"),
        icon: Gauge,
      },
      {
        id: "grafana",
        kind: "grafana",
        label: "Grafana",
        description:
          "Draws dashboards over collected metrics so trends are visible at a glance.",
        capacity: cap(1000, "connections"),
        icon: TrendingUp,
      },
      {
        id: "otel-collector",
        kind: "otel-collector",
        label: "OpenTelemetry Collector",
        description:
          "Receives traces, metrics and logs and forwards them to the right backend.",
        capacity: cap(10000, "req/s"),
        icon: Radar,
      },
      {
        id: "alert-manager",
        kind: "alert-manager",
        label: "Alert Manager",
        description:
          "Turns metric rules into alerts and routes them to the right people.",
        capacity: cap(1000, "items"),
        icon: BellRing,
      },
      {
        id: "logging",
        kind: "logging",
        label: "Logging",
        description: "Collects and stores logs from every service.",
        capacity: cap(1000, "GB"),
        icon: FileText,
      },
      {
        id: "metrics",
        kind: "service",
        label: "Metrics",
        description: "Tracks numbers like latency, errors and request counts.",
        capacity: cap(1000, "GB"),
        icon: Activity,
      },
      {
        id: "tracing",
        kind: "tracing",
        label: "Tracing",
        description: "Follows one request across every service it touches.",
        capacity: cap(1000000, "items"),
        icon: GitBranch,
      },
    ],
  },
  {
    category: "Platform",
    tint: "bg-leaf",
    items: [
      {
        id: "k8s",
        kind: "k8s",
        label: "Kubernetes",
        description:
          "Runs and scales containers across a cluster of machines.",
        capacity: cap(3, "vCPU"),
        icon: Boxes,
      },
      {
        id: "docker",
        kind: "docker",
        label: "Docker",
        description:
          "Packages a service and its dependencies into a portable container.",
        capacity: cap(2, "vCPU"),
        icon: Container,
      },
    ],
  },
  {
    category: "Cloud",
    tint: "bg-sky",
    items: [
      {
        id: "cloud-region",
        kind: "cloud-region",
        label: "Cloud Region",
        description:
          "A generic cloud region: a group of data centres in one place. Educational representation only — not tied to any provider.",
        icon: Cloud,
      },
    ],
  },
];
