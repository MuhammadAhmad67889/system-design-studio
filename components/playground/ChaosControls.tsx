"use client";

/*
 * ChaosControls: pick a failure, a target, a severity, and a
 * duration, then start the experiment and watch it run. Only one
 * experiment runs at a time, so the before/after comparison
 * always belongs to one failure. A running experiment shows its
 * remaining time and a Stop button; open failures show why they
 * can or cannot recover, in words tied to the actual state.
 *
 * CPU saturation and memory pressure are modelled as reduced
 * serving capacity — the engine does not measure CPU or memory —
 * and the form says so wherever those types are picked.
 */

import { useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import {
  CHAOS_FAILURE_TYPES,
  chaosTypeDef,
  experimentTimeRemaining,
  magnitudeFor,
  type ChaosFailureType,
} from "@/lib/engine/chaos";
import { failureKindLabel } from "@/lib/engine/failure";
import {
  explainNonRecovery,
  recoveryStatusFor,
} from "@/lib/engine/recovery";
import { databaseConfigFromNode } from "@/lib/engine/database";
import { nodeConfigFor } from "@/lib/engine/runtime";

const DURATIONS: { label: string; value: number | null }[] = [
  { label: "10 seconds", value: 10 },
  { label: "15 seconds", value: 15 },
  { label: "30 seconds", value: 30 },
  { label: "60 seconds", value: 60 },
  { label: "120 seconds", value: 120 },
  { label: "Until stopped", value: null },
];

export function ChaosControls() {
  const topology = usePlaygroundStore((state) => state.topology);
  const experiments = usePlaygroundStore((state) => state.experiments);
  const failures = usePlaygroundStore((state) => state.engine.failures);
  const params = usePlaygroundStore((state) => state.params);
  const serverCount = usePlaygroundStore((state) => state.modelState.serverCount);
  const timeSec = usePlaygroundStore((state) => state.modelState.timeSec);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const startExperiment = usePlaygroundStore((state) => state.startExperiment);
  const stopExperiment = usePlaygroundStore((state) => state.stopExperiment);
  const healFailure = usePlaygroundStore((state) => state.healFailure);
  const promoteReplica = usePlaygroundStore((state) => state.promoteReplica);

  const [selectedType, setSelectedType] = useState<ChaosFailureType>("database-crash");
  const [targetNodeId, setTargetNodeId] = useState("db");
  const [targetEdgeId, setTargetEdgeId] = useState(
    topology.edges[0]?.id ?? "",
  );
  const [severityPct, setSeverityPct] = useState(50);
  const [durationSec, setDurationSec] = useState<number | null>(30);

  const def = chaosTypeDef(selectedType);
  const running = experiments.find((item) => item.status === "running") ?? null;
  const runningFailure = running?.failureId !== null && running?.failureId !== undefined
    ? failures.find((item) => item.id === running.failureId)
    : undefined;

  // When the type changes, the target and severity reset to that
  // type's first valid choice and its default severity — done in
  // the change handler, not an effect, so no render loop follows.
  const changeType = (type: ChaosFailureType) => {
    const nextDef = chaosTypeDef(type);
    setSelectedType(type);
    if (!nextDef) return;
    if (nextDef.target === "edge") {
      setTargetEdgeId(topology.edges[0]?.id ?? "");
    } else if (nextDef.nodeTypes.length > 0) {
      const first = topology.nodes.find((node) =>
        nextDef.nodeTypes.includes(node.type),
      );
      if (first) setTargetNodeId(first.id);
    }
    if (nextDef.severity) {
      setSeverityPct(Math.round(nextDef.severity.default * 100));
    }
  };

  const nodeOptions =
    def?.nodeTypes.length === 0
      ? topology.nodes
      : topology.nodes.filter((node) => def?.nodeTypes.includes(node.type));
  const nodeLabel = (nodeId: string) =>
    topology.nodes.find((node) => node.id === nodeId)?.label ?? nodeId;
  const edgeLabel = (edgeId: string) => {
    const edge = topology.edges.find((item) => item.id === edgeId);
    if (!edge) return edgeId;
    return `${nodeLabel(edge.from)} to ${nodeLabel(edge.to)}`;
  };
  const replicaCount = databaseConfigFromNode(
    nodeConfigFor(topology, "database"),
  ).replicaCount;
  const severity = severityPct / 100;
  const magnitude = def ? magnitudeFor(selectedType, severity) : null;
  const remaining = running ? experimentTimeRemaining(running, timeSec) : null;
  const nonRecovery =
    running && runningFailure
      ? explainNonRecovery({
          failure: runningFailure,
          replicaCount,
          serverCount,
          autoscalingEnabled: params.autoscalingEnabled,
          autoscaleMinServers: params.autoscaleMinServers,
          autoscaleMaxServers: params.autoscaleMaxServers,
        })
      : null;

  const start = () => {
    if (!def) return;
    startExperiment({
      type: selectedType,
      targetNodeId: def.target === "node" ? targetNodeId : null,
      targetEdgeId: def.target === "edge" ? targetEdgeId : null,
      severity,
      durationSec,
    });
  };

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Experiment controls</h2>
      <p className="mt-1 text-sm text-muted">
        Pick a failure, a target, a severity, and a duration, then
        start the experiment. The failure runs against the live
        system and ends on its own when its duration runs out.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Failure type</span>
          <Select
            value={selectedType}
            onChange={(event) =>
              changeType(event.target.value as ChaosFailureType)
            }
            aria-label="Failure type"
            className="bg-bg px-2 py-1.5"
            disabled={running !== null}
          >
            <optgroup label="Infrastructure failures">
              {CHAOS_FAILURE_TYPES.filter((item) => item.group === "Infrastructure").map(
                (item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ),
              )}
            </optgroup>
            <optgroup label="Performance failures">
              {CHAOS_FAILURE_TYPES.filter((item) => item.group === "Performance").map(
                (item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ),
              )}
            </optgroup>
            <optgroup label="Distributed systems failures">
              {CHAOS_FAILURE_TYPES.filter((item) => item.group === "Distributed systems").map(
                (item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ),
              )}
            </optgroup>
          </Select>
        </label>

        {def?.target === "edge" ? (
          <label className="inline-flex flex-col gap-1">
            <span className="font-display text-xs font-bold">Link to partition</span>
            <Select
              value={targetEdgeId}
              onChange={(event) => setTargetEdgeId(event.target.value)}
              aria-label="Link to partition"
              className="bg-bg px-2 py-1.5"
              disabled={running !== null}
            >
              {topology.edges.map((edge) => (
                <option key={edge.id} value={edge.id}>
                  {edgeLabel(edge.id)}
                </option>
              ))}
            </Select>
          </label>
        ) : (
          <label className="inline-flex flex-col gap-1">
            <span className="font-display text-xs font-bold">Target node</span>
            <Select
              value={targetNodeId}
              onChange={(event) => setTargetNodeId(event.target.value)}
              aria-label="Target node"
              className="bg-bg px-2 py-1.5"
              disabled={running !== null}
            >
              {nodeOptions.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </Select>
          </label>
        )}

        {def?.severity ? (
          <label className="inline-flex flex-col gap-1">
            <span className="font-display text-xs font-bold">
              {def.severity.label}: {severityPct}%
              {magnitude ? ` (${magnitude.summary})` : ""}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={severityPct}
              onChange={(event) => setSeverityPct(Number(event.target.value))}
              aria-label={def.severity.label}
              className="mt-2 w-full accent-[var(--accent)]"
              disabled={running !== null}
            />
          </label>
        ) : (
          <p className="text-sm text-muted">
            Severity does not change this failure — it either happens
            or it does not.
          </p>
        )}

        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Duration</span>
          <Select
            value={durationSec === null ? "until-stopped" : String(durationSec)}
            onChange={(event) =>
              setDurationSec(
                event.target.value === "until-stopped"
                  ? null
                  : Number(event.target.value),
              )
            }
            aria-label="Duration"
            className="bg-bg px-2 py-1.5"
            disabled={running !== null}
          >
            {DURATIONS.map((item) => (
              <option
                key={item.label}
                value={item.value === null ? "until-stopped" : String(item.value)}
              >
                {item.label}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {def ? (
        <p className="mt-3 text-sm text-muted">{def.description}</p>
      ) : null}
      {def?.capacityModel ? (
        <p className="mt-2 text-sm" role="note">
          Modelled as reduced serving capacity — the engine does not
          measure CPU or memory.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={start}
          disabled={running !== null || stopped}
        >
          Start experiment
        </Button>
        {running ? (
          <Button variant="secondary" onClick={() => stopExperiment(running.id)}>
            Stop experiment
          </Button>
        ) : null}
      </div>
      {running ? (
        <p className="mt-2 text-sm text-muted">
          An experiment is already running — stop it before starting
          another, so the comparison belongs to one failure.
        </p>
      ) : null}
      {stopped ? (
        <p className="mt-2 text-sm text-muted">
          The run has stopped. Reset it on the Playground to run a
          new experiment.
        </p>
      ) : null}

      {running ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="font-display text-xs font-bold">Running now</p>
          <p className="mt-1 text-sm">
            {chaosTypeDef(running.type)?.label ?? running.type} on{" "}
            {running.targetLabel} ({running.effectSummary}) — started at
            t={running.startedAtSec.toFixed(1)}s
            {remaining !== null
              ? `, ends in about ${remaining.toFixed(0)}s`
              : ", runs until stopped"}
            .
          </p>
          {nonRecovery ? (
            <p className="mt-2 text-sm" role="status">
              This failure cannot recover on its own: {nonRecovery}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 border-t border-line pt-3">
        <p className="font-display text-xs font-bold">Open failures</p>
        {failures.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            None. The system is healthy.
          </p>
        ) : (
          <ul className="mt-2 space-y-3">
            {failures.map((failure) => {
              const status = recoveryStatusFor({
                failure,
                replicaCount,
                serverCount,
                autoscalingEnabled: params.autoscalingEnabled,
                autoscaleMinServers: params.autoscaleMinServers,
                autoscaleMaxServers: params.autoscaleMaxServers,
                nowSec: timeSec,
              });
              const canPromote =
                failure.nodeType === "database" &&
                failure.kind === "crash" &&
                failure.status === "active" &&
                replicaCount > 0;
              return (
                <li key={failure.id} className="text-sm">
                  <p>
                    <span className="font-display text-xs font-bold">
                      {nodeLabel(failure.nodeId)} —{" "}
                      {failureKindLabel(failure.kind)}
                    </span>{" "}
                    <span className="text-muted">
                      ({failure.status === "recovering" ? "restarting" : "active"}
                      {failure.endsAtSec !== null
                        ? `, ends at t=${failure.endsAtSec.toFixed(1)}s`
                        : ""}
                      )
                    </span>
                  </p>
                  <p className="mt-1 text-muted">{status.message}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => healFailure(failure.id)}
                      disabled={failure.status === "recovering"}
                    >
                      {failure.status === "recovering"
                        ? "Restarting…"
                        : "Restart node"}
                    </Button>
                    {failure.nodeType === "database" &&
                    failure.kind === "crash" ? (
                      <Button
                        variant="secondary"
                        onClick={promoteReplica}
                        disabled={!canPromote}
                      >
                        Promote replica 1
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
