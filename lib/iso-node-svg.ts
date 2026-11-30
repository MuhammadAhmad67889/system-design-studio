/*
 * Shared isometric node drawing.
 *
 * The simulation diagrams (Phase 2) and the Design Lab canvas
 * (Phase 3) draw the same node: a flat rectangle with a lightened
 * top strip and a darkened right strip inside the same footprint,
 * so node centres and edge endpoints never move. The helpers here
 * are pure and shared by both renderers; the SVG export serializer
 * in `lib/lab-export.ts` uses the hex fills, since an exported file
 * opened on its own has no theme variables to read.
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
  Layers,
  Lock,
  LockKeyhole,
  MessagesSquare,
  Monitor,
  Package,
  Rabbit,
  Radar,
  Radio,
  Repeat,
  Rss,
  Scale,
  Search,
  Server,
  Share2,
  Shield,
  ShieldCheck,
  ShieldHalf,
  TrendingUp,
  User,
  UserCheck,
  Users,
  Waves,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { NodeKind, NodeStatus } from "@/lib/types";

/*
 * New kinds reuse the existing diagram fills by category, so no new
 * theme tokens are needed: networking kinds take the gateway blue,
 * compute kinds the server blue, database kinds the lilac, messaging
 * and queue kinds the amber, storage and monitoring kinds the leaf,
 * security kinds the lilac. A kind is told apart by its icon and
 * label first; the fill says which family it belongs to.
 */
export const KIND_FILL: Record<NodeKind, string> = {
  user: "var(--diagram-fill-user)",
  client: "var(--diagram-fill-client)",
  dns: "var(--diagram-fill-dns)",
  lb: "var(--diagram-fill-lb)",
  gateway: "var(--diagram-fill-gateway)",
  "reverse-proxy": "var(--diagram-fill-gateway)",
  firewall: "var(--diagram-fill-security)",
  waf: "var(--diagram-fill-security)",
  "nat-gateway": "var(--diagram-fill-gateway)",
  vpn: "var(--diagram-fill-gateway)",
  "internet-gateway": "var(--diagram-fill-gateway)",
  server: "var(--diagram-fill-server)",
  vm: "var(--diagram-fill-server)",
  "k8s-pod": "var(--diagram-fill-k8s)",
  "k8s-node": "var(--diagram-fill-k8s)",
  serverless: "var(--diagram-fill-queue)",
  worker: "var(--diagram-fill-service)",
  db: "var(--diagram-fill-db)",
  postgres: "var(--diagram-fill-db)",
  mysql: "var(--diagram-fill-db)",
  mongodb: "var(--diagram-fill-cache)",
  cassandra: "var(--diagram-fill-db)",
  dynamodb: "var(--diagram-fill-queue)",
  elasticsearch: "var(--diagram-fill-db)",
  "read-replica": "var(--diagram-fill-db)",
  "primary-db": "var(--diagram-fill-db)",
  cache: "var(--diagram-fill-cache)",
  queue: "var(--diagram-fill-queue)",
  cdn: "var(--diagram-fill-cdn)",
  "object-storage": "var(--diagram-fill-db)",
  "block-storage": "var(--diagram-fill-db)",
  "file-storage": "var(--diagram-fill-cache)",
  "distributed-storage": "var(--diagram-fill-db)",
  "cdn-storage": "var(--diagram-fill-cdn)",
  service: "var(--diagram-fill-service)",
  "auth-service": "var(--diagram-fill-service)",
  redis: "var(--diagram-fill-redis)",
  kafka: "var(--diagram-fill-kafka)",
  rabbitmq: "var(--diagram-fill-kafka)",
  "redis-streams": "var(--diagram-fill-redis)",
  sqs: "var(--diagram-fill-queue)",
  pubsub: "var(--diagram-fill-queue)",
  dlq: "var(--diagram-fill-queue)",
  k8s: "var(--diagram-fill-k8s)",
  docker: "var(--diagram-fill-docker)",
  monitoring: "var(--diagram-fill-monitoring)",
  prometheus: "var(--diagram-fill-monitoring)",
  grafana: "var(--diagram-fill-monitoring)",
  "otel-collector": "var(--diagram-fill-monitoring)",
  "alert-manager": "var(--diagram-fill-queue)",
  logging: "var(--diagram-fill-monitoring)",
  tracing: "var(--diagram-fill-monitoring)",
  security: "var(--diagram-fill-security)",
  "authz-service": "var(--diagram-fill-security)",
  "oauth-provider": "var(--diagram-fill-security)",
  "jwt-service": "var(--diagram-fill-security)",
  iam: "var(--diagram-fill-security)",
  "secrets-manager": "var(--diagram-fill-security)",
  "encryption-service": "var(--diagram-fill-security)",
  "cloud-region": "var(--diagram-fill-cdn)",
};

