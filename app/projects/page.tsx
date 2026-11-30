"use client";

/*
 * My Projects: the real saved Design Lab projects, read from the
 * same localStorage key the Design Lab writes
 * (`sds-lab-projects`, validated by parseSavedProjects).
 *
 * Open links to the Design Lab with the project id in the URL
 * (/design-lab?project=<id>). Delete asks first through the shared
 * ConfirmDialog. Duplicate copies the project under a fresh id and
 * a " (copy)" name.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, FolderOpen, PenTool, Trash } from "lucide-react";
import type { DesignProject } from "@/lib/types";
import {
  deleteSavedProject,
  duplicateSavedProject,
  formatProjectDate,
  readSavedProjects,
  sortSavedProjects,
} from "@/lib/dashboard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

function openHref(project: DesignProject): string {
  return `/design-lab?project=${encodeURIComponent(project.id)}`;
}

export default function ProjectsPage() {
  // Saved projects live in localStorage, which does not exist during
  // the server render. Starting empty and loading after mount keeps
  // the first client render identical to the server HTML; the
  // projects appear once the effect below runs.
  const [projects, setProjects] = useState<DesignProject[]>([]);
  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML. This runs once by design,
    // so the cascading renders the rule below warns about do not apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjects(sortSavedProjects(readSavedProjects()));
  }, []);
  // The project waiting on a delete confirmation, if any.
  const [pendingDelete, setPendingDelete] = useState<DesignProject | null>(
    null,
  );
  const [status, setStatus] = useState("");

  function handleDelete() {
    if (!pendingDelete) return;
    setProjects(deleteSavedProject(pendingDelete.id));
    setStatus(`Deleted “${pendingDelete.name}”.`);
    setPendingDelete(null);
  }

  function handleDuplicate(id: string) {
    const copy = duplicateSavedProject(id);
    if (copy) {
      setProjects(sortSavedProjects(readSavedProjects()));
      setStatus(`Duplicated as “${copy.name}”.`);
    } else {
      setStatus("That project is no longer saved, so it could not be duplicated.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold sm:text-4xl">My Projects</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          {projects.length === 0
            ? "Designs you save in the Design Lab live here."
            : `${projects.length} saved project${projects.length === 1 ? "" : "s"}.`}
        </p>
        <p className="mt-1 text-sm text-muted">
          Saved in this browser only — there is no account or cloud sync
          yet, so projects do not follow you to another device.
        </p>
      </header>

      {status && (
        <p className="mt-4 text-sm text-muted" role="status">
          {status}
        </p>
      )}

      {projects.length === 0 ? (
        <Card className="mt-8 p-5 sm:p-6">
          <p className="text-base leading-relaxed">
            No saved projects yet.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Build a system in the Design Lab and save it — it will appear
            here with its component count and last-modified date.
          </p>
          <div className="mt-5">
            <Button href="/design-lab">
              <PenTool className="h-4 w-4" aria-hidden />
              Open the Design Lab
            </Button>
          </div>
        </Card>
      ) : (
        <ul className="mt-8 space-y-4">
          {projects.map((project) => {
            return (
              <li key={project.id}>
                <Card className="p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="flex items-center gap-2 text-lg font-bold leading-snug">
                        <FolderOpen
                          className="h-5 w-5 shrink-0 text-muted"
                          aria-hidden
                        />
                        <Link
                          href={openHref(project)}
                          className="min-w-0 truncate hover:underline"
                        >
                          {project.name}
                        </Link>
                      </h2>
                      <p className="mt-1 font-mono text-xs text-muted">
                        {project.nodes.length} components ·{" "}
                        {project.edges.length} connections · last modified{" "}
                        {formatProjectDate(project.updatedAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        href={openHref(project)}
                        variant="secondary"
                        size="sm"
                      >
                        Open
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleDuplicate(project.id)}
                      >
                        <Copy className="h-4 w-4" aria-hidden />
                        Duplicate
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPendingDelete(project)}
                        aria-label={`Delete project ${project.name}`}
                      >
                        <Trash className="h-4 w-4" aria-hidden />
                        Delete
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete project?"
        message={
          pendingDelete
            ? `Delete “${pendingDelete.name}”? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete project"
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
