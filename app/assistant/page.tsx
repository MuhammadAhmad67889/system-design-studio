"use client";

/*
 * AI Assistant page (Phase 7).
 *
 * Four capabilities, in the order the brief lists them: explain a
 * component or concept, review a saved Design Lab architecture,
 * generate an architecture from a prompt, and answer questions
 * about a Playground run. There is no live model key, so the page
 * says plainly at the top that it answers in demo mode from the
 * built-in guide — and generated specs are shown for review before
 * anything lands on the canvas.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ASSISTANT_DEMO_NOTE } from "@/lib/assistant";
import { parseSavedProjects } from "@/lib/lab-flow";
import { specToProject } from "@/lib/assistant-spec";
import { serializePlaygroundSnapshot, type PlaygroundSnapshot } from "@/lib/playground-snapshot";
import { deriveMetrics } from "@/lib/playground";
import type { DesignProject } from "@/lib/types";
import type { GeneratedSpec } from "@/lib/assistant-spec";
import type { AssistantResponse } from "@/lib/assistant-provider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/FormControls";
import { EstimateLabel } from "@/components/ui/EstimateLabel";

type Mode = "explain" | "review" | "generate" | "simulation";

const MODES: { id: Mode; label: string }[] = [
  { id: "explain", label: "Explain" },
  { id: "review", label: "Review a design" },
  { id: "generate", label: "Generate a design" },
  { id: "simulation", label: "Simulation Q&A" },
];

const PROJECTS_KEY = "sds-lab-projects";
const PLAYGROUND_RUN_KEY = "sds-playground-run-v1";

async function ask(body: Record<string, unknown>): Promise<AssistantResponse> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error("The assistant could not answer. Try again.");
  }
  return (await response.json()) as AssistantResponse;
}

export default function AssistantPage() {
  const [mode, setMode] = useState<Mode>("explain");
  const [question, setQuestion] = useState("What does a load balancer do?");
  const [prompt, setPrompt] = useState("Design a scalable chat application");
  const [projects, setProjects] = useState<DesignProject[]>([]);
  const [projectId, setProjectId] = useState("");
  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML (no hydration mismatch).
    const saved = parseSavedProjects(window.localStorage.getItem(PROJECTS_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjects(saved);
    if (saved.length > 0) setProjectId(saved[0].id);
  }, []);
  const [snapshot, setSnapshot] = useState<PlaygroundSnapshot | null>(null);
  const [snapshotNote, setSnapshotNote] = useState("");
  const [answer, setAnswer] = useState<AssistantResponse | null>(null);
  const [spec, setSpec] = useState<GeneratedSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importedId, setImportedId] = useState("");

  async function runExplain() {
    setBusy(true);
    setError("");
    setAnswer(null);
    try {
      setAnswer(await ask({ mode: "explain", question }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function runReview() {
    const project = projects.find((entry) => entry.id === projectId);
    if (!project) {
      setError("Choose a saved Design Lab project to review.");
      return;
    }
    setBusy(true);
    setError("");
    setAnswer(null);
    try {
      setAnswer(await ask({ mode: "review", project }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function runGenerate() {
    setBusy(true);
    setError("");
    setAnswer(null);
    setSpec(null);
    setImportedId("");
    try {
      const result = await ask({ mode: "generate", prompt });
      setAnswer(result);
      setSpec(result.spec ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  function loadPlaygroundRun() {
    setSnapshotNote("");
    setSnapshot(null);
    try {
      const raw = window.sessionStorage.getItem(PLAYGROUND_RUN_KEY);
      if (!raw) {
        setSnapshotNote("No Playground run is saved in this tab yet. Open the Playground, let it run for a few seconds, then come back and load it again.");
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const modelState = parsed.modelState as Parameters<typeof deriveMetrics>[0] | undefined;
      const params = parsed.params as Parameters<typeof deriveMetrics>[1] | undefined;
      if (!modelState || !params || typeof parsed.scenario !== "string") {
        setSnapshotNote("The saved Playground run could not be read. Start a fresh run in the Playground.");
        return;
      }
      const metrics = deriveMetrics(modelState, params);
      // Stored timeline events are plain { id, timeSec, message }
      // lines, not engine events — take the message as written.
      const events = Array.isArray(parsed.events)
        ? (parsed.events as { message?: unknown }[])
            .map((event) => (typeof event.message === "string" ? event.message : ""))
            .filter((message) => message !== "")
        : [];
      const made = serializePlaygroundSnapshot(parsed.scenario as PlaygroundSnapshot["scenario"], metrics, events);
      setSnapshot(made);
      setSnapshotNote(`Loaded the ${made.scenario} run at t=${made.timeSec}s: latency ${Math.round(made.latencyMs)} ms, error rate ${Math.round(made.errorRate * 100)}%, queue ${Math.round(made.queueDepth)}.`);
    } catch {
      setSnapshotNote("The saved Playground run could not be read. Start a fresh run in the Playground.");
    }
  }

  async function runSimulation() {
    if (!snapshot) {
      setError("Load the current Playground run first.");
      return;
    }
    setBusy(true);
    setError("");
    setAnswer(null);
    try {
      setAnswer(await ask({ mode: "simulation", question, snapshotText: JSON.stringify(snapshot) }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  function importSpec() {
    if (!spec) return;
    const project = specToProject(spec);
    try {
      const saved = parseSavedProjects(window.localStorage.getItem(PROJECTS_KEY));
      saved.push(project);
      window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(saved));
      setProjects(saved);
      setProjectId(project.id);
      setImportedId(project.id);
    } catch {
      setError("Could not save: this browser's storage is full. Remove a saved project and try again.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <Badge tone="sky">Demo mode</Badge>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">AI Assistant</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">{ASSISTANT_DEMO_NOTE}</p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          No API key is set up, so the assistant works from the guide already in this app. When a key is added later, the same page can ask a live model — the key stays on the server and is never sent to your browser.
        </p>
      </header>

      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Assistant capabilities">
        {MODES.map((entry) => (
          <Button
            key={entry.id}
            variant={mode === entry.id ? "primary" : "secondary"}
            onClick={() => {
              setMode(entry.id);
              setAnswer(null);
              setError("");
            }}
          >
            {entry.label}
          </Button>
        ))}
      </div>

      {mode === "explain" && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="text-xl font-bold">Explain a component or concept</h2>
          <p className="mt-1 text-sm text-muted">Ask about a component from the Design Lab palette, or a concept the lessons cover.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="block flex-1 text-sm font-bold">Your question<Input className="mt-1 font-normal" value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
            <div className="flex items-end">
              <Button onClick={runExplain} disabled={busy}>{busy ? "Answering…" : "Ask"}</Button>
            </div>
          </div>
        </Card>
      )}

      {mode === "review" && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="text-xl font-bold">Review a design</h2>
          <p className="mt-1 text-sm text-muted">The review runs the Design Lab validation engine over a saved project, then reasons about bottlenecks and single points of failure. No score is given: a single number cannot say whether a design is ready.</p>
          {projects.length === 0 ? (
            <p className="mt-4 text-sm leading-relaxed">No saved Design Lab projects yet. <Link className="font-bold underline" href="/design-lab">Open the Design Lab</Link> and save a design first.</p>
          ) : (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <label className="block flex-1 text-sm font-bold">Saved project<Select className="mt-1 font-normal" value={projectId} onChange={(event) => setProjectId(event.target.value)}>{projects.map((project) => (<option key={project.id} value={project.id}>{project.name} ({project.nodes.length} components)</option>))}</Select></label>
              <div className="flex items-end">
                <Button onClick={runReview} disabled={busy}>{busy ? "Reviewing…" : "Review this design"}</Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {mode === "generate" && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="text-xl font-bold">Generate a design</h2>
          <p className="mt-1 text-sm text-muted">Describe a system in plain words. Demo mode builds the spec from the app&apos;s own template library, validates it, and shows it for review — nothing lands on the canvas until you confirm.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="block flex-1 text-sm font-bold">Describe the system<Input className="mt-1 font-normal" value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
            <div className="flex items-end">
              <Button onClick={runGenerate} disabled={busy}>{busy ? "Generating…" : "Generate"}</Button>
            </div>
          </div>
          {spec && (
            <section aria-label="Review the generated architecture" className="mt-6 rounded-lg border border-line p-4">
              <h3 className="text-lg font-bold">Review before it lands on the canvas</h3>
              <p className="mt-1 text-sm leading-relaxed">{spec.summary}</p>
              <p className="mt-2 text-sm"><span className="font-bold">{spec.nodes.length} components</span> · <span className="font-bold">{spec.edges.length} connections</span></p>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                {spec.nodes.map((node) => (
                  <li key={node.id}>{node.label} ({node.kind})</li>
                ))}
              </ul>
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-bold">Show the full spec as JSON</summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-raised p-3 text-xs">{JSON.stringify(spec, null, 2)}</pre>
              </details>
              {importedId === "" ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button onClick={importSpec}>Import to the Design Lab</Button>
                  <Button variant="secondary" onClick={() => setSpec(null)}>Discard this spec</Button>
                </div>
              ) : (
                <p className="mt-4 text-sm">
                  Imported. <Link className="font-bold underline" href={`/design-lab?project=${importedId}`}>Open it in the Design Lab</Link>
                </p>
              )}
            </section>
          )}
        </Card>
      )}

      {mode === "simulation" && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="text-xl font-bold">Ask about a Playground run</h2>
          <p className="mt-1 text-sm text-muted">Answers come from a real run snapshot — its own latency, error rate, queue, cache, and database numbers — not from a guess.</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={loadPlaygroundRun}>Load the current Playground run</Button>
          </div>
          {snapshotNote && <p className="mt-3 text-sm leading-relaxed">{snapshotNote}</p>}
          {snapshot && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <label className="block flex-1 text-sm font-bold">Your question<Input className="mt-1 font-normal" value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
              <div className="flex items-end">
                <Button onClick={runSimulation} disabled={busy}>{busy ? "Answering…" : "Ask"}</Button>
              </div>
            </div>
          )}
          <p className="mt-3 text-sm text-muted">Try “Why did latency increase?”, “Why are requests failing?”, “Why is my queue growing?”, or “Why is the database overloaded?”</p>
        </Card>
      )}

      {error && <p className="mt-4 text-sm font-bold text-danger" role="alert">{error}</p>}

      {answer && (
        <Card className="mt-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={answer.provider === "live" ? "leaf" : "sky"}>{answer.provider === "live" ? "Live model" : "Demo mode"}</Badge>
            <span className="text-sm text-muted">{answer.note}</span>
          </div>
          <div className="mt-3 space-y-3 text-sm leading-relaxed sm:text-base">
            {answer.text.split("\n\n").map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          {answer.sources && answer.sources.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-bold">Sources in the guide</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {answer.sources.map((source) => (
                  <li key={source.href}><Link className="underline" href={source.href}>{source.title}</Link></li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4"><EstimateLabel /></div>
        </Card>
      )}
    </div>
  );
}