/**
 * The same fills as plain hex (the light-theme values), for files
 * that leave the app: an exported SVG has no CSS variables.
 */
export const KIND_FILL_HEX: Record<NodeKind, string> = {
  user: "#ebaf49",
  client: "#c8dcef",
  dns: "#dccef2",
  lb: "#ebaf49",
  gateway: "#c8dcef",
  "reverse-proxy": "#c8dcef",
  firewall: "#dccef2",
  waf: "#dccef2",
  "nat-gateway": "#c8dcef",
  vpn: "#c8dcef",
  "internet-gateway": "#c8dcef",
  server: "#c8dcef",
  vm: "#c8dcef",
  "k8s-pod": "#c8dcef",
  "k8s-node": "#c8dcef",
  serverless: "#ebaf49",
  worker: "#d0e5b6",
  db: "#dccef2",
  postgres: "#dccef2",
  mysql: "#dccef2",
  mongodb: "#d0e5b6",
  cassandra: "#dccef2",
  dynamodb: "#ebaf49",
  elasticsearch: "#dccef2",
  "read-replica": "#dccef2",
  "primary-db": "#dccef2",
  cache: "#d0e5b6",
  queue: "#ebaf49",
  cdn: "#c8dcef",
  "object-storage": "#dccef2",
  "block-storage": "#dccef2",
  "file-storage": "#d0e5b6",
  "distributed-storage": "#dccef2",
  "cdn-storage": "#c8dcef",
  service: "#d0e5b6",
  "auth-service": "#d0e5b6",
  redis: "#ebaf49",
  kafka: "#dccef2",
  rabbitmq: "#dccef2",
  "redis-streams": "#ebaf49",
  sqs: "#ebaf49",
  pubsub: "#ebaf49",
  dlq: "#ebaf49",
  k8s: "#c8dcef",
  docker: "#c8dcef",
  monitoring: "#d0e5b6",
  prometheus: "#d0e5b6",
  grafana: "#d0e5b6",
  "otel-collector": "#d0e5b6",
  "alert-manager": "#ebaf49",
  logging: "#d0e5b6",
  tracing: "#d0e5b6",
  security: "#dccef2",
  "authz-service": "#dccef2",
  "oauth-provider": "#dccef2",
  "jwt-service": "#dccef2",
  iam: "#dccef2",
  "secrets-manager": "#dccef2",
  "encryption-service": "#dccef2",
  "cloud-region": "#c8dcef",
};

export const KIND_ICON: Record<NodeKind, LucideIcon> = {
  user: User,
  client: Monitor,
  dns: Globe,
  lb: Scale,
  gateway: DoorOpen,
  "reverse-proxy": ArrowLeftRight,
  firewall: ShieldHalf,
  waf: ShieldCheck,
  "nat-gateway": Repeat,
  vpn: Lock,
  "internet-gateway": Radio,
  server: Server,
  vm: Cpu,
  "k8s-pod": Package,
  "k8s-node": Layers,
  serverless: CloudLightning,
  worker: Cog,
  db: Database,
  postgres: Database,
  mysql: Database,
  mongodb: Database,
  cassandra: Database,
  dynamodb: Database,
  elasticsearch: Search,
  "read-replica": Copy,
  "primary-db": DatabaseZap,
  cache: Zap,
  queue: Inbox,
  cdn: Cloud,
  "object-storage": Package,
  "block-storage": HardDrive,
  "file-storage": Folder,
  "distributed-storage": Share2,
  "cdn-storage": Cloud,
  service: Cpu,
  "auth-service": Shield,
  redis: DatabaseZap,
  kafka: MessagesSquare,
  rabbitmq: Rabbit,
  "redis-streams": Waves,
  sqs: Inbox,
  pubsub: Rss,
  dlq: Archive,
  k8s: Boxes,
  docker: Container,
  monitoring: Activity,
  prometheus: Gauge,
  grafana: TrendingUp,
  "otel-collector": Radar,
  "alert-manager": BellRing,
  logging: FileText,
  tracing: GitBranch,
  security: Shield,
  "authz-service": UserCheck,
  "oauth-provider": Fingerprint,
  "jwt-service": BadgeCheck,
  iam: Users,
  "secrets-manager": LockKeyhole,
  "encryption-service": FileLock,
  "cloud-region": Cloud,
};

