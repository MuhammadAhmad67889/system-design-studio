/*
 * TrafficControls: the load shape the run generates. The profile
 * picker changes the load curve (the scenario's failure script
 * still applies); the seed makes the random profile replayable;
 * the read ratio, request size, and concurrent users shape the
 * requests themselves. Every input writes to the store, and the
 * engine picks the new values up on the next tick.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import {
  REQUESTS_PER_USER_PER_SEC,
  TRAFFIC_PROFILE_KINDS,
  trafficProfileLabel,
} from "@/lib/engine/traffic";

const sliderClass = "w-full accent-[var(--accent)]";

export function TrafficControls() {
  const profile = usePlaygroundStore((state) => state.engine.profile);
  const setTrafficProfile = usePlaygroundStore((state) => state.setTrafficProfile);

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Traffic generator</h2>
      <p className="mt-1 text-sm text-muted">
        The load shape this run generates. The scenario still decides
        what fails; the profile decides how much traffic arrives.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="traffic-profile"
            className="font-display text-xs font-bold"
          >
            Load profile
          </label>
          <Select
            id="traffic-profile"
            value={profile.kind}
            onChange={(event) =>
              setTrafficProfile({
                kind: event.target.value as typeof profile.kind,
              })
            }
            className="mt-1 bg-bg px-2 py-1.5"
          >
            {TRAFFIC_PROFILE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {trafficProfileLabel(kind)}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-muted">
            Spike peaks at four times the base rate from 10s to 30s;
            burst peaks briefly every few seconds.
          </p>
        </div>
        <div>
          <label
            htmlFor="traffic-seed"
            className="font-display text-xs font-bold"
          >
            Random seed
          </label>
          <input
            id="traffic-seed"
            type="number"
            min={1}
            step={1}
            value={profile.seed}
            onChange={(event) =>
              setTrafficProfile({ seed: Number(event.target.value) || 1 })
            }
            className="mt-1 w-full rounded-md border border-border bg-bg px-2 py-1.5 text-sm"
          />
          <p className="mt-1 text-xs text-muted">
            Same seed and profile, same random trace.
          </p>
        </div>
        <div>
          <label
            htmlFor="traffic-read-ratio"
            className="font-display text-xs font-bold"
          >
            Reads: {Math.round(profile.readRatio * 100)}% (writes:{" "}
            {Math.round((1 - profile.readRatio) * 100)}%)
          </label>
          <input
            id="traffic-read-ratio"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={profile.readRatio}
            onChange={(event) =>
              setTrafficProfile({ readRatio: Number(event.target.value) })
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Writes always reach the database; reads use the cache.
          </p>
        </div>
        <div>
          <label
            htmlFor="traffic-request-size"
            className="font-display text-xs font-bold"
          >
            Request size: {profile.requestSizeKb} KB
          </label>
          <input
            id="traffic-request-size"
            type="range"
            min={1}
            max={64}
            step={1}
            value={profile.requestSizeKb}
            onChange={(event) =>
              setTrafficProfile({ requestSizeKb: Number(event.target.value) })
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Bigger requests carry more bytes per second.
          </p>
        </div>
        <div>
          <label
            htmlFor="traffic-users"
            className="font-display text-xs font-bold"
          >
            Concurrent users: {profile.concurrentUsers}
          </label>
          <input
            id="traffic-users"
            type="range"
            min={10}
            max={2000}
            step={10}
            value={profile.concurrentUsers}
            onChange={(event) =>
              setTrafficProfile({
                concurrentUsers: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
          <p className="text-xs text-muted">
            Each user makes about {REQUESTS_PER_USER_PER_SEC} request per
            second, so users set the base load.
          </p>
        </div>
      </div>
    </Card>
  );
}
