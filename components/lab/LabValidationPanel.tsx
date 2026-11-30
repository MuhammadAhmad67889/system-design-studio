"use client";

/*
 * Architecture validation panel: the live findings for the canvas,
 * with severity filtering. Findings recompute on every edit, so a
 * finding appears when the graph breaks a rule and disappears when
 * the graph is fixed. Each finding says whether it is definite or
 * conditional, and a conditional finding always states its
 * condition. There is no overall score anywhere on this panel.
 */

import { useState } from "react";
import {
  countBySeverity,
  type ValidationFinding,
  type ValidationSeverity,
} from "@/lib/lab-validation";
import { Button } from "@/components/ui/Button";

const SEVERITIES: ValidationSeverity[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
  "Informational",
];

const SEVERITY_TONE: Record<ValidationSeverity, string> = {
  Critical: "bg-danger text-white",
  High: "bg-amber text-ink",
  Medium: "bg-sky text-ink",
  Low: "bg-surface text-ink",
  Informational: "bg-surface text-muted",
};

interface LabValidationPanelProps {
  findings: ValidationFinding[];
  nodeLabels: Map<string, string>;
}

export default function LabValidationPanel({
  findings,
  nodeLabels,
}: LabValidationPanelProps) {
  const [filter, setFilter] = useState<ValidationSeverity | "All">("All");
  const counts = countBySeverity(findings);
  const shown =
    filter === "All"
      ? findings
      : findings.filter((finding) => finding.severity === filter);

  return (
    <section
      aria-label="Architecture validation"
      className="border-t-2 border-line bg-surface px-4 py-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-sm font-bold">
          Validation — {findings.length} finding{findings.length === 1 ? "" : "s"}
        </h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by severity">
          <Button
            size="sm"
            variant={filter === "All" ? "primary" : "secondary"}
            onClick={() => setFilter("All")}
            aria-pressed={filter === "All"}
          >
            All ({findings.length})
          </Button>
          {SEVERITIES.map((severity) => (
            <Button
              key={severity}
              size="sm"
              variant={filter === severity ? "primary" : "secondary"}
              onClick={() => setFilter(severity)}
              aria-pressed={filter === severity}
              disabled={counts[severity] === 0}
            >
              {severity} ({counts[severity]})
            </Button>
          ))}
        </div>
      </div>

      {findings.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          No findings. The rules checked the current graph and found nothing
          to raise — that means the checked rules pass, not that the design
          is ready for production.
        </p>
      ) : shown.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          No {filter} findings on the current graph.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {shown.map((finding) => (
            <li
              key={finding.id}
              className="rounded-lg border-2 border-line bg-bg p-3"
            >
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-bold ${SEVERITY_TONE[finding.severity]}`}
                >
                  {finding.severity}
                </span>
                <span className="font-bold">{finding.title}</span>
                <span className="text-xs text-muted">
                  {finding.definite
                    ? "Definite problem"
                    : `Conditional: ${finding.condition ?? "depends on how the system is used"}`}
                </span>
              </p>
              <p className="mt-1 text-sm">{finding.description}</p>
              {finding.nodeIds.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  Involves:{" "}
                  {finding.nodeIds
                    .map((id) => nodeLabels.get(id) ?? id)
                    .join(", ")}
                </p>
              )}
              <p className="mt-1 text-sm">
                <span className="font-bold">Fix: </span>
                {finding.recommendation}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
