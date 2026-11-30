/*
 * FailurePanel: inject a failure on any node, watch it change the
 * system for real, and recover it.
 *
 * Crash stops the node serving, slow adds latency, flaky fails a
 * share of its requests, and partitioned-off cuts it off from its
 * links. Healing is a restart with a real delay: the node stays
 * down until the delay has run out. When the database primary
 * crashes, a replica can be promoted instead — writes move to
 * the promoted replica, shown in the Database panel. When
 * recovery cannot happen, the panel says why, in words tied to
 * the actual state.
 */

import { useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import {
  failureKindLabel,
  type FailureKind,
} from "@/lib/engine/failure";
import {
  recoveryStatusFor,
} from "@/lib/engine/recovery";
import { databaseConfigFromNode } from "@/lib/engine/database";
import { nodeConfigFor } from "@/lib/engine/runtime";

const FAILURE_KINDS: FailureKind[] = ["crash", "slow", "flaky", "partitioned-off"];

export function FailurePanel() {
  const topology = usePlaygroundStore((state) => state.topology);
  const failures = usePlaygroundStore((state) => state.engine.failures);
  const params = usePlaygroundStore((state) => state.params);
  const serverCount = usePlaygroundStore((state) => state.modelState.serverCount);
  const timeSec = usePlaygroundStore((state) => state.modelState.timeSec);
  const injectFailure = usePlaygroundStore((state) => state.injectFailure);
  const healFailure = usePlaygroundStore((state) => state.healFailure);
  const promoteReplica = usePlaygroundStore((state) => state.promoteReplica);

  const [selectedNodeId, setSelectedNodeId] = useState(
    topology.nodes.find((node) => node.type === "server-pool")?.id ??
      topology.nodes[0]?.id ??
      "",
  );
  const [selectedKind, setSelectedKind] = useState<FailureKind>("crash");

  const replicaCount = databaseConfigFromNode(
    nodeConfigFor(topology, "database"),
  ).replicaCount;
  const alreadyInjected = failures.some(
    (failure) => failure.nodeId === selectedNodeId && failure.kind === selectedKind,
  );
  const nodeLabel = (nodeId: string) =>
    topology.nodes.find((node) => node.id === nodeId)?.label ?? nodeId;

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Failure injection</h2>
      <p className="mt-1 text-sm text-muted">
        Pick a node and a failure kind. A crashed node stops serving,
        a slow node adds latency, a flaky node fails some requests,
        and a partitioned-off node receives no traffic.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Node</span>
          <Select
            value={selectedNodeId}
            onChange={(event) => setSelectedNodeId(event.target.value)}
            aria-label="Node to fail"
            className="bg-bg px-2 py-1.5"
          >
            {topology.nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Failure kind</span>
          <Select
            value={selectedKind}
            onChange={(event) =>
              setSelectedKind(event.target.value as FailureKind)
            }
            aria-label="Failure kind"
            className="bg-bg px-2 py-1.5"
          >
            {FAILURE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {failureKindLabel(kind)}
              </option>
            ))}
          </Select>
        </label>
        <Button
          variant="secondary"
          onClick={() => injectFailure(selectedNodeId, selectedKind)}
          disabled={selectedNodeId === "" || alreadyInjected}
        >
          Inject failure
        </Button>
      </div>
      {alreadyInjected ? (
        <p className="mt-2 text-sm text-muted">
          That failure is already open on {nodeLabel(selectedNodeId)} —
          heal it below before injecting it again.
        </p>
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
                      ({failure.status === "recovering"
                        ? "restarting"
                        : "active"}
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
                  {failure.nodeType === "database" &&
                  failure.kind === "crash" &&
                  replicaCount === 0 ? (
                    <p className="mt-1 text-sm text-muted">
                      Promotion needs at least one read replica —
                      the Database panel has the replica count.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
