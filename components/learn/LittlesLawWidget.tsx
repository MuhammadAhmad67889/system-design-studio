/*
 * LittlesLawWidget: try Little's Law hands-on. Two sliders set the
 * arrival rate and the time in system, and the widget shows how many
 * requests are inside the system on average — L = λW, the same math
 * the lesson and the playground use. It renders on the Latency &
 * Throughput lesson (l2) only. Defaults match the lesson's worked
 * example: 8 requests a second, 0.25 seconds inside, 2 in the system.
 */

import { useState } from "react";
import { littlesLaw } from "@/lib/progress";
import { Card } from "@/components/ui/Card";

const DEFAULT_ARRIVAL_RATE = 8;
const DEFAULT_TIME_IN_SYSTEM = 0.25;
const MAX_ARRIVAL_RATE = 20;
const MAX_TIME_IN_SYSTEM = 2;

/** Two decimals at most, without trailing zeros: 2, 0.25, 1.5. */
function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function LittlesLawWidget() {
  const [arrivalRate, setArrivalRate] = useState(DEFAULT_ARRIVAL_RATE);
  const [timeInSystem, setTimeInSystem] = useState(DEFAULT_TIME_IN_SYSTEM);
  const inSystem = littlesLaw(arrivalRate, timeInSystem);

  return (
    <Card className="p-5">
      <h3 className="font-bold">Try it: Little&apos;s Law</h3>
      <p className="mt-1 font-mono text-sm">L = λW</p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Move the sliders and watch how many requests sit inside the system
        on average. Little&apos;s Law holds for any stable system, as long
        as arrivals and departures balance over time.
      </p>

      <div className="mt-5 space-y-5">
        <div>
          <label htmlFor="littles-law-rate" className="block text-sm font-semibold">
            Arrival rate (λ): {formatNumber(arrivalRate)} requests per second
          </label>
          <input
            id="littles-law-rate"
            type="range"
            min={0}
            max={MAX_ARRIVAL_RATE}
            step={1}
            value={arrivalRate}
            onChange={(event) => setArrivalRate(Number(event.target.value))}
            className="mt-2 w-full"
          />
        </div>

        <div>
          <label htmlFor="littles-law-time" className="block text-sm font-semibold">
            Time in system (W): {formatNumber(timeInSystem)} seconds
          </label>
          <input
            id="littles-law-time"
            type="range"
            min={0}
            max={MAX_TIME_IN_SYSTEM}
            step={0.05}
            value={timeInSystem}
            onChange={(event) => setTimeInSystem(Number(event.target.value))}
            className="mt-2 w-full"
          />
        </div>
      </div>

      <p aria-live="polite" className="mt-5 rounded-md border border-line bg-bg p-4 text-sm leading-relaxed">
        <strong>
          L = {formatNumber(arrivalRate)} × {formatNumber(timeInSystem)} ={" "}
          {formatNumber(inSystem)} requests
        </strong>{" "}
        in the system on average.
      </p>
    </Card>
  );
}
