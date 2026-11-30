/*
 * CachePanel: the cache's real entries and the controls that
 * change them. The hit rate shown here is measured from the
 * engine's lookups — hits over all lookups in the recent
 * window — not the configured rate. The eviction policy, TTL,
 * and capacity change what the cache holds; failing the cache
 * sends every read to the database; invalidation drops entries
 * by key prefix and warm-up fills the hot keys before traffic
 * arrives.
 */

import { useState } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import {
  EVICTION_POLICIES,
  cacheConfigFromNode,
  evictionPolicyLabel,
} from "@/lib/engine/cache";

const sliderClass = "w-full accent-[var(--accent)]";

export function CachePanel() {
  const topology = usePlaygroundStore((state) => state.topology);
  const cache = usePlaygroundStore((state) => state.engine.cache);
  const hitRate = usePlaygroundStore((state) => state.modelState.cacheHitRate);
  const setNodeConfig = usePlaygroundStore((state) => state.setNodeConfig);
  const invalidateCache = usePlaygroundStore((state) => state.invalidateCache);
  const warmCache = usePlaygroundStore((state) => state.warmCache);
  const [prefix, setPrefix] = useState("all");

  const node = topology.nodes.find((item) => item.id === "cache");
  const config = cacheConfigFromNode(node?.config ?? {});

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Cache</h2>
      <p className="mt-1 text-sm text-muted">
        Hit rate {Math.round(hitRate * 100)}% · {cache.hits} hits ·{" "}
        {cache.misses} misses · {cache.entries.length} entries ·{" "}
        {cache.evictions} evicted · {cache.invalidations} invalidated
      </p>

      <div className="mt-3">
        <label
          htmlFor="cache-eviction-policy"
          className="font-display text-xs font-bold"
        >
          Eviction policy
        </label>
        <Select
          id="cache-eviction-policy"
          value={config.evictionPolicy}
          onChange={(event) =>
            setNodeConfig("cache", { evictionPolicy: event.target.value })
          }
          className="mt-1 bg-bg px-2 py-1.5"
        >
          {EVICTION_POLICIES.map((policy) => (
            <option key={policy} value={policy}>
              {evictionPolicyLabel(policy)}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="cache-capacity"
            className="font-display text-xs font-bold"
          >
            Capacity: {config.capacity} entries
          </label>
          <input
            id="cache-capacity"
            type="range"
            min={1}
            max={200}
            step={1}
            value={config.capacity}
            onChange={(event) =>
              setNodeConfig("cache", { capacity: Number(event.target.value) })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label
            htmlFor="cache-ttl"
            className="font-display text-xs font-bold"
          >
            TTL: {config.ttlSec}s
          </label>
          <input
            id="cache-ttl"
            type="range"
            min={0}
            max={300}
            step={5}
            value={config.ttlSec}
            onChange={(event) =>
              setNodeConfig("cache", { ttlSec: Number(event.target.value) })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        A small cache cannot hold the hot keys, so the hit rate
        falls; a zero TTL expires entries at once.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="inline-flex flex-col gap-1">
          <span className="font-display text-xs font-bold">Invalidate</span>
          <Select
            value={prefix}
            onChange={(event) => setPrefix(event.target.value)}
            aria-label="Key prefix to invalidate"
            className="bg-bg px-2 py-1.5"
          >
            <option value="all">All entries</option>
            <option value="hot-">Hot keys (hot-)</option>
            <option value="cold-">Cold keys (cold-)</option>
          </Select>
        </label>
        <Button variant="secondary" onClick={() => invalidateCache(prefix)}>
          Invalidate
        </Button>
        <Button variant="secondary" onClick={warmCache}>
          Warm cache
        </Button>
      </div>

      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={config.failed}
          onChange={(event) =>
            setNodeConfig("cache", { failed: event.target.checked })
          }
          className="h-5 w-5 accent-[var(--accent)]"
        />
        <span className="font-display text-xs font-bold">
          Simulate cache failure
        </span>
      </label>
      <p className="mt-1 text-xs text-muted">
        While the cache is failed every read misses and goes to the
        database.
      </p>
    </Card>
  );
}
