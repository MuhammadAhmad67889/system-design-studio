"use client";

/*
 * Lab runner: one guided lab on the Design Lab canvas.
 *
 * The left column holds the lab itself — the goal, the numbered
 * steps, and the checks. The middle holds the canvas with the same
 * palette, properties panel and traffic simulation as the Design
 * Lab. Step and self-check ticks persist in the progress store;
 * resetting the canvas to the starter template only resets the
 * canvas, never the ticks.
 *
 * Checks are honest by construction: auto checks are evaluated live
 * from the actual canvas, and self-checks are labelled as ticked by
 * the learner, never presented as verified.
 */

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Eye,
  Lightbulb,
  Maximize2,
  Pause,
  Play,
  Redo,
  RotateCcw,
  Undo,
  X,
} from "lucide-react";
import type { Lab, LabTemplate, NodeStatus } from "@/lib/types";
import { autoChecks, evaluateLabCheck, passedAutoCheckCount } from "@/lib/labs";
import { getLesson } from "@/lib/content";
import { useProgressStore } from "@/store/progress-store";
import { RATE_DURATIONS, migrateCapacity } from "@/lib/lab-flow";
import LabCanvas, {
  DEFAULT_EDGE_OPTIONS,
  type LabFlowEdge,
  type LabFlowNode,
} from "@/components/lab/LabCanvas";
import { useLabFlow } from "@/components/lab/useLabFlow";
import LabPalette from "@/components/lab/LabPalette";
import { PALETTE_GROUPS } from "@/lib/palette-data";
import LabProperties from "@/components/lab/LabProperties";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { Card } from "@/components/ui/Card";

/** Palette defaults for a template node that carries no description. */
function paletteDefaults(
  label: string,
  kind: LabTemplate["nodes"][number]["kind"],
) {
  for (const group of PALETTE_GROUPS) {
    const found = group.items.find(
      (item) => item.label === label && item.kind === kind,
    );
    if (found)
      return { description: found.description, capacity: found.capacity };
  }
  return { description: "", capacity: undefined };
}

/** Same template-to-flow shape as the Design Lab's projectToFlow. */
function templateToFlow(template: LabTemplate): {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
} {
  return {
    nodes: template.nodes.map((node) => {
      const defaults = paletteDefaults(node.label, node.kind);
      return {
        id: node.id,
        type: "lab" as const,
        position: { x: node.x, y: node.y },
        data: {
          label: node.label,
          kind: node.kind,
          description: node.description ?? defaults.description,
          // Lab templates still carry the old free-text capacity;
          // migrate it here so the canvas always holds a number.
          capacity:
            node.capacity !== undefined
              ? migrateCapacity(node.capacity, node.kind)
              : defaults.capacity,
          status: "healthy" as NodeStatus,
        },
      };
    }),
    edges: template.edges.map((edge) => ({
      id: `edge-${edge.from}-${edge.to}`,
      source: edge.from,
      target: edge.to,
      label: edge.label,
      data: { kind: "request" },
      ...DEFAULT_EDGE_OPTIONS,
    })),
  };
}

