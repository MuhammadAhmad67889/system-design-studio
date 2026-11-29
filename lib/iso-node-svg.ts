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
  Boxes,
  Cloud,
  Container,
  Cpu,
  Database,
  DatabaseZap,
  DoorOpen,
  Globe,
  Inbox,
  MessagesSquare,
  Monitor,
  Scale,
  Server,
  Shield,
  User,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { NodeKind, NodeStatus } from "@/lib/types";

/** Fill for each node kind, from the diagram tokens in globals.css. */
export const KIND_FILL: Record<NodeKind, string> = {
  user: "var(--diagram-fill-user)",
  client: "var(--diagram-fill-client)",
  dns: "var(--diagram-fill-dns)",
  lb: "var(--diagram-fill-lb)",
  gateway: "var(--diagram-fill-gateway)",
  server: "var(--diagram-fill-server)",
  db: "var(--diagram-fill-db)",
  cache: "var(--diagram-fill-cache)",
  queue: "var(--diagram-fill-queue)",
  cdn: "var(--diagram-fill-cdn)",
  service: "var(--diagram-fill-service)",
  redis: "var(--diagram-fill-redis)",
  kafka: "var(--diagram-fill-kafka)",
  k8s: "var(--diagram-fill-k8s)",
  docker: "var(--diagram-fill-docker)",
  monitoring: "var(--diagram-fill-monitoring)",
  security: "var(--diagram-fill-security)",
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
  server: "#c8dcef",
  db: "#dccef2",
  cache: "#d0e5b6",
  queue: "#ebaf49",
  cdn: "#c8dcef",
  service: "#d0e5b6",
  redis: "#ebaf49",
  kafka: "#dccef2",
  k8s: "#c8dcef",
  docker: "#c8dcef",
  monitoring: "#d0e5b6",
  security: "#dccef2",
};

export const KIND_ICON: Record<NodeKind, LucideIcon> = {
  user: User,
  client: Monitor,
  dns: Globe,
  lb: Scale,
  gateway: DoorOpen,
  server: Server,
  db: Database,
  cache: Zap,
  queue: Inbox,
  cdn: Cloud,
  service: Cpu,
  redis: DatabaseZap,
  kafka: MessagesSquare,
  k8s: Boxes,
  docker: Container,
  monitoring: Activity,
  security: Shield,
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
