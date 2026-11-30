"use client";

/*
 * ChaosReport: one experiment's report, built from the recorded
 * run — initial architecture, injected failure, affected
 * components, requests impacted, error rate, latency change,
 * recovery time, recovery mechanisms, and lessons learned. The
 * lessons are sentences computed from the recorded numbers, not
 * canned text. Export downloads the real recorded experiment as
 * JSON: the report plus the snapshots and events it covers.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  buildExperimentReport,
  type ChaosExperiment,
} from "@/lib/engine/chaos";

function metricCell(value: number | null, format: (n: number) => string): string {
  return value === null ? "—" : format(value);
}

export function ChaosReport({
  experiment,
}: {
  experiment: ChaosExperiment;
}) {
  const simHistory = usePlaygroundStore((state) => state.simHistory);
  const topology = usePlaygroundStore((state) => state.topology);
  const exportExperimentReport = usePlaygroundStore(
    (state) => state.exportExperimentReport,
  );

  const report = buildExperimentReport(experiment, simHistory, topology);

  const download = () => {
    const json = exportExperimentReport(experiment.id);
    if (json === null) return;
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sds-chaos-experiment-${experiment.type}-${Math.round(experiment.startedAtSec)}s.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Experiment report</h2>
      <p className="mt-1 text-sm text-muted">
        {report.typeLabel} on {report.targetLabel} ({report.effectSummary})
        — started t={report.startedAtSec.toFixed(1)}s
        {report.endedAtSec !== null
          ? `, ended t=${report.endedAtSec.toFixed(1)}s`
          : ", still running"}
        .
      </p>

      <div className="mt-4">
        <h3 className="font-display text-xs font-bold">Initial architecture</h3>
        <p className="mt-1 text-sm text-muted">
          Scenario {report.initialArchitecture.scenario}, seed{" "}
          {report.initialArchitecture.seed}, offered{" "}
          {Math.round(report.initialArchitecture.offeredRps)} req/s,{" "}
          {report.initialArchitecture.serverCount} app server
          {report.initialArchitecture.serverCount === 1 ? "" : "s"},{" "}
          {report.initialArchitecture.replicaCount} database replica
          {report.initialArchitecture.replicaCount === 1 ? "" : "s"}.
        </p>
        <p className="mt-1 text-sm text-muted">
          Components:{" "}
          {report.initialArchitecture.nodes.map((node) => node.label).join(", ")}.
        </p>
      </div>

      <div className="mt-4">
        <h3 className="font-display text-xs font-bold">Injected failure</h3>
        <p className="mt-1 text-sm text-muted">
          {report.typeLabel} on {report.targetLabel}
          {report.durationSec !== null
            ? `, for ${report.durationSec}s`
            : ", until stopped"}
          . Affected components:{" "}
          {report.affectedComponents.length > 0
            ? report.affectedComponents.join(", ")
            : "none recorded"}
          .
        </p>
      </div>

      <div className="mt-4">
        <h3 className="font-display text-xs font-bold">What happened</h3>
        <dl className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Requests impacted</dt>
            <dd className="tabular-nums">{report.requestsImpacted}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Requests offered during</dt>
            <dd className="tabular-nums">{report.requestsOfferedDuring}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Error rate (before / during / after)</dt>
            <dd className="tabular-nums">
              {metricCell(report.errorRate.before, (n) => `${(n * 100).toFixed(1)}%`)}
              {" / "}
              {metricCell(report.errorRate.during, (n) => `${(n * 100).toFixed(1)}%`)}
              {" / "}
              {metricCell(report.errorRate.after, (n) => `${(n * 100).toFixed(1)}%`)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Latency (before / during / after)</dt>
            <dd className="tabular-nums">
              {metricCell(report.latency.before, (n) => `${Math.round(n)} ms`)}
              {" / "}
              {metricCell(report.latency.during, (n) => `${Math.round(n)} ms`)}
              {" / "}
              {metricCell(report.latency.after, (n) => `${Math.round(n)} ms`)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Throughput (before / during)</dt>
            <dd className="tabular-nums">
              {metricCell(report.throughput.before, (n) => `${Math.round(n)} req/s`)}
              {" / "}
              {metricCell(report.throughput.during, (n) => `${Math.round(n)} req/s`)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Recovery time</dt>
            <dd className="tabular-nums">
              {report.recoveryTimeSec === null
                ? "not recovered yet"
                : `${report.recoveryTimeSec.toFixed(1)}s${report.recoveredWhileActive ? " (while active)" : ""}`}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-4">
        <h3 className="font-display text-xs font-bold">Recovery</h3>
        <p className="mt-1 text-sm text-muted">{report.recoveryNote}</p>
        {report.recoveryMechanisms.length > 0 ? (
          <p className="mt-1 text-sm text-muted">
            Mechanisms activated: {report.recoveryMechanisms.join("; ")}.
          </p>
        ) : null}
      </div>

      <div className="mt-4">
        <h3 className="font-display text-xs font-bold">Lessons learned</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {report.lessons.map((lesson, index) => (
            <li key={index}>{lesson}</li>
          ))}
        </ul>
      </div>

      <div className="mt-4">
        <Button variant="secondary" onClick={download}>
          Export report (JSON)
        </Button>
      </div>
    </Card>
  );
}
