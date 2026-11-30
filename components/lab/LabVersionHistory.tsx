"use client";

/*
 * Version history: save a named snapshot of the current canvas,
 * restore an older one in one action, and compare two versions to
 * see what actually changed between them — nodes and edges added,
 * removed, or changed, computed from the stored snapshots.
 */

import { useState } from "react";
import type { ProjectVersion } from "@/lib/types";
import {
  diffVersions,
  isEmptyDiff,
  type VersionDiff,
} from "@/lib/lab-versions";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";

interface LabVersionHistoryProps {
  versions: ProjectVersion[];
  onSaveVersion: (label: string) => void;
  onRestore: (versionId: string) => void;
}

export default function LabVersionHistory({
  versions,
  onSaveVersion,
  onRestore,
}: LabVersionHistoryProps) {
  const [label, setLabel] = useState("");
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [diff, setDiff] = useState<VersionDiff | null>(null);
  const [diffNames, setDiffNames] = useState<{ a: string; b: string } | null>(
    null,
  );

  const runCompare = () => {
    const a = versions.find((version) => version.id === compareA);
    const b = versions.find((version) => version.id === compareB);
    if (!a || !b || a.id === b.id) {
      setDiff(null);
      setDiffNames(null);
      return;
    }
    setDiff(diffVersions(a, b));
    setDiffNames({ a: a.label, b: b.label });
  };

  return (
    <section
      aria-label="Version history"
      className="border-t-2 border-line bg-surface px-4 py-4"
    >
      <h2 className="font-display text-sm font-bold">
        Version history — {versions.length} saved
      </h2>
      <p className="mt-1 text-sm text-muted">
        Save a snapshot before a big change. Restoring a version replaces
        the canvas with that snapshot. Versions stay in this browser.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          type="text"
          value={label}
          placeholder="Version name, e.g. Before adding cache"
          aria-label="Version name"
          onChange={(event) => setLabel(event.target.value)}
          className="min-w-0 flex-1 bg-bg px-2.5 py-1.5"
        />
        <Button
          size="sm"
          onClick={() => {
            onSaveVersion(label);
            setLabel("");
          }}
        >
          Save version
        </Button>
      </div>

      {versions.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          No versions saved yet. The first version is a snapshot of the
          canvas as it is now.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {[...versions].reverse().map((version) => (
              <li
                key={version.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-line bg-bg p-2 text-sm"
              >
                <span className="font-bold">{version.label}</span>
                <span className="text-muted">
                  {new Date(version.createdAt).toLocaleString()} ·{" "}
                  {version.nodes.length} nodes · {version.edges.length} edges
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onRestore(version.id)}
                >
                  Restore
                </Button>
              </li>
            ))}
          </ul>

          {versions.length >= 2 && (
            <div className="mt-4">
              <h3 className="font-display text-xs font-bold">
                Compare two versions
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Select
                  value={compareA}
                  aria-label="First version to compare"
                  onChange={(event) => setCompareA(event.target.value)}
                  className="bg-bg px-2.5 py-1.5"
                >
                  <option value="">First version…</option>
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.label}
                    </option>
                  ))}
                </Select>
                <span aria-hidden>→</span>
                <Select
                  value={compareB}
                  aria-label="Second version to compare"
                  onChange={(event) => setCompareB(event.target.value)}
                  className="bg-bg px-2.5 py-1.5"
                >
                  <option value="">Second version…</option>
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.label}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={runCompare}
                  disabled={!compareA || !compareB || compareA === compareB}
                >
                  Compare
                </Button>
              </div>
              {diff && diffNames && (
                <div className="mt-2 rounded-lg border-2 border-line bg-bg p-3 text-sm">
                  <p className="font-bold">
                    {diffNames.a} → {diffNames.b}
                  </p>
                  {isEmptyDiff(diff) ? (
                    <p className="mt-1 text-muted">
                      No differences: the two versions hold the same nodes,
                      edges and configs.
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {diff.addedNodes.map((node) => (
                        <li key={`add-${node.id}`}>Added node: {node.label}</li>
                      ))}
                      {diff.removedNodes.map((node) => (
                        <li key={`del-${node.id}`}>Removed node: {node.label}</li>
                      ))}
                      {diff.changedNodes.map((node) => (
                        <li key={`chg-${node.id}`}>
                          Changed node {node.label}: {node.changes.join(", ")}
                        </li>
                      ))}
                      {diff.addedEdges.map((edge) => (
                        <li key={`add-e-${edge.id}`}>
                          Added connection: {edge.label ?? `${edge.source} to ${edge.target}`}
                        </li>
                      ))}
                      {diff.removedEdges.map((edge) => (
                        <li key={`del-e-${edge.id}`}>
                          Removed connection: {edge.label ?? `${edge.source} to ${edge.target}`}
                        </li>
                      ))}
                      {diff.changedEdges.map((edge) => (
                        <li key={`chg-e-${edge.id}`}>
                          Changed connection: {edge.changes.join(", ")}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
