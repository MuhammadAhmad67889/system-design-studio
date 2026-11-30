"use client";

/*
 * Cloud cost calculator (Phase 7).
 *
 * One architecture priced from the hand-maintained, dated,
 * illustrative dataset in lib/cost-pricing.ts, and two
 * architectures compared side by side. The demand side comes
 * from the capacity calculator's own math (`calculateCapacity`):
 * enter the same daily users and request figures, and the page
 * fills in the servers, storage, and transfer the demand needs.
 *
 * Every result is labelled illustrative. The dataset date and
 * its source basis are shown next to the numbers, and the page
 * never presents a result as a live vendor price.
 */

import { useMemo, useState } from "react";
import {
  COST_PROVIDERS,
  COST_SERVICE_LABELS,
  DEFAULT_COST_INPUTS,
  PRICING_DATASET_DATE,
  PRICING_DATASET_NOTE,
  calculateCost,
  compareCosts,
  type CostInputs,
  type CostService,
} from "@/lib/cost-pricing";
import { calculateCapacity, type CapacityInputs } from "@/lib/progress";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/FormControls";
import { COMPUTE_SIZES } from "@/lib/cost-pricing";

function money(value: number): string {
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

function numberField(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

const DEMAND_DEFAULTS: Record<keyof CapacityInputs, string> = {
  dailyActiveUsers: "1000000",
  requestsPerUserPerDay: "20",
  peakMultiplier: "3",
  avgPayloadKb: "2",
  readWriteRatio: "9",
  storagePerUserMb: "10",
  retentionDays: "365",
  serverCapacityRps: "1000",
};

type CostField = {
  key: keyof CostInputs;
  label: string;
  hint: string;
};

const COST_FIELDS: CostField[] = [
  { key: "computeInstances", label: "Compute instances", hint: "Servers running all month" },
  { key: "computeHoursPerMonth", label: "Compute hours per instance", hint: "730 is a full month" },
  { key: "storageGb", label: "Object storage (GB)", hint: "Stored data, in gigabytes" },
  { key: "dbInstances", label: "Database instances", hint: "Managed database servers" },
  { key: "dbStorageGb", label: "Database storage (GB)", hint: "Database data, in gigabytes" },
  { key: "transferGb", label: "Data transfer out (GB)", hint: "Traffic leaving the cloud, per month" },
  { key: "lbHours", label: "Load balancer hours", hint: "730 is a full month" },
  { key: "lbGb", label: "Load balancer data (GB)", hint: "Data processed by the load balancer" },
  { key: "serverlessRequestsM", label: "Serverless requests (millions)", hint: "Function invocations, in millions" },
  { key: "serverlessGbSeconds", label: "Serverless compute (GB-seconds)", hint: "Function memory times seconds" },
  { key: "cdnGb", label: "CDN egress (GB)", hint: "Data served from the CDN, per month" },
  { key: "requestsPerMonthM", label: "Requests served (millions)", hint: "Total requests in the month, for cost per million" },
];

function CostForm({
  title,
  inputs,
  onChange,
}: {
  title: string;
  inputs: CostInputs;
  onChange: (next: CostInputs) => void;
}) {
  const set = (key: keyof CostInputs, raw: string) => {
    onChange({ ...inputs, [key]: key === "providerId" || key === "computeSize" ? raw : numberField(raw) });
  };
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="text-lg font-bold">{title}</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold">Provider
          <Select className="mt-1 font-normal" value={inputs.providerId} onChange={(event) => set("providerId", event.target.value)}>
            {COST_PROVIDERS.map((provider) => (
              <option key={provider.id} value={provider.id}>{provider.name}</option>
            ))}
          </Select>
        </label>
        <label className="block text-sm font-bold">Compute size
          <Select className="mt-1 font-normal" value={inputs.computeSize} onChange={(event) => set("computeSize", event.target.value)}>
            {COMPUTE_SIZES.map((size) => (
              <option key={size.id} value={size.id}>{size.label}</option>
            ))}
          </Select>
        </label>
        {COST_FIELDS.map((field) => (
          <label key={field.key} className="block text-sm font-bold">{field.label}
            <Input className="mt-1 font-normal" inputMode="decimal" value={String(inputs[field.key])} onChange={(event) => set(field.key, event.target.value)} />
            <span className="mt-1 block text-xs font-normal text-muted">{field.hint}</span>
          </label>
        ))}
      </div>
    </Card>
  );
}

function Breakdown({ inputs, label }: { inputs: CostInputs; label: string }) {
  const result = useMemo(() => calculateCost(inputs), [inputs]);
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="text-lg font-bold">{label}</h3>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted">Monthly cost</dt>
          <dd className="text-2xl font-bold">{money(result.monthly)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Annual cost</dt>
          <dd className="text-2xl font-bold">{money(result.annual)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Cost per million requests</dt>
          <dd className="text-2xl font-bold">{result.costPerMillionRequests > 0 ? money(result.costPerMillionRequests) : "—"}</dd>
        </div>
      </dl>
      <h4 className="mt-6 text-sm font-bold">Cost by service</h4>
      <ul className="mt-3 space-y-2">
        {(Object.keys(result.byService) as CostService[]).map((service) => (
          <li key={service}>
            <div className="flex justify-between text-sm">
              <span>{COST_SERVICE_LABELS[service]}</span>
              <span><span className="font-bold">{money(result.byService[service])}</span> · {Math.round(result.distribution[service] * 100)}%</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-raised" role="img" aria-label={`${COST_SERVICE_LABELS[service]} is ${Math.round(result.distribution[service] * 100)} percent of the monthly cost`}>
              <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(result.distribution[service] * 100, result.byService[service] > 0 ? 1 : 0)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function CostCalculatorPage() {
  const [demand, setDemand] = useState<Record<keyof CapacityInputs, string>>(DEMAND_DEFAULTS);
  const [demandNote, setDemandNote] = useState("");
  const [first, setFirst] = useState<CostInputs>(DEFAULT_COST_INPUTS);
  const [second, setSecond] = useState<CostInputs>({ ...DEFAULT_COST_INPUTS, providerId: "gcp", computeInstances: 4 });
  const [compared, setCompared] = useState(false);

  const capacity = useMemo(() => {
    const values = Object.fromEntries(
      Object.entries(demand).map(([key, raw]) => [key, numberField(raw)]),
    ) as unknown as CapacityInputs;
    return calculateCapacity(values);
  }, [demand]);

  // Fill one side from the demand above. Both sides have a button so a
  // comparison can be like-for-like: filling only A against B's small
  // manual defaults makes the verdict meaningless.
  function fillFromDemand(side: "first" | "second") {
    // Transfer per month from the capacity math: peak bandwidth in
    // Mbps, averaged over the month at the average rate, in GB.
    const transferGb = (capacity.avgRps * numberField(demand.avgPayloadKb) * 1024 * 86400 * 30) / 1_000_000_000;
    const filled = {
      computeInstances: capacity.serversWithSpare,
      storageGb: Math.round(capacity.storageGb),
      transferGb: Math.round(transferGb),
      requestsPerMonthM: Math.round(capacity.requestsPerDay * 30) / 1_000_000,
    };
    if (side === "first") {
      setFirst((current) => ({ ...current, ...filled }));
    } else {
      setSecond((current) => ({ ...current, ...filled }));
    }
    setDemandNote(
      `Filled from the demand above (Architecture ${side === "first" ? "A" : "B"}): ${capacity.serversWithSpare} servers (peak ${Math.round(capacity.peakRps)} requests per second, one spare), ${Math.round(capacity.storageGb).toLocaleString("en-US")} GB storage, ${Math.round(transferGb).toLocaleString("en-US")} GB transfer, ${Math.round(capacity.requestsPerDay * 30 / 1_000_000)}M requests a month.`,
    );
  }

  const comparison = useMemo(
    () => (compared ? compareCosts(first, second) : null),
    [compared, first, second],
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <Badge tone="amber">Illustrative estimates — dataset {PRICING_DATASET_DATE}</Badge>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Cloud cost calculator</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          Price an architecture on three providers, then compare two architectures side by side. Monthly and annual
          cost, cost per million requests, and the cost by service — all from a hand-maintained dataset.
        </p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{PRICING_DATASET_NOTE}</p>
      </header>

      <section aria-label="Demand" className="mt-8">
        <h2 className="text-xl font-bold">Start from demand</h2>
        <p className="mt-1 text-sm text-muted">
          The same inputs as the capacity calculator. The page runs that math and fills in the servers, storage,
          transfer, and requests the demand needs.
        </p>
        <Card className="mt-4 p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["dailyActiveUsers", "Daily active users"],
                ["requestsPerUserPerDay", "Requests per user per day"],
                ["peakMultiplier", "Peak multiplier"],
                ["avgPayloadKb", "Average payload (KB)"],
                ["readWriteRatio", "Read/write ratio"],
                ["storagePerUserMb", "Storage per user (MB)"],
                ["retentionDays", "Retention (days)"],
                ["serverCapacityRps", "Server capacity (RPS)"],
              ] as [keyof CapacityInputs, string][]
            ).map(([key, label]) => (
              <label key={key} className="block text-sm font-bold">{label}
                <Input className="mt-1 font-normal" inputMode="decimal" value={demand[key]} onChange={(event) => setDemand({ ...demand, [key]: event.target.value })} />
              </label>
            ))}
          </div>
          <p className="mt-4 text-sm">
            Demand needs <span className="font-bold">{capacity.serversNeeded} servers</span> at peak
            ({Math.round(capacity.peakRps)} requests per second), <span className="font-bold">{capacity.serversWithSpare} with one spare</span>,{" "}
            <span className="font-bold">{Math.round(capacity.storageGb).toLocaleString("en-US")} GB</span> of storage.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => fillFromDemand("first")}>Fill architecture A from this demand</Button>
            <Button variant="secondary" onClick={() => fillFromDemand("second")}>Fill architecture B from this demand</Button>
          </div>
          {demandNote && <p className="mt-3 text-sm leading-relaxed" role="status">{demandNote}</p>}
        </Card>
      </section>

      <section aria-label="Architecture A" className="mt-8">
        <h2 className="text-xl font-bold">Architecture A</h2>
        <div className="mt-4"><CostForm title="Architecture A inputs" inputs={first} onChange={setFirst} /></div>
        <div className="mt-4"><Breakdown inputs={first} label="Architecture A cost" /></div>
      </section>

      <section aria-label="Compare two architectures" className="mt-10">
        <h2 className="text-xl font-bold">Compare two architectures</h2>
        <p className="mt-1 text-sm text-muted">
          Architecture B is priced the same way. The comparison also checks each side against the demand above:
          fewer instances than the demand needs is flagged, because a cheaper design that cannot carry the load is not cheaper.
        </p>
        <div className="mt-4"><CostForm title="Architecture B inputs" inputs={second} onChange={setSecond} /></div>
        <div className="mt-4"><Breakdown inputs={second} label="Architecture B cost" /></div>
        <div className="mt-4">
          <Button onClick={() => setCompared(true)}>Compare A and B</Button>
        </div>
        {comparison && (
          <Card className="mt-4 p-5 sm:p-6">
            <h3 className="text-lg font-bold">Comparison</h3>
            <p className="mt-2 text-sm leading-relaxed sm:text-base">
              {comparison.cheaper === "equal"
                ? `Both architectures cost the same: ${money(comparison.first.monthly)} a month.`
                : comparison.cheaper === "first"
                  ? `Architecture A is cheaper by ${money(comparison.monthlyDifference)} a month (${money(comparison.annualDifference)} a year).`
                  : `Architecture B is cheaper by ${money(comparison.monthlyDifference)} a month (${money(comparison.annualDifference)} a year).`}
            </p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">A monthly / annual</dt>
                <dd className="font-bold">{money(comparison.first.monthly)} / {money(comparison.first.annual)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">B monthly / annual</dt>
                <dd className="font-bold">{money(comparison.second.monthly)} / {money(comparison.second.annual)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-sm leading-relaxed">
              Against the demand above ({capacity.serversNeeded} servers needed at peak): Architecture A runs{" "}
              <span className="font-bold">{first.computeInstances} instances</span>{" "}
              {first.computeInstances < capacity.serversNeeded ? "— under-provisioned for the peak load." : "— enough to carry the peak load."}{" "}
              Architecture B runs <span className="font-bold">{second.computeInstances} instances</span>{" "}
              {second.computeInstances < capacity.serversNeeded ? "— under-provisioned for the peak load." : "— enough to carry the peak load."}
            </p>
            <p className="mt-2 text-sm text-muted">
              Estimated performance is the capacity math above, not a benchmark: cost and capacity are both estimates.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
