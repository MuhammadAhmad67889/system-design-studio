"use client";

/*
 * ChaosComparison: before vs during vs after for one experiment,
 * read from the recorded snapshots — never a static table. The
 * baseline is the average of the run before the experiment
 * started, labelled with its time. The "after" column stays empty
 * while the experiment still runs, because there is no "after" yet.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import {
  chaosTypeDef,
  compareExperimentWindows,
  type ChaosExperiment,
  type WindowAverages,
} from "@/lib/engine/chaos";

function formatValue(value: number | null, format: (n: number) => string): string {
  return value === null ? "—" : format(value);
}

function deltaText(
  before: number | null,
  during: number | null,
  // Formats the change itself, unit included — the cell formatter already
  // carries the unit, so appending one here would print it twice ("+53 ms ms").
  formatDelta: (n: number) => string,
): string {
  if (before === null || during === null) return "—";
  const change = during - before;
  const sign = change > 0 ? "+" : "";
  return `${sign}${formatDelta(change)}`;
}

export function ChaosComparison({
  experiment,
}: {
  experiment: ChaosExperiment | null;
}) {
  const simHistory = usePlaygroundStore((state) => state.simHistory);
  const topology = usePlaygroundStore((state) => state.topology);

  if (experiment === null) {
    return (
      <Card className="p-4">
        <h2 className="font-display text-base font-bold">
          Before / after comparison
        </h2>
        <p className="mt-1 text-sm text-muted">
          No experiment yet. Start one above and the comparison
          fills in from the recorded run.
        </p>
      </Card>
    );
  }

  const comparison = compareExperimentWindows(simHistory, experiment);
  const def = chaosTypeDef(experiment.type);
  const baseline = experiment.baseline;
  const nodeIds = Object.keys(baseline.perNodeLoad);
  const nodeLabel = (nodeId: string) =>
    topology.nodes.find((node) => node.id === nodeId)?.label ?? nodeId;

  const row = (
    label: string,
    pick: (window: WindowAverages | null) => number | null,
    format: (n: number) => string,
    // Defaults to the cell formatter: the change carries the same unit.
    formatDelta: (n: number) => string = format,
  ) => (
    <tr className="border-t border-line">
      <th scope="row" className="py-2 pr-2 text-left font-normal">
        {label}
      </th>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatValue(pick(comparison.before), format)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatValue(pick(comparison.during), format)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatValue(pick(comparison.after), format)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {deltaText(
          pick(comparison.before),
          pick(comparison.during),
          formatDelta,
        )}
      </td>
    </tr>
  );

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">
        Before / after comparison
      </h2>
      <p className="mt-1 text-sm text-muted">
        {def?.label ?? experiment.type} on {experiment.targetLabel} —{" "}
        baseline t={experiment.baselineTimeSec.toFixed(1)}s
        {baseline.sampleCount > 0
          ? `, averaged over ${baseline.sampleCount} recorded second${baseline.sampleCount === 1 ? "" : "s"} before the experiment started`
          : ", taken at the moment the experiment started"}
        . “During” covers t={experiment.startedAtSec.toFixed(1)}s to{" "}
        {experiment.endedAtSec !== null
          ? `t=${experiment.endedAtSec.toFixed(1)}s`
          : "now"}
        .
      </p>
      {comparison.during === null ? (
        <p className="mt-3 text-sm" role="status">
          The run has not recorded a second of the experiment yet —
          let it run a little longer.
        </p>
      ) : null}
      {comparison.after === null && experiment.status !== "running" ? (
        <p className="mt-3 text-sm" role="status">
          The “after” column fills in once the run continues past the
          experiment&apos;s end.
        </p>
      ) : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left">
              <th scope="col" className="py-2 pr-2 font-display text-xs font-bold">
                Metric
              </th>
              <th scope="col" className="px-2 py-2 text-right font-display text-xs font-bold">
                Before
              </th>
              <th scope="col" className="px-2 py-2 text-right font-display text-xs font-bold">
                During
              </th>
              <th scope="col" className="px-2 py-2 text-right font-display text-xs font-bold">
                After
              </th>
              <th scope="col" className="px-2 py-2 text-right font-display text-xs font-bold">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {row(
              "Error rate",
              (window) => (window === null ? null : window.errorRate * 100),
              (n) => `${n.toFixed(1)}%`,
              // A percentage-point change, not a percent of a percent.
              (n) => `${n.toFixed(1)} points`,
            )}
            {row(
              "Latency",
              (window) => (window === null ? null : window.latencyMs),
              (n) => `${Math.round(n)} ms`,
            )}
            {row(
              "Throughput",
              (window) => (window === null ? null : window.throughputRps),
              (n) => `${Math.round(n)} req/s`,
            )}
            {row(
              "Queue depth",
              (window) => (window === null ? null : window.queueDepth),
              (n) => `${Math.round(n)} waiting`,
            )}
            {nodeIds.map((nodeId) =>
              row(
                `${nodeLabel(nodeId)} load`,
                (window) =>
                  window === null ? null : (window.perNodeLoad[nodeId] ?? 0),
                (n) => `${Math.round(n)} req/s`,
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        Averages come from the snapshots the run recorded, one per
        simulated second. “Change” is during minus before.
      </p>
    </Card>
  );
}
