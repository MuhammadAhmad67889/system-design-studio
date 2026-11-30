/*
 * AI assistant, demo mode (Phase 7).
 *
 * There is no live model key in this app, so the assistant answers
 * from the built-in guide already in the repo: the component palette
 * descriptions, the lesson/cheatsheet/case-study text behind the
 * search index, the Design Lab validation engine, and the
 * Playground's own numbers. Every answer says so on the page.
 *
 * When a key is present later, the API route may call a provider
 * instead — but the demo answers below stay as the fallback, and
 * generated specs still pass through `validateGeneratedSpec`
 * before anything is imported.
 */

import { searchEntries } from "@/lib/content";
import { PALETTE_GROUPS } from "@/lib/palette-data";
import { LAB_TEMPLATES, findTemplate, templateToProject } from "@/data/lab-templates";
import { validateArchitecture } from "@/lib/lab-validation";
import type { DesignProject } from "@/lib/types";
import { validateGeneratedSpec, type GeneratedSpec } from "@/lib/assistant-spec";

export const ASSISTANT_DEMO_NOTE =
  "Demo mode: this assistant answers from the built-in guide (lessons, cheatsheets, case studies, and the component palette), not from a live model. Add an API key to enable live answers.";

export interface AssistantSource {
  title: string;
  href: string;
}

export interface AssistantAnswer {
  /** Plain-text answer, in short paragraphs separated by blank lines. */
  text: string;
  sources: AssistantSource[];
}

/** Words in the question that match a palette component, by label or kind. */
export function findComponentMentions(question: string): { label: string; kind: string; description: string }[] {
  const lower = question.toLowerCase();
  const found: { label: string; kind: string; description: string }[] = [];
  for (const group of PALETTE_GROUPS) {
    for (const item of group.items) {
      const labelWords = item.label.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2);
      const hit =
        labelWords.some((word) => lower.includes(word)) || lower.includes(item.kind.toLowerCase());
      if (hit && !found.some((entry) => entry.kind === item.kind)) {
        found.push({ label: item.label, kind: item.kind, description: item.description });
      }
    }
  }
  return found.slice(0, 3);
}

function sourceList(entries: { title: string; href: string }[]): AssistantSource[] {
  const seen = new Set<string>();
  const out: AssistantSource[] = [];
  for (const entry of entries) {
    if (seen.has(entry.href)) continue;
    seen.add(entry.href);
    out.push({ title: entry.title, href: entry.href });
  }
  return out.slice(0, 4);
}

/**
 * Explain a component or concept from the built-in content.
 * Component mentions get their palette description first; matching
 * lessons, cheatsheets, and case studies follow as sources. A
 * question with no match says so instead of inventing an answer.
 */
export function answerExplain(question: string): AssistantAnswer {
  const trimmed = question.trim();
  if (trimmed === "") {
    return { text: "Ask about a component or a concept, for example “What does a load balancer do?”", sources: [] };
  }
  const components = findComponentMentions(trimmed);
  let matches = searchEntries(trimmed);
  // A full question rarely matches the index word for word; when
  // it does not, search on the component the question is about.
  if (matches.length === 0 && components.length > 0) {
    for (const component of components) {
      matches = searchEntries(component.label);
      if (matches.length > 0) break;
    }
  }
  const lines: string[] = [];
  if (components.length > 0) {
    for (const component of components) {
      lines.push(`${component.label}: ${component.description}`);
    }
    lines.push(
      "What it does when it fails depends on the design around it: a load balancer with one server behind it is still a single point of failure, and a cache that fails should fall back to the database instead of failing the request.",
    );
  }
  if (matches.length > 0) {
    lines.push(
      "The guide covers this here: " +
        matches.slice(0, 3).map((match) => `${match.title} (${match.kind})`).join("; ") +
        ". Open a source below for the full explanation.",
    );
  }
  if (components.length === 0 && matches.length === 0) {
    return {
      text: `I could not find “${trimmed}” in the built-in guide. Try a component name from the Design Lab palette (for example load balancer, cache, queue, or database), or a concept the lessons cover (for example caching, sharding, or replication).`,
      sources: [],
    };
  }
  return { text: lines.join("\n\n"), sources: sourceList(matches) };
}

export interface ReviewSummary {
  findingCount: number;
  criticalCount: number;
  highCount: number;
  text: string;
}

/**
 * Review a Design Lab architecture: the Phase 5 validation findings
 * plus bottleneck and single-point-of-failure reasoning drawn from
 * the same graph. No score is given — the validation engine
 * deliberately has none, and this review does not invent one.
 */