/** Status dot colour, from the diagram tokens in globals.css. */
export const STATUS_FILL: Record<NodeStatus, string> = {
  healthy: "var(--diagram-status-healthy)",
  busy: "var(--diagram-status-busy)",
  degraded: "var(--diagram-status-degraded)",
  failed: "var(--diagram-status-failed)",
  idle: "var(--diagram-status-idle)",
};

/** The same status colours as plain hex, for exported files. */
export const STATUS_FILL_HEX: Record<NodeStatus, string> = {
  healthy: "#8dbb83",
  busy: "#ebaf49",
  degraded: "#ebaf49",
  failed: "#c65b4e",
  idle: "#756f65",
};

/** Ink and muted text, from the theme tokens in globals.css. */
export const ISO_INK = "var(--ink)";
export const ISO_MUTED = "var(--muted)";
export const ISO_DIAGRAM_TEXT = "var(--diagram-text)";
export const ISO_DIAGRAM_MUTED = "var(--diagram-text-muted)";

export const STATUS_LABEL: Record<NodeStatus, string> = {
  healthy: "Healthy",
  busy: "Busy",
  degraded: "Degraded",
  failed: "Failed",
  idle: "Idle",
};

// Conservative per-character widths for Inter, as a fraction of the
// font size. The wrap below deliberately overestimates, so a line the
// helper says fits always fits on screen.
const BOLD_CHAR_WIDTH = 0.62;
const REGULAR_CHAR_WIDTH = 0.55;

/**
 * Greedy word wrap, capped at two lines. SVG <text> never wraps on
 * its own, so without this a long label would spill out of its box.
 * A single word wider than the box is split mid-word across lines
 * rather than allowed to stick out.
 */
export function wrapText(
  text: string,
  fontSize: number,
  bold: boolean,
  maxWidth: number,
): string[] {
  const charWidth = (bold ? BOLD_CHAR_WIDTH : REGULAR_CHAR_WIDTH) * fontSize;
  const maxChars = Math.max(1, Math.floor(maxWidth / charWidth));
  // Break overlong words into fitting chunks first, so every piece
  // the packer sees already fits on one line.
  const pieces = text.split(" ").flatMap((word) => {
    if (word.length <= maxChars) return [word];
    const chunks: string[] = [];
    for (let i = 0; i < word.length; i += maxChars) {
      chunks.push(word.slice(i, i + maxChars));
    }
    return chunks;
  });
  const lines: string[] = [];
  let line = "";
  for (const piece of pieces) {
    const next = line ? `${line} ${piece}` : piece;
    if (next.length <= maxChars) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = piece;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

/**
 * Lines for an edge label across a gap of `gapPx` between two node
 * boxes. A label wider than the gap wraps to two short lines
 * instead of one long line sitting across both box borders — the
 * nit that showed on "Product page" and "Same query every time".
 * A very short gap still gets a readable minimum width: shredding
 * a word into three-letter pieces reads worse than a haloed
 * crossing, and the halo behind each line keeps it legible. When
 * even two lines cannot hold the whole label, the single line is
 * kept: dropping words would be worse than the crossing.
 */
export function edgeLabelLines(label: string, gapPx: number): string[] {
  const lines = wrapText(label, 11, false, Math.max(gapPx, 70));
  return lines.join(" ") === label ? lines : [label];
}
/**
 * Points for the top face of the isometric slab: a parallelogram
 * strip across the top of the node, sheared right by `shear` and
 * `depth` deep. Every point stays inside the node footprint.
 */
export function slabTopPoints(
  x: number,
  y: number,
  width: number,
  shear: number,
  depth: number,
): string {
  return [
    `${x},${y + depth}`,
    `${x + shear},${y}`,
    `${x + width},${y}`,
    `${x + width - shear},${y + depth}`,
  ].join(" ");
}

/**
 * Points for the right face of the isometric slab: a parallelogram
 * strip down the right side of the node, sheared the same way.
 * Its top edge is the right edge of the top face, so the two faces
 * meet with no gap and no overlap. Every point stays inside the box.
 */
export function slabRightPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  shear: number,
  depth: number,
): string {
  return [
    `${x + width - shear},${y + depth}`,
    `${x + width},${y}`,
    `${x + width},${y + height - depth}`,
    `${x + width - shear},${y + height}`,
  ].join(" ");
}

/** Escape text for embedding in a serialized SVG file. */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
