/*
 * The Playground's shared view of the run: live or scrubbed.
 *
 * The Playground page, the observability view, and the tracing
 * view all read the same derived state from the store — the
 * metrics (live, or re-derived from the recorded snapshot while
 * scrubbing), the state and node runtimes the diagram draws, the
 * adapter's view model, and the latency percentiles from the
 * recorded latencies. One hook, so the three views can never
 * disagree about what the run did.
 */

import { useMemo } from "react";
import { deriveMetrics } from "@/lib/playground";
import { collectMetrics } from "@/lib/engine/metrics";
import { metricsAtSnapshot } from "@/lib/engine/history";
import {
  buildViewModel,
  buildViewModelFromSnapshot,
} from "@/lib/engine/adapter";
import { usePlaygroundStore } from "@/store/playground-store";

export function usePlaygroundViewModel() {
  const modelState = usePlaygroundStore((state) => state.modelState);
  const params = usePlaygroundStore((state) => state.params);
  const topology = usePlaygroundStore((state) => state.topology);
  const nodeRuntimes = usePlaygroundStore((state) => state.nodeRuntimes);
  const partitions = usePlaygroundStore((state) => state.engine.partitions);
  const failures = usePlaygroundStore((state) => state.engine.failures);
  const scrub = usePlaygroundStore((state) => state.scrub);
  const simHistory = usePlaygroundStore((state) => state.simHistory);

  const liveMetrics = useMemo(
    () => deriveMetrics(modelState, params),
    [modelState, params],
  );

  // When the learner scrubs back, the views show the recorded
  // moment: its state, its node runtimes, and its metrics
  // re-derived from the recorded state — not the live run.
  const metrics = scrub
    ? metricsAtSnapshot(simHistory, scrub.snapshot)
    : liveMetrics;
  const displayState = scrub ? scrub.snapshot.state : modelState;
  const displayNodes = scrub ? scrub.snapshot.nodes : nodeRuntimes;

  // The diagram reads one view model from the adapter: the live
  // run's engine state, or the recorded snapshot while scrubbing.
  // Both renderers (isometric and flat) draw from this one model.
  const viewModel = useMemo(
    () =>
      scrub
        ? buildViewModelFromSnapshot(scrub.snapshot, topology)
        : buildViewModel({
            topology,
            nodes: nodeRuntimes,
            state: modelState,
            metrics: liveMetrics,
            partitions,
            failures,
          }),
    [scrub, topology, nodeRuntimes, modelState, liveMetrics, partitions, failures],
  );

  // Latency percentiles come from the latencies recorded up to the
  // displayed time, so scrubbing re-derives them from the record.
  const extendedMetrics = useMemo(
    () =>
      collectMetrics(
        metrics,
        displayNodes,
        simHistory.snapshots
          .filter((snapshot) => snapshot.timeSec <= metrics.timeSec)
          .map((snapshot) => snapshot.metrics.latencyMs),
        displayState,
      ),
    [metrics, displayNodes, simHistory, displayState],
  );

  return {
    metrics,
    liveMetrics,
    displayState,
    displayNodes,
    viewModel,
    extendedMetrics,
    scrub,
    simHistory,
    topology,
  };
}