export function reviewArchitecture(project: DesignProject): ReviewSummary {
  const findings = validateArchitecture(
    project.nodes.map((node) => ({ id: node.id, kind: node.kind, label: node.label, data: node.data })),
    project.edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, label: edge.label, kind: edge.kind })),
  );
  const critical = findings.filter((finding) => finding.severity === "Critical").length;
  const high = findings.filter((finding) => finding.severity === "High").length;
  const lines: string[] = [];
  lines.push(
    `Your design “${project.name}” has ${project.nodes.length} components and ${project.edges.length} connections. The validation engine found ${findings.length} issue${findings.length === 1 ? "" : "s"}: ${critical} Critical, ${high} High.`,
  );
  const spof = findings.filter((finding) => finding.rule === "single-point-of-failure");
  if (spof.length > 0) {
    lines.push(
      `Single points of failure: ${spof.map((finding) => finding.title).join("; ")}. Each names the component that would take the system down on its own — adding a second copy behind a load balancer is the usual fix.`,
    );
  }
  const bottleneck = findings.filter(
    (finding) => finding.rule === "database-bottleneck" || finding.rule === "insufficient-capacity",
  );
  if (bottleneck.length > 0) {
    lines.push(
      `Likely bottlenecks: ${bottleneck.map((finding) => finding.title).join("; ")}.`,
    );
  }
  const top = findings.slice(0, 5);
  for (const finding of top) {
    lines.push(`${finding.severity}: ${finding.title} — ${finding.description} ${finding.recommendation}`);
  }
  if (findings.length === 0) {
    lines.push(
      "No validation findings: every rule passed on this graph. That means the structure checks out — it does not prove the system would hold up under real traffic, which the Playground can test.",
    );
  }
  return { findingCount: findings.length, criticalCount: critical, highCount: high, text: lines.join("\n\n") };
}

/** Keywords that pick a built-in template for a generation prompt. */
const TEMPLATE_KEYWORDS: { templateId: string; words: string[] }[] = [
  { templateId: "url-shortener", words: ["url", "shortener", "short link", "redirect"] },
  { templateId: "chat", words: ["chat", "message", "messaging", "conversation"] },
  { templateId: "ecommerce", words: ["shop", "store", "e-commerce", "ecommerce", "checkout", "cart"] },
  { templateId: "video-streaming", words: ["video", "streaming", "watch", "playback"] },
  { templateId: "social-feed", words: ["social", "feed", "timeline", "follow"] },
  { templateId: "ride-sharing", words: ["ride", "taxi", "driver", "trip"] },
  { templateId: "event-driven", words: ["event", "queue", "async", "pub/sub"] },
  { templateId: "serverless", words: ["serverless", "function"] },
  { templateId: "microservices", words: ["microservice", "microservices"] },
  { templateId: "distributed-file-storage", words: ["file storage", "file sync", "distributed file"] },
  { templateId: "three-tier", words: ["three-tier", "three tier", "web app", "website"] },
  { templateId: "monolith", words: ["monolith", "simple app"] },
];

/**
 * Demo-mode generation: match the prompt to one of the 12 built-in
 * templates and return it as a structured spec for review. The spec
 * is validated before it is returned, and the page shows it for
 * confirmation before anything lands on the canvas. A prompt that
 * matches nothing says so and names the kinds of system it can
 * generate, instead of inventing a design.
 */
export function generateSpecFromPrompt(prompt: string): { spec: GeneratedSpec | null; note: string } {
  const lower = prompt.toLowerCase();
  const match = TEMPLATE_KEYWORDS.find((entry) => entry.words.some((word) => lower.includes(word)));
  if (!match) {
    const names = LAB_TEMPLATES.map((template) => template.name).join(", ");
    return {
      spec: null,
      note: `Demo mode can generate these designs from the built-in templates: ${names}. Describe one of them, for example “Design a chat application”.`,
    };
  }
  const template = findTemplate(match.templateId);
  if (!template) return { spec: null, note: "That template could not be loaded. Try another design." };
  const project = templateToProject(template);
  const spec: GeneratedSpec = {
    name: template.name,
    summary: `Demo-mode generation: built from the “${template.name}” template in the app's own template library. ${template.description}`,
    nodes: project.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
      x: node.x,
      y: node.y,
      description: node.data.description,
    })),
    edges: project.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      kind: edge.kind,
    })),
  };
  const check = validateGeneratedSpec(spec);
  if (!check.valid) {
    return { spec: null, note: `The generated spec failed validation and was not used: ${check.errors.join(" ")}` };
  }
  return { spec, note: "Review the spec below before importing it. Nothing is added to the canvas until you confirm." };
}
