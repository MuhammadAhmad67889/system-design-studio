/*
 * PlaygroundControls: every control on the page, all wired to the
 * store. Playback (play/pause, step, reset, speed), the scenario
 * picker, three sliders and two toggles. Nothing here is decorative:
 * each input calls a store action.
 */

import { Pause, Play, RotateCcw, Square, StepForward } from "lucide-react";
import { SCENARIOS, type ScenarioId } from "@/lib/playground";
import { usePlaygroundStore } from "@/store/playground-store";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";

const SPEEDS = [0.5, 1, 2, 3];

const sliderClass =
  "w-full accent-[var(--accent)]";
export function PlaygroundControls() {
  const playing = usePlaygroundStore((state) => state.playing);
  const stopped = usePlaygroundStore((state) => state.stopped);
  const stoppedReason = usePlaygroundStore((state) => state.stoppedReason);
  const maxDurationSec = usePlaygroundStore((state) => state.maxDurationSec);
  const speed = usePlaygroundStore((state) => state.speed);
  const scenario = usePlaygroundStore((state) => state.scenario);
  const params = usePlaygroundStore((state) => state.params);
  const play = usePlaygroundStore((state) => state.play);
  const pause = usePlaygroundStore((state) => state.pause);
  const stop = usePlaygroundStore((state) => state.stop);
  const setMaxDurationSec = usePlaygroundStore((state) => state.setMaxDurationSec);
  const step = usePlaygroundStore((state) => state.step);
  const setSpeed = usePlaygroundStore((state) => state.setSpeed);
  const setScenario = usePlaygroundStore((state) => state.setScenario);
  const setParam = usePlaygroundStore((state) => state.setParam);
  const reset = usePlaygroundStore((state) => state.reset);

  const activeScenario =
    SCENARIOS.find((item) => item.id === scenario) ?? SCENARIOS[0];

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Controls</h2>

      {/* Playback */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          onClick={playing ? pause : play}
          aria-label={playing ? "Pause simulation" : "Play simulation"}
          disabled={stopped}
        >
          {playing ? (
            <>
              <Pause className="h-4 w-4" aria-hidden /> Pause
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden /> Play
            </>
          )}
        </Button>
        <Button variant="secondary" onClick={step} disabled={stopped}>
          <StepForward className="h-4 w-4" aria-hidden /> Step
        </Button>
        <Button variant="secondary" onClick={stop} disabled={stopped}>
          <Square className="h-4 w-4" aria-hidden /> Stop
        </Button>
        <Button variant="secondary" onClick={reset}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Reset
        </Button>
        <label className="inline-flex items-center gap-2 text-sm">
          <span className="font-display text-xs font-bold">Speed</span>
          <Select
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
            aria-label="Playback speed"
            className="w-auto bg-bg px-2 py-1.5"
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </Select>
        </label>
      </div>
      <p className="mt-2 text-sm text-muted">
        Step advances the simulation one small tick while paused. Stop
        ends the run and freezes the state — the history keeps the
        full record, and only Reset starts a new run. Reset returns
        to the start of the current scenario.
      </p>
      {stopped && stoppedReason ? (
        <p className="mt-2 text-sm font-bold" role="status">
          Run stopped: {stoppedReason}
        </p>
      ) : null}

      {/* Maximum run length */}
      <div className="mt-5">
        <label
          htmlFor="playground-max-duration"
          className="font-display text-xs font-bold"
        >
          Maximum run length: {maxDurationSec}s
        </label>
        <input
          id="playground-max-duration"
          type="range"
          min={30}
          max={600}
          step={30}
          value={maxDurationSec}
          onChange={(event) => setMaxDurationSec(Number(event.target.value))}
          className={`mt-1 ${sliderClass}`}
        />
        <p className="text-xs text-muted">
          The run stops by itself when it reaches this length, and the
          timeline says so.
        </p>
      </div>

      {/* Scenario */}
      <div className="mt-5">
        <label
          htmlFor="playground-scenario"
          className="font-display text-xs font-bold"
        >
          Scenario
        </label>
        <Select
          id="playground-scenario"
          value={scenario}
          onChange={(event) =>
            setScenario(event.target.value as ScenarioId)
          }
          className="mt-1 bg-bg px-2 py-1.5"
        >
          {SCENARIOS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-sm text-muted">
          {activeScenario.description}
        </p>
      </div>

      {/* Sliders */}
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div>
          <label
            htmlFor="playground-offered-rps"
            className="font-display text-xs font-bold"
          >
            Offered load: {params.offeredRps} req/s
          </label>
          <input
            id="playground-offered-rps"
            type="range"
            min={10}
            max={2000}
            step={10}
            value={params.offeredRps}
            onChange={(event) =>
              setParam("offeredRps", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Requests arriving per second.
          </p>
        </div>
        <div>
          <label
            htmlFor="playground-server-count"
            className="font-display text-xs font-bold"
          >
            Servers: {params.serverCount}
          </label>
          <input
            id="playground-server-count"
            type="range"
            min={1}
            max={10}
            step={1}
            value={params.serverCount}
            onChange={(event) =>
              setParam("serverCount", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            App servers sharing the load.
          </p>
        </div>
        <div>
          <label
            htmlFor="playground-cache-hit-rate"
            className="font-display text-xs font-bold"
          >
            Cache hit rate: {Math.round(params.cacheHitRate * 100)}%
          </label>
          <input
            id="playground-cache-hit-rate"
            type="range"
            min={0}
            max={0.95}
            step={0.05}
            value={params.cacheHitRate}
            onChange={(event) =>
              setParam("cacheHitRate", Number(event.target.value))
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Share of reads for the most popular keys. The cache
            panel shows the hit rate the cache actually measures.
          </p>
        </div>
      </div>

      {/* Toggles */}
      <div className="mt-5 flex flex-wrap gap-4">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={params.autoscalingEnabled}
            onChange={(event) =>
              setParam("autoscalingEnabled", event.target.checked)
            }
            className="h-5 w-5 accent-[var(--accent)]"
          />
          <span className="font-display text-xs font-bold">
            Autoscaling on
          </span>
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={params.injectDbFailure}
            onChange={(event) =>
              setParam("injectDbFailure", event.target.checked)
            }
            className="h-5 w-5 accent-[var(--accent)]"
          />
          <span className="font-display text-xs font-bold">
            Inject database failure
          </span>
        </label>
      </div>
      <p className="mt-2 text-sm text-muted">
        Changing a slider or toggle mid-run keeps the current state;
        only future ticks use the new value.
      </p>
    </Card>
  );
}
