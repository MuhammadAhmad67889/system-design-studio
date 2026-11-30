"use client";

/*
 * Template picker: the 12 architecture templates. Each card shows
 * what the template contains and how many validation findings the
 * template itself raises, counted live from the same engine that
 * checks the canvas — a template that triggers a finding shows it
 * here instead of hiding it. Loading a template replaces the
 * canvas with a real editable project.
 */

import { LAB_TEMPLATES, type LabTemplateProject } from "@/data/lab-templates";
import { validateArchitecture } from "@/lib/lab-validation";
import { Button } from "@/components/ui/Button";

interface LabTemplatePickerProps {
  onLoad: (template: LabTemplateProject) => void;
  onClose: () => void;
}

export default function LabTemplatePicker({
  onLoad,
  onClose,
}: LabTemplatePickerProps) {
  return (
    <section
      aria-label="Architecture templates"
      className="border-t-2 border-line bg-surface px-4 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold">
          Templates — start from a real design
        </h2>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted">
        Loading a template replaces the canvas with an editable project.
        The finding count is the validation result for that template,
        counted the same way the canvas is checked.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {LAB_TEMPLATES.map((template) => {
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
          return (
            <li
              key={template.id}
              className="rounded-lg border-2 border-line bg-bg p-3"
            >
              <p className="text-sm font-bold">{template.name}</p>
              <p className="mt-1 text-sm text-muted">{template.description}</p>
              <p className="mt-2 text-xs text-muted">
                {template.nodes.length} nodes · {template.edges.length} edges
                {" · "}
                {findings.length === 0
                  ? "no validation findings"
                  : `${findings.length} validation finding${findings.length === 1 ? "" : "s"}`}
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => onLoad(template)}
              >
                Load {template.name}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
