/*
 * NetworkPanel: the links between components, and partitions.
 * Latency and loss come from the topology's own edges — the same
 * numbers the engine applies to traffic. Partitioning a link
 * stops traffic on it for real (the engine blocks the segment),
 * and healing it lets traffic flow again; both transitions appear
 * in the event timeline.
 */

import { useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { activePartitions } from "@/lib/engine/network";

export function NetworkPanel() {
  const topology = usePlaygroundStore((state) => state.topology);
  const partitions = usePlaygroundStore((state) => state.engine.partitions);
  const timeSec = usePlaygroundStore((state) => state.modelState.timeSec);
  const partitionLink = usePlaygroundStore((state) => state.partitionLink);
  const healLink = usePlaygroundStore((state) => state.healLink);
  const [selectedEdgeId, setSelectedEdgeId] = useState(
    topology.edges[0]?.id ?? "",
  );

  const active = activePartitions(partitions, timeSec);
  const isPartitioned = (edgeId: string) =>
    active.some((partition) => partition.edgeId === edgeId);
  const selectedPartitioned = isPartitioned(selectedEdgeId);

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Network links</h2>
      <p className="mt-1 text-sm text-muted">
        Latency and loss are the topology&apos;s own per-link numbers.
        A partition stops traffic on that link until it is healed.
      </p>

      <ul className="mt-3 space-y-1 text-sm">
        {topology.edges.map((edge) => (
          <li key={edge.id} className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">
              {edge.from} → {edge.to}
            </span>
            <span className="text-muted">
              {edge.label} · {edge.latencyMs} ms ·{" "}
              {Math.round(edge.lossRate * 100)}% loss
            </span>
            <span
              className={
                isPartitioned(edge.id)
                  ? "font-display text-xs font-bold text-danger"
                  : "text-xs text-muted"
              }
            >
              {isPartitioned(edge.id) ? "Partitioned" : "Open"}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Link</span>
          <Select
            value={selectedEdgeId}
            onChange={(event) => setSelectedEdgeId(event.target.value)}
            aria-label="Link to partition"
            className="bg-bg px-2 py-1.5"
          >
            {topology.edges.map((edge) => (
              <option key={edge.id} value={edge.id}>
                {edge.from} → {edge.to}
              </option>
            ))}
          </Select>
        </label>
        <Button
          variant="secondary"
          onClick={() => partitionLink(selectedEdgeId)}
          disabled={selectedPartitioned || selectedEdgeId === ""}
        >
          Partition link
        </Button>
        <Button
          variant="secondary"
          onClick={() => healLink(selectedEdgeId)}
          disabled={!selectedPartitioned}
        >
          Heal link
        </Button>
      </div>
    </Card>
  );
}
