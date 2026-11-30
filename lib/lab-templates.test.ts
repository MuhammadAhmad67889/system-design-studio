import { describe, expect, it } from "vitest";
import {
  LAB_TEMPLATES,
  findTemplate,
  templateToFlow,
  templateToProject,
} from "../data/lab-templates";
import { validateArchitecture } from "./lab-validation";
import { NODE_KINDS } from "./lab-flow";

const EXPECTED_IDS = [
  "three-tier",
  "monolith",
  "microservices",
  "ecommerce",
  "url-shortener",
  "chat",
  "video-streaming",
  "social-feed",
  "ride-sharing",
  "distributed-file-storage",
  "event-driven",
  "serverless",
];

describe("lab templates", () => {
  it("ships all 12 templates", () => {
    expect(LAB_TEMPLATES.map((template) => template.id)).toEqual(EXPECTED_IDS);
  });

  it("gives every template nodes, edges and configs", () => {
    for (const template of LAB_TEMPLATES) {
      expect(template.nodes.length).toBeGreaterThanOrEqual(4);
      expect(template.edges.length).toBeGreaterThanOrEqual(3);
      for (const node of template.nodes) {
        expect(NODE_KINDS).toContain(node.kind);
        expect(node.label.length).toBeGreaterThan(0);
        expect(node.data.capacity).toBeDefined();
        expect(typeof node.data.capacity?.value).toBe("number");
        expect(node.data.capacity?.value).toBeGreaterThan(0);
      }
      // Every edge points at a node that exists.
      const ids = new Set(template.nodes.map((node) => node.id));
      for (const edge of template.edges) {
        expect(ids.has(edge.source)).toBe(true);
        expect(ids.has(edge.target)).toBe(true);
        expect(edge.source).not.toBe(edge.target);
      }
      // No two nodes share an id.
      expect(new Set(template.nodes.map((node) => node.id)).size).toBe(
        template.nodes.length,
      );
    }
  });

  it("loads every template as an editable flow and a savable project", () => {
    for (const template of LAB_TEMPLATES) {
      const flow = templateToFlow(template);
      expect(flow.nodes).toHaveLength(template.nodes.length);
      expect(flow.edges).toHaveLength(template.edges.length);
      expect(flow.nodes.every((node) => node.type === "lab")).toBe(true);
      const project = templateToProject(template);
      expect(project.nodes).toHaveLength(template.nodes.length);
      expect(project.edges).toHaveLength(template.edges.length);
      expect(project.name).toBe(template.name);
    }
  });

  it("runs validation on every template and names only real nodes", () => {
    for (const template of LAB_TEMPLATES) {
      const findings = validateArchitecture(
        template.nodes.map((node) => ({
          id: node.id,
          kind: node.kind,
          label: node.label,
          data: node.data,
        })),
        template.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: edge.label,
          kind: edge.kind,
        })),
      );
      const ids = new Set(template.nodes.map((node) => node.id));
      for (const finding of findings) {
        expect(finding.severity).toMatch(
          /^(Critical|High|Medium|Low|Informational)$/,
        );
        expect(finding.definite === false ? finding.condition : true).toBeTruthy();
        for (const nodeId of finding.nodeIds) expect(ids.has(nodeId)).toBe(true);
      }
      // The monolith is honest about being fragile: it must raise
      // findings, not pretend to be a clean design.
      if (template.id === "monolith") {
        expect(
          findings.some(
            (finding) => finding.rule === "single-point-of-failure",
          ),
        ).toBe(true);
      }
    }
  });

  it("finds templates by id", () => {
    expect(findTemplate("three-tier")?.name).toBe("Three-tier application");
    expect(findTemplate("nope")).toBeUndefined();
  });
});
