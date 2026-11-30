/*
 * Design Lab import/export helpers.
 *
 * JSON: the existing `DesignProject` shape, serialized and parsed
 * with the stage-A validator — an invalid file is reported as a
 * plain error string, never a crash.
 *
 * SVG: a real vector file, not the React Flow SVG layer alone
 * (which would export the arrows without the boxes). Nodes are
 * drawn with the shared isometric renderer from
 * `lib/iso-node-svg.ts` — same slab, same fill, same label wrap —
 * and edges are plain SVG lines with arrow markers. The file uses
 * hex colours, so it reads correctly opened on its own.
 */

import type { DesignProject, NodeKind } from "@/lib/types";
import {
  KIND_FILL_HEX,
  STATUS_FILL_HEX,
  STATUS_LABEL,
  escapeXml,
  slabRightPoints,
  slabTopPoints,
  wrapText,
} from "@/lib/iso-node-svg";
import { LAB_NODE_HEIGHT, LAB_NODE_WIDTH } from "@/lib/lab-viewport";
import {
  checkImportFileSize,
  validateSavedProjectDetailed,
  type LabFlowEdge,
  type LabFlowNode,
} from "@/lib/lab-flow";

export type LabView = "2d" | "iso";

/** File-safe name from the project name: "My Design" -> "my-design". */
export function projectFilename(name: string, extension: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "design"}.${extension}`;
}

/** The stored project shape as indented JSON text. */
export function serializeProjectJson(project: unknown): string {
  return JSON.stringify(project, null, 2);
}

/** Parse an imported file: a valid project, or a plain error message. */
export function parseProjectFile(
  text: string,
): { project: DesignProject; warnings?: string[] } | { error: string } {
  const sizeError = checkImportFileSize(text);
  if (sizeError) return { error: sizeError };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "That file is not valid JSON." };
  }
  const result = validateSavedProjectDetailed(parsed);
  if (!result.project) {
    return {
      error:
        result.errors[0] ??
        "That file is not a valid design: check it was exported from the Design Lab.",
    };
  }
  return {
    project: result.project,
    warnings: result.warnings.length > 0 ? result.warnings : undefined,
  };
}

/** Point where a line leaving `from` towards `to` crosses the edge of the `from` box. */
function boundaryPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { x: number; y: number } {
  const halfWidth = LAB_NODE_WIDTH / 2;
  const halfHeight = LAB_NODE_HEIGHT / 2;
  const startX = from.x + halfWidth;
  const startY = from.y + halfHeight;
  const endX = to.x + halfWidth;
  const endY = to.y + halfHeight;
  const dx = endX - startX;
  const dy = endY - startY;
  const scaleX = dx === 0 ? Infinity : halfWidth / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : halfHeight / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: startX + dx * scale, y: startY + dy * scale };
}

export interface SvgExportNode {
  id: string;
  x: number;
  y: number;
  label: string;
  kind: NodeKind;
  status?: string;
}

export interface SvgExportEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

/**
 * Serialize the canvas as a standalone SVG document. Nodes are
 * real boxes (never just arrows); `iconInner` optionally supplies
 * the inner markup of a kind icon per node, rendered by the caller
 * from the lucide icon — without it the node still draws fully,
 * just without the small icon.
 */
export function serializeLabSvg(args: {
  nodes: SvgExportNode[];
  edges: SvgExportEdge[];
  view?: LabView;
  iconInner?: Partial<Record<NodeKind, string>>;
}): string {
  const { nodes, edges, view = "iso", iconInner = {} } = args;
  const pad = 24;
  const minX = nodes.length ? Math.min(...nodes.map((n) => n.x)) : 0;
  const minY = nodes.length ? Math.min(...nodes.map((n) => n.y)) : 0;
  const maxX = nodes.length
    ? Math.max(...nodes.map((n) => n.x + LAB_NODE_WIDTH))
    : LAB_NODE_WIDTH;
  const maxY = nodes.length
    ? Math.max(...nodes.map((n) => n.y + LAB_NODE_HEIGHT))
    : LAB_NODE_HEIGHT;
  const width = maxX - minX + pad * 2;
  const height = maxY - minY + pad * 2;
  // Shift every node so the drawing starts at the padding, never
  // at a negative coordinate when nodes sit left of zero.
  const shiftX = pad - minX;
  const shiftY = pad - minY;
  const byId = new Map(nodes.map((node) => [node.id, node]));

  const edgeLines = edges
    .map((edge) => {
      const from = byId.get(edge.source);
      const to = byId.get(edge.target);
      if (!from || !to) return "";
      const start = boundaryPoint(
        { x: from.x + shiftX, y: from.y + shiftY },
        { x: to.x + shiftX, y: to.y + shiftY },
      );
      const end = boundaryPoint(
        { x: to.x + shiftX, y: to.y + shiftY },
        { x: from.x + shiftX, y: from.y + shiftY },
      );
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2 - 6;
      return [
        `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="#0a0d13" stroke-width="1.5" marker-end="url(#lab-arrow)" />`,
        edge.label
          ? `<text x="${midX}" y="${midY}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#565b64">${escapeXml(edge.label)}</text>`
          : "",
      ].join("");
    })
    .join("");

  const nodeBoxes = nodes
    .map((node) => {
      const x = node.x + shiftX;
      const y = node.y + shiftY;
      const status = node.status ?? "healthy";
      const statusFill =
        STATUS_FILL_HEX[status as keyof typeof STATUS_FILL_HEX] ??
        STATUS_FILL_HEX.healthy;
      const statusText =
        STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? "Healthy";
      const labelLines = wrapText(node.label, 13, true, LAB_NODE_WIDTH - 44);
      const icon = iconInner[node.kind];
      const labelText = labelLines
        .map(
          (line, i) =>
            `<text x="${x + 30}" y="${y + 24 + i * 16}" font-family="sans-serif" font-size="13" font-weight="700" fill="#0a0d13">${escapeXml(line)}</text>`,
        )
        .join("");
      return [
        `<rect x="${x}" y="${y}" width="${LAB_NODE_WIDTH}" height="${LAB_NODE_HEIGHT}" rx="8" fill="${KIND_FILL_HEX[node.kind]}" stroke="#0a0d13" stroke-width="1.5" />`,
        view === "iso"
          ? `<polygon points="${slabTopPoints(x, y, LAB_NODE_WIDTH, 10, 8)}" fill="#ffffff" fill-opacity="0.25" />` +
            `<polygon points="${slabRightPoints(x, y, LAB_NODE_WIDTH, LAB_NODE_HEIGHT, 10, 8)}" fill="#000000" fill-opacity="0.18" />`
          : "",
        icon
          ? `<g transform="translate(${x + 9} ${y + 9})" color="#0a0d13">${icon}</g>`
          : "",
        labelText,
        `<circle cx="${x + 12}" cy="${y + 56}" r="4.5" fill="${statusFill}" stroke="#0a0d13" stroke-width="1" />`,
        `<text x="${x + 22}" y="${y + 60}" font-family="sans-serif" font-size="11" font-weight="700" fill="#0a0d13">${escapeXml(statusText)}</text>`,
      ].join("");
    })
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">` +
    `<defs><marker id="lab-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#0a0d13" /></marker></defs>` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#f8f9fb" />` +
    edgeLines +
    nodeBoxes +
    `</svg>`
  );
}

/** The live flow nodes/edges, reduced to what the SVG serializer needs. */
export function flowToSvgInput(args: {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
}): { nodes: SvgExportNode[]; edges: SvgExportEdge[] } {
  return {
    nodes: args.nodes.map((node) => ({
      id: node.id,
      x: node.position.x,
      y: node.position.y,
      label: node.data.label,
      kind: node.data.kind,
      status: node.data.status,
    })),
    edges: args.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: typeof edge.label === "string" ? edge.label : undefined,
    })),
  };
}