function LabRunnerInner({ lab }: { lab: Lab }) {
  const starter = templateToFlow(lab.starter);
  const flow = useLabFlow({
    initialNodes: starter.nodes,
    initialEdges: starter.edges,
  });
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onReconnect,
    tidyUp,
    view,
    toggleView,
    blockedEdgeIds,
    addNode,
    updateNode,
    deleteNode,
    updateEdge,
    deleteEdge,
    loadFlow,
    undo,
    redo,
    canUndo,
    canRedo,
    pushHistory,
    selectedNode,
    selectedEdge,
    handleSelectionChange,
    handleNodeDragStart,
    handleNodeDragStop,
    fitAll,
    playing,
    togglePlaying,
    trafficRate,
    setTrafficRate,
    scenario,
    handleScenario,
    eventLog,
  } = flow;
  const [showSolution, setShowSolution] = useState(false);
  const [openHints, setOpenHints] = useState<Set<string>>(new Set());

  const entry = useProgressStore((state) => state.labProgress[lab.id]);
  const toggleLabStep = useProgressStore((state) => state.toggleLabStep);
  const toggleLabSelfCheck = useProgressStore(
    (state) => state.toggleLabSelfCheck,
  );
  const completeLab = useProgressStore((state) => state.completeLab);
  const resetLabProgress = useProgressStore((state) => state.resetLabProgress);

  const doneSteps = new Set(entry?.doneSteps ?? []);
  const doneSelfChecks = new Set(entry?.doneSelfChecks ?? []);
  const completed = entry?.completed ?? false;

  /** Reset the canvas to the starter template. Step and check ticks stay. */
  function loadStarter() {
    pushHistory();
    const starterFlow = templateToFlow(lab.starter);
    loadFlow(starterFlow.nodes, starterFlow.edges);
  }

  function loadSolution() {
    pushHistory();
    const solutionFlow = templateToFlow(lab.solution.template);
    loadFlow(solutionFlow.nodes, solutionFlow.edges);
  }

  function toggleHint(stepId: string) {
    setOpenHints((current) => {
      const next = new Set(current);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  }

  // Checks read the live canvas, reduced to what the checker needs.
  const checkNodes = nodes.map((node) => ({
    id: node.id,
    kind: node.data.kind,
    label: node.data.label,
  }));
  const checkEdges = edges.map((edge) => ({
    source: edge.source,
    target: edge.target,
  }));
  const auto = autoChecks(lab);
  const passed = passedAutoCheckCount(lab, checkNodes, checkEdges);
  const allAutoPass = auto.length > 0 && passed === auto.length;
  const relatedLessons = lab.relatedLessons
    .map((lessonId) => getLesson(lessonId))
    .filter(
      (lesson): lesson is NonNullable<typeof lesson> => lesson !== undefined,
    );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Link
        href="/labs"
        className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        All labs
      </Link>
      <header className="mt-3">
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{lab.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={difficultyTone(lab.difficulty)}>{lab.difficulty}</Badge>
          <span className="text-sm text-muted">{lab.estMin} min</span>
          {completed ? (
            <span className="inline-flex items-center gap-1 text-sm font-bold text-healthy">
              <Check className="h-4 w-4" aria-hidden />
              Lab complete
            </span>
          ) : null}
        </div>
      </header>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        {/* Left column: intro, steps, checks, completion */}
        <div className="order-1 space-y-6 lg:w-[320px] lg:shrink-0">
          <Card className="p-5">
            <h2 className="font-display text-sm font-bold text-muted">
              The goal
            </h2>
            <p className="mt-2 text-sm leading-relaxed sm:text-base">
              {lab.goal}
            </p>
            <h2 className="mt-4 font-display text-sm font-bold text-muted">
              Why it matters
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {lab.whyItMatters}
            </p>
            {relatedLessons.length > 0 ? (
              <>
                <h2 className="mt-4 font-display text-sm font-bold text-muted">
                  Related lessons
                </h2>
                <ul className="mt-2 space-y-1.5">
                  {relatedLessons.map((lesson) => (
                    <li key={lesson.id}>
                      <Link
                        href={`/learn/${lesson.id}`}
                        className="text-sm font-bold text-ink hover:underline"
                      >
                        Lesson {lesson.number}: {lesson.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-sm font-bold text-muted">
              Steps
            </h2>
            <ol className="mt-3 space-y-4">
              {lab.steps.map((step, index) => {
                const done = doneSteps.has(step.id);
                const hintOpen = openHints.has(step.id);
                return (
                  <li key={step.id}>
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] font-mono text-xs font-bold ${
                          done
                            ? "border-healthy bg-leaf text-ink"
                            : "border-line bg-raised text-muted"
                        }`}
                        aria-hidden
                      >
                        {done ? <Check className="h-4 w-4" /> : index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-snug sm:text-base">
                          {step.title}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-muted">
                          {step.instruction}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleHint(step.id)}
                            aria-expanded={hintOpen}
                            className="px-2 text-xs text-muted"
                          >
                            <Lightbulb className="h-4 w-4" aria-hidden />
                            {hintOpen ? "Hide hint" : "Show hint"}
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${hintOpen ? "rotate-180" : ""}`}
                              aria-hidden
                            />
                          </Button>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => toggleLabStep(lab.id, step.id)}
                              className="h-4 w-4 accent-healthy"
                            />
                            <span className="font-bold">Done</span>
                          </label>
                        </div>
                        {hintOpen ? (
                          <p className="mt-2 rounded-md border border-line bg-raised px-3 py-2 text-sm leading-relaxed">
                            {step.hint}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => resetLabProgress(lab.id)}
              className="mt-5 text-xs text-muted"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Reset step and check ticks
            </Button>
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-sm font-bold text-muted">
              Checks
            </h2>
            <p className="mt-1 text-sm text-muted">
              {passed} of {auto.length} checks passing, evaluated live from
              your canvas.
            </p>
            <ul className="mt-3 space-y-3">
              {lab.checks.map((check) => {
                if (check.kind === "self") {
                  const ticked = doneSelfChecks.has(check.id);
                  return (
                    <li key={check.id} className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={ticked}
                        onChange={() => toggleLabSelfCheck(lab.id, check.id)}
                        aria-label={`Self-check: ${check.text}`}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-healthy"
                      />
                      <span className="text-sm leading-relaxed">
                        {check.text}
                        <span className="block text-xs text-muted">
                          Self-check: you tick this yourself
                        </span>
                      </span>
                    </li>
                  );
                }
                const result = evaluateLabCheck(check, checkNodes, checkEdges);
                const pass = result === true;
                return (
                  <li key={check.id} className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                        pass
                          ? "border-healthy bg-leaf"
                          : "border-line bg-raised"
                      }`}
                      aria-hidden
                    >
                      {pass ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <span className="text-sm leading-relaxed">
                      {check.text}
                      <span className="block font-display text-xs font-bold">
                        {pass ? "Pass" : "Fail"}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 border-t border-line pt-4">
              {completed ? (
                <p className="text-sm font-bold" role="status">
                  Lab complete. Well done.
                </p>
              ) : (
                <>
                  <Button
                    size="sm"
                    onClick={() => completeLab(lab.id)}
                    disabled={!allAutoPass}
                  >
                    <Check className="h-4 w-4" aria-hidden />
                    Mark lab complete
                  </Button>
                  {!allAutoPass ? (
                    <p className="mt-2 text-sm text-muted">
                      {passed} of {auto.length} checks passing. Finish the
                      remaining checks to mark this lab complete.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </Card>

          {showSolution ? (
            <Card className="p-5">
              <h2 className="font-display text-sm font-bold text-muted">
                Solution
              </h2>
              <p className="mt-2 text-base font-bold">{lab.solution.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {lab.solution.explanation}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={loadSolution}
                className="mt-4"
              >
                Load solution onto canvas
              </Button>
            </Card>
          ) : null}
        </div>

        {/* Center: toolbar, canvas, traffic simulation */}
        <div className="order-2 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border-[1.5px] border-line bg-surface px-3 py-3">
            <Button variant="secondary" size="sm" onClick={loadStarter}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Load starter
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowSolution((value) => !value)}
              aria-expanded={showSolution}
            >
              <Eye className="h-4 w-4" aria-hidden />
              {showSolution ? "Hide solution" : "Show solution"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={undo}
              disabled={!canUndo}
            >
              <Undo className="h-4 w-4" aria-hidden /> Undo
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={redo}
              disabled={!canRedo}
            >
              <Redo className="h-4 w-4" aria-hidden /> Redo
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={fitAll}
            >
              <Maximize2 className="h-4 w-4" aria-hidden /> Fit view
            </Button>
          </div>

          <div className="mt-4 flex flex-col overflow-hidden rounded-xl border-[1.5px] border-line lg:flex-row">
            <LabPalette onAddNode={(item) => addNode(item)} />
            <div
              className={`lab-flow relative h-[400px] shrink-0 lg:h-[560px] lg:flex-1 ${playing ? "" : "sim-paused"}`}
            >
              {/* Traffic rate drives how fast the edge dashes travel. */}
              <style>{`.lab-flow .sim-flow-line { animation-duration: ${RATE_DURATIONS[trafficRate]}s; }`}</style>
              <LabCanvas
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onReconnect={onReconnect}
                onAddNode={(item, position) => addNode(item, position)}
                onSelectionChange={handleSelectionChange}
                onNodeDragStart={handleNodeDragStart}
                onNodeDragStop={handleNodeDragStop}
                fitViewRef={flow.fitViewRef}
                fitAllRef={flow.fitAllRef}
                view={view}
                onToggleView={toggleView}
                onTidyUp={tidyUp}
                blockedEdgeIds={blockedEdgeIds}
              />
            </div>
          </div>

          <div className="mt-4 rounded-xl border-[1.5px] border-line bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={togglePlaying}
              >
                {playing ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden /> Pause traffic
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden /> Play traffic
                  </>
                )}
              </Button>

              <label className="inline-flex items-center gap-2 text-sm">
                <span className="font-display text-xs font-bold">
                  Traffic rate
                </span>
                <Select
                  value={trafficRate}
                  onChange={(event) =>
                    setTrafficRate(
                      event.target.value as typeof trafficRate,
                    )
                  }
                  className="w-auto"
                >
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                </Select>
              </label>

              <label className="inline-flex items-center gap-2 text-sm">
                <span className="font-display text-xs font-bold">Scenario</span>
                <Select
                  value={scenario}
                  onChange={(event) =>
                    handleScenario(
                      event.target.value as typeof scenario,
                    )
                  }
                  className="w-auto"
                >
                  <option value="normal">Normal</option>
                  <option value="spike">Traffic spike</option>
                  <option value="failure">Node failure</option>
                </Select>
              </label>
            </div>

            <div className="mt-3">
              <h2 className="font-display text-xs font-bold text-muted">
                Event log
              </h2>
              {eventLog.length === 0 ? (
                <p className="mt-1 text-sm text-muted">
                  Press Play traffic or pick a scenario. Events will appear
                  here.
                </p>
              ) : (
                <ul
                  className="mt-1 max-h-32 space-y-1 overflow-y-auto text-sm"
                  aria-live="polite"
                >
                  {eventLog.map((entry) => (
                    <li key={entry.id} className="flex gap-2">
                      <span className="shrink-0 font-mono text-xs text-muted">
                        {entry.time}
                      </span>
                      <span>{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Right: properties */}
        <div className="order-3 lg:w-[280px] lg:shrink-0">
          <LabProperties
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            edgeEndpointLabels={
              selectedEdge
                ? {
                    source:
                      nodes.find((node) => node.id === selectedEdge.source)
                        ?.data.label ?? selectedEdge.source,
                    target:
                      nodes.find((node) => node.id === selectedEdge.target)
                        ?.data.label ?? selectedEdge.target,
                  }
                : null
            }
            onUpdateNode={updateNode}
            onDeleteNode={deleteNode}
            onUpdateEdge={updateEdge}
            onDeleteEdge={deleteEdge}
          />
        </div>
      </div>
    </div>
  );
}

export default function LabRunner({ lab }: { lab: Lab }) {
  return <LabRunnerInner lab={lab} />;
}
