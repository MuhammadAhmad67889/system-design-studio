/*
 * AutoscalingPanel: every autoscaling setting, and the live state
 * it acts on. Each control changes the policy for real: a lower
 * scale-out threshold scales out sooner, a longer cooldown delays
 * the next scale event, the min/max bound the server count, and
 * the scale-up delay holds a new server back until it has
 * elapsed — the pending server shows below with its countdown.
 * The defaults are the original policy (scale out after 10s
 * above 0.8, scale in after 30s below 0.3, 30s cooldown).
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { deriveMetrics } from "@/lib/playground";

const sliderClass = "w-full accent-[var(--accent)]";

export function AutoscalingPanel() {
  const params = usePlaygroundStore((state) => state.params);
  const modelState = usePlaygroundStore((state) => state.modelState);
  const setParam = usePlaygroundStore((state) => state.setParam);
  const metrics = deriveMetrics(modelState, params);

  const minAboveMax = params.autoscaleMinServers > params.autoscaleMaxServers;
  const cooldownRemainingSec = Math.max(
    0,
    params.autoscaleCooldownSec - modelState.timeSinceScaleSec,
  );

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Autoscaling</h2>
      <p className="mt-1 text-sm text-muted">
        Utilization {Math.round(metrics.utilization * 100)}% · above the
        scale-out line for {modelState.timeAboveThresholdSec.toFixed(1)}s ·
        below the scale-in line for{" "}
        {modelState.timeBelowThresholdSec.toFixed(1)}s ·{" "}
        {cooldownRemainingSec > 0
          ? `cooldown ends in ${cooldownRemainingSec.toFixed(1)}s`
          : "cooldown clear"}
        {modelState.pendingServerCount > 0
          ? ` · ${modelState.pendingServerCount} server starting, ready in ${modelState.pendingServerReadyInSec.toFixed(1)}s`
          : ""}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="autoscale-out-threshold"
            className="font-display text-xs font-bold"
          >
            Scale-out threshold: {Math.round(params.scaleOutThreshold * 100)}%
          </label>
          <input
            id="autoscale-out-threshold"
            type="range"
            min={0.5}
            max={0.95}
            step={0.05}
            value={params.scaleOutThreshold}
            onChange={(event) =>
              setParam("scaleOutThreshold", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Scale out when utilization stays above this.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-out-sustain"
            className="font-display text-xs font-bold"
          >
            Scale-out sustain: {params.scaleOutSustainSec}s
          </label>
          <input
            id="autoscale-out-sustain"
            type="range"
            min={1}
            max={30}
            step={1}
            value={params.scaleOutSustainSec}
            onChange={(event) =>
              setParam("scaleOutSustainSec", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            How long utilization must stay above the line.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-in-threshold"
            className="font-display text-xs font-bold"
          >
            Scale-in threshold: {Math.round(params.scaleInThreshold * 100)}%
          </label>
          <input
            id="autoscale-in-threshold"
            type="range"
            min={0.05}
            max={0.5}
            step={0.05}
            value={params.scaleInThreshold}
            onChange={(event) =>
              setParam("scaleInThreshold", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Scale in when utilization stays below this.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-in-sustain"
            className="font-display text-xs font-bold"
          >
            Scale-in sustain: {params.scaleInSustainSec}s
          </label>
          <input
            id="autoscale-in-sustain"
            type="range"
            min={5}
            max={60}
            step={5}
            value={params.scaleInSustainSec}
            onChange={(event) =>
              setParam("scaleInSustainSec", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            How long utilization must stay below the line.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-cooldown"
            className="font-display text-xs font-bold"
          >
            Cooldown: {params.autoscaleCooldownSec}s
          </label>
          <input
            id="autoscale-cooldown"
            type="range"
            min={0}
            max={120}
            step={5}
            value={params.autoscaleCooldownSec}
            onChange={(event) =>
              setParam("autoscaleCooldownSec", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Wait after one scale event before the next.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-delay"
            className="font-display text-xs font-bold"
          >
            Scale-up delay: {params.scaleUpDelaySec}s
          </label>
          <input
            id="autoscale-delay"
            type="range"
            min={0}
            max={30}
            step={1}
            value={params.scaleUpDelaySec}
            onChange={(event) =>
              setParam("scaleUpDelaySec", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            A new server only serves after this delay.
          </p>
        </div>
        <div>
          <label
            htmlFor="autoscale-min"
            className="font-display text-xs font-bold"
          >
            Minimum servers: {params.autoscaleMinServers}
          </label>
          <input
            id="autoscale-min"
            type="range"
            min={0}
            max={5}
            step={1}
            value={params.autoscaleMinServers}
            onChange={(event) =>
              setParam("autoscaleMinServers", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label
            htmlFor="autoscale-max"
            className="font-display text-xs font-bold"
          >
            Maximum servers: {params.autoscaleMaxServers}
          </label>
          <input
            id="autoscale-max"
            type="range"
            min={1}
            max={10}
            step={1}
            value={params.autoscaleMaxServers}
            onChange={(event) =>
              setParam("autoscaleMaxServers", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
      </div>
      {minAboveMax ? (
        <p className="mt-3 text-sm text-danger">
          The minimum ({params.autoscaleMinServers}) is above the
          maximum ({params.autoscaleMaxServers}), so autoscaling
          cannot change the server count.
        </p>
      ) : null}
      {!params.autoscalingEnabled ? (
        <p className="mt-3 text-sm text-muted">
          Autoscaling is off — turn it on in Controls for these
          settings to take effect.
        </p>
      ) : null}
    </Card>
  );
}
