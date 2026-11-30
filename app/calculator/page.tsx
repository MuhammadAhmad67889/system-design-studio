"use client";

/*
 * Back-of-the-envelope capacity calculator. Every keystroke recomputes
 * the outputs through `calculateCapacity` in lib/progress.ts, so the
 * numbers on screen are always the numbers for the inputs on screen.
 * Nothing here is a sizing recommendation — the notice below the results
 * says so in plain words.
 *
 * The field values live in the URL query string, so a link reproduces
 * the exact numbers on screen. The page reads the query once on load
 * and writes it back as values change. The query reader sits behind a
 * Suspense boundary so the page still prerenders statically.
 */

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { calculateCapacity } from "@/lib/progress";
import {
  buildCalculatorSearch,
  parseCalculatorParams,
  type CalculatorParamKey,
} from "@/lib/calculator-url";
import { extraTools, getExtraTool } from "@/lib/extra-calculators";
import {
  buildExtraToolSearch,
  calculatorToolTabs,
  parseExtraTool,
  parseExtraToolParams,
} from "@/lib/extra-calculator-url";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";

interface Field {
  key: CalculatorParamKey;
  label: string;
  hint: string;
  defaultValue: string;
}

const FIELDS: Field[] = [
  {
    key: "dailyActiveUsers",
    label: "Daily active users",
    hint: "People using the system each day",
    defaultValue: "1000000",
  },
  {
    key: "requestsPerUserPerDay",
    label: "Requests per user per day",
    hint: "Average requests one user makes in a day",
    defaultValue: "20",
  },
  {
    key: "peakMultiplier",
    label: "Peak multiplier",
    hint: "How much busier the busiest hour is than the average",
    defaultValue: "3",
  },
  {
    key: "avgPayloadKb",
    label: "Average payload (KB)",
    hint: "Average size of one request and response, in kilobytes",
    defaultValue: "2",
  },
  {
    key: "readWriteRatio",
    label: "Read/write ratio",
    hint: "Reads per 1 write. 9 means 9 reads for every 1 write",
    defaultValue: "9",
  },
  {
    key: "storagePerUserMb",
    label: "Storage per user (MB)",
    hint: "New data stored per user, in megabytes",
    defaultValue: "10",
  },
  {
    key: "retentionDays",
    label: "Retention (days)",
    hint: "How long data is kept before it can be deleted",
    defaultValue: "365",
  },
  {
    key: "serverCapacityRps",
    label: "Server capacity (RPS)",
    hint: "Requests per second one server can handle",
    defaultValue: "1000",
  },
];

/*
 * Two fields need a value above 0, not just 0 or above: a peak
 * multiplier of 0 means no peak traffic at all, and a server
 * capacity of 0 means a server that serves nothing. The math used
 * to silently treat both as 1; now the page flags them as errors
 * instead, the same way it flags any other invalid input.
 */
const MUST_BE_POSITIVE: ReadonlySet<CalculatorParamKey> = new Set([
  "peakMultiplier",
  "serverCapacityRps",
]);

/** Parse a field value: only non-negative numbers count, anything else is 0. */
function parseValue(raw: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function isValid(raw: string, key: CalculatorParamKey): boolean {
  if (raw.trim() === "") return false;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return false;
  if (MUST_BE_POSITIVE.has(key) && value <= 0) return false;
  return true;
}

function errorMessage(key: CalculatorParamKey): string {
  if (MUST_BE_POSITIVE.has(key)) return "Enter a number above 0.";
  return "Enter a number of 0 or above.";
}

function defaultValues(): Record<CalculatorParamKey, string> {
  const initial = {} as Record<CalculatorParamKey, string>;
  for (const field of FIELDS) initial[field.key] = field.defaultValue;
  return initial;
}

function formatWhole(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function formatDecimal(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function CapacityCalculator({
  searchParams,
}: {
  searchParams: ReturnType<typeof useSearchParams>;
}) {
  const router = useRouter();
  // Field values start from the URL query when a link carries them,
  // and from the example values otherwise. The lazy initializer runs
  // on the client, where searchParams holds the real query; during
  // static prerendering the Suspense boundary below renders the
  // fallback instead, so this never reads an empty prerender query.
  const [values, setValues] = useState<Record<CalculatorParamKey, string>>(
    () => ({ ...defaultValues(), ...parseCalculatorParams(searchParams) }),
  );

  // Keep the URL in step with the fields, so the address bar always
  // links to the numbers on screen. replace, not push: typing
  // should not fill the browser history with one entry per keystroke.
  useEffect(() => {
    router.replace(`/calculator?${buildCalculatorSearch(values)}`, {
      scroll: false,
    });
  }, [values, router]);

  const results = useMemo(
    () =>
      calculateCapacity({
        dailyActiveUsers: parseValue(values.dailyActiveUsers),
        requestsPerUserPerDay: parseValue(values.requestsPerUserPerDay),
        peakMultiplier: parseValue(values.peakMultiplier),
        avgPayloadKb: parseValue(values.avgPayloadKb),
        readWriteRatio: parseValue(values.readWriteRatio),
        storagePerUserMb: parseValue(values.storagePerUserMb),
        retentionDays: parseValue(values.retentionDays),
        serverCapacityRps: parseValue(values.serverCapacityRps),
      }),
    [values],
  );

  function updateField(key: CalculatorParamKey, raw: string) {
    setValues((current) => ({ ...current, [key]: raw }));
  }

  function resetDefaults() {
    setValues(defaultValues());
  }

  const outputs: {
    label: string;
    value: string;
    unit: string;
    formula: string;
  }[] = [
    {
      label: "Requests per day",
      value: formatWhole(results.requestsPerDay),
      unit: "requests",
      formula: "DAU × requests per user per day",
    },
    {
      label: "Average RPS",
      value: formatDecimal(results.avgRps),
      unit: "req/sec",
      formula: "requests per day ÷ 86,400 seconds",
    },
    {
      label: "Peak RPS",
      value: formatDecimal(results.peakRps),
      unit: "req/sec",
      formula: "average RPS × peak multiplier",
    },
    {
      label: "Bandwidth at peak",
      value: formatDecimal(results.bandwidthMbps),
      unit: "Mbps",
      formula: "peak RPS × payload KB × 1024 × 8 ÷ 1,000,000",
    },
    {
      label: "Storage needed",
      value: formatDecimal(results.storageGb),
      unit: "GB",
      formula: "DAU × storage per user MB × retention days ÷ 1024",
    },
    {
      label: "Read RPS at peak",
      value: formatDecimal(results.readRps),
      unit: "req/sec",
      formula: "peak RPS × ratio ÷ (ratio + 1)",
    },
    {
      label: "Write RPS at peak",
      value: formatDecimal(results.writeRps),
      unit: "req/sec",
      formula: "peak RPS × 1 ÷ (ratio + 1)",
    },
    {
      label: "Servers needed",
      value: formatWhole(results.serversNeeded),
      unit: "servers",
      formula: "peak RPS ÷ server capacity RPS, rounded up",
    },
    {
      label: "Requests in flight at peak",
      value: formatDecimal(results.requestsInFlightAtPeak),
      unit: "requests",
      formula: "Little's Law: L = λW, peak RPS × service time",
    },
    {
      label: "Time in system at peak",
      value: formatDecimal(results.timeInSystemMs),
      unit: "ms",
      formula: "Little's Law: W = L ÷ λ, with no queueing wait",
    },
    {
      label: "Utilization per server",
      value: formatDecimal(results.utilizationPerServer * 100),
      unit: "%",
      formula: "ρ = λ × S per server at peak",
    },
    {
      label: "Servers with one spare (N+1)",
      value: formatWhole(results.serversWithSpare),
      unit: "servers",
      formula: "servers needed + 1 spare",
    },
    {
      label: "Spare capacity with one spare",
      value: formatDecimal(results.headroomWithSpare * 100),
      unit: "%",
      formula: "1 − utilization per server with N+1 servers",
    },
  ];

  return (
    <>
      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="inputs-heading">
          <h2 id="inputs-heading" className="text-xl font-bold">
            Your numbers
          </h2>
          <div className="mt-4 space-y-5">
            {FIELDS.map((field) => {
              const valid = isValid(values[field.key], field.key);
              return (
                <div key={field.key}>
                  <label
                    htmlFor={`input-${field.key}`}
                    className="block text-sm font-semibold"
                  >
                    {field.label}
                  </label>
                  <p className="mt-0.5 text-xs text-muted">{field.hint}</p>
                  <Input
                    id={`input-${field.key}`}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={values[field.key]}
                    onChange={(event) =>
                      updateField(field.key, event.target.value)
                    }
                    aria-invalid={!valid}
                    aria-describedby={valid ? undefined : `error-${field.key}`}
                    className="mt-1.5 font-mono"
                  />
                  {!valid && (
                    <p
                      id={`error-${field.key}`}
                      className="mt-1 text-xs font-medium text-danger"
                    >
                      {errorMessage(field.key)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <Button variant="secondary" onClick={resetDefaults} className="mt-6">
            Reset to example values
          </Button>
        </section>

        <section aria-labelledby="results-heading">
          <h2 id="results-heading" className="text-xl font-bold">
            Results
          </h2>
          <dl className="mt-4 space-y-3">
            {outputs.map((output) => (
              <div
                key={output.label}
                className="rounded-lg border border-line bg-surface p-4"
              >
                <dt className="text-sm font-semibold">{output.label}</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold">
                  {output.value}{" "}
                  <span className="text-sm font-normal text-muted">
                    {output.unit}
                  </span>
                </dd>
                <dd className="mt-1 font-mono text-xs text-muted">
                  {output.formula}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 rounded-lg border border-amber bg-amber/25 p-4 text-sm leading-relaxed">
            <strong>
              These are estimates, not infrastructure requirements.
            </strong>{" "}
            Real traffic is uneven, payloads vary, and one server&apos;s
            capacity depends on what the code actually does. The time in
            system assumes no queueing wait, so real latency is higher once
            a queue forms. Use these numbers to sanity-check a design, then
            measure the real system before buying or provisioning anything.
          </p>
        </section>
      </div>
    </>
  );
}

/*
 * One of the six Phase 6 tools. The shape is the same as the
 * capacity calculator: fields on the left, computed outputs with
 * their formulas on the right, and the values in the URL query so a
 * link reproduces the numbers. The tool definition (fields, math,
 * formulas) lives in lib/extra-calculators.ts; this component only
 * renders it.
 */
function ExtraToolCalculator({
  toolId,
  searchParams,
}: {
  toolId: string;
  searchParams: ReturnType<typeof useSearchParams>;
}) {
  const router = useRouter();
  const tool = getExtraTool(toolId) ?? extraTools[0];
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const field of tool.fields) initial[field.key] = field.defaultValue;
    return { ...initial, ...parseExtraToolParams(searchParams, tool.id) };
  });

  // Keep the URL in step with the fields, as the capacity tool does.
  useEffect(() => {
    router.replace(`/calculator?${buildExtraToolSearch(tool.id, values)}`, {
      scroll: false,
    });
  }, [values, router, tool.id]);

  const results = useMemo(() => {
    const numbers: Record<string, number> = {};
    for (const field of tool.fields) {
      numbers[field.key] = parseValue(values[field.key] ?? field.defaultValue);
    }
    return tool.compute(numbers);
  }, [values, tool]);

  function updateField(key: string, raw: string) {
    setValues((current) => ({ ...current, [key]: raw }));
  }

  function resetDefaults() {
    const initial: Record<string, string> = {};
    for (const field of tool.fields) initial[field.key] = field.defaultValue;
    setValues(initial);
  }

  function fieldIsValid(key: string): boolean {
    const field = tool.fields.find((item) => item.key === key);
    const raw = values[key] ?? "";
    if (raw.trim() === "") return false;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return false;
    if (field?.mustBePositive && value <= 0) return false;
    return true;
  }

  return (
    <div className="mt-10 grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="inputs-heading">
        <h2 id="inputs-heading" className="text-xl font-bold">
          Your numbers
        </h2>
        <div className="mt-4 space-y-5">
          {tool.fields.map((field) => {
            const valid = fieldIsValid(field.key);
            return (
              <div key={field.key}>
                <label
                  htmlFor={`input-${field.key}`}
                  className="block text-sm font-semibold"
                >
                  {field.label}
                </label>
                <p className="mt-0.5 text-xs text-muted">{field.hint}</p>
                <Input
                  id={`input-${field.key}`}
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={values[field.key]}
                  onChange={(event) =>
                    updateField(field.key, event.target.value)
                  }
                  aria-invalid={!valid}
                  aria-describedby={valid ? undefined : `error-${field.key}`}
                  className="mt-1.5 font-mono"
                />
                {!valid && (
                  <p
                    id={`error-${field.key}`}
                    className="mt-1 text-xs font-medium text-danger"
                  >
                    {field.mustBePositive
                      ? "Enter a number above 0."
                      : "Enter a number of 0 or above."}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <Button variant="secondary" onClick={resetDefaults} className="mt-6">
          Reset to example values
        </Button>
      </section>

      <section aria-labelledby="results-heading">
        <h2 id="results-heading" className="text-xl font-bold">
          Results
        </h2>
        <dl className="mt-4 space-y-3">
          {results.map((output) => (
            <div
              key={output.label}
              className="rounded-lg border border-line bg-surface p-4"
            >
              <dt className="text-sm font-semibold">{output.label}</dt>
              <dd className="mt-1 font-mono text-2xl font-semibold">
                {output.value.toLocaleString("en-US", {
                  maximumFractionDigits: output.decimals,
                })}{" "}
                <span className="text-sm font-normal text-muted">
                  {output.unit}
                </span>
              </dd>
              <dd className="mt-1 font-mono text-xs text-muted">
                {output.formula}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 rounded-lg border border-amber bg-amber/25 p-4 text-sm leading-relaxed">
          <strong>These are estimates, not infrastructure requirements.</strong>{" "}
          Real traffic is uneven and real systems vary. Use these numbers
          to sanity-check a design, then measure the real system before
          buying or provisioning anything.
        </p>
      </section>
    </div>
  );
}

function CalculatorContent() {
  const searchParams = useSearchParams();
  const tool = parseExtraTool(searchParams);
  const activeTool = tool === "capacity" ? null : getExtraTool(tool);
  const title =
    tool === "capacity" ? "Capacity Calculator" : (activeTool?.title ?? "");
  const intro =
    tool === "capacity"
      ? "Plug in rough numbers for a system and see the scale it implies: requests per second, bandwidth, storage, and how many servers that pace would need, plus what Little's Law says about requests in flight and how much headroom one spare server buys. Results update as you type, and the address bar always links to the numbers on screen."
      : (activeTool?.intro ?? "");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <nav
        aria-label="Sections"
        className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm"
      >
        <Link
          href="/"
          className="text-muted underline-offset-4 hover:underline"
        >
          Home
        </Link>
        <Link
          href="/cheatsheets"
          className="text-muted underline-offset-4 hover:underline"
        >
          Cheatsheets
        </Link>
        <Link
          href="/case-studies"
          className="text-muted underline-offset-4 hover:underline"
        >
          Case Studies
        </Link>
        <Link
          href="/calculator"
          aria-current="page"
          className="font-semibold underline underline-offset-4"
        >
          Calculator
        </Link>
      </nav>

      <p className="font-display text-sm text-muted">
        Back-of-the-envelope math
      </p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-muted">{intro}</p>

      <nav
        aria-label="Calculator tools"
        className="mt-6 flex flex-wrap gap-2"
      >
        {calculatorToolTabs().map((tab) => {
          const active = tab.id === tool;
          const href =
            tab.id === "capacity"
              ? "/calculator"
              : `/calculator?tool=${tab.id}`;
          return (
            <Link
              key={tab.id}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`rounded-lg border-[1.5px] px-3 py-2 text-sm font-bold ${
                active
                  ? "border-ink bg-leaf"
                  : "border-line bg-surface hover:border-ink"
              }`}
            >
              {tab.title}
            </Link>
          );
        })}
        <Link
          href="/calculator/cost"
          className="rounded-lg border-[1.5px] border-line bg-surface px-3 py-2 text-sm font-bold hover:border-ink"
        >
          Cloud cost
        </Link>
      </nav>

      {tool === "capacity" ? (
        <CapacityCalculator key="capacity" searchParams={searchParams} />
      ) : (
        <ExtraToolCalculator
          key={tool}
          toolId={tool}
          searchParams={searchParams}
        />
      )}
    </div>
  );
}

export default function CalculatorPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
          <p className="text-muted">Loading calculator…</p>
        </div>
      }
    >
      <CalculatorContent />
    </Suspense>
  );
}
