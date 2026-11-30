/*
 * DatabasePanel: the read/write split, replicas, replication lag,
 * connection limit, and sharding — all read from the engine's
 * database state. Reads go to the replicas in turn and writes to
 * the primary; the lag is a real delay before a replica shows a
 * fresh write, which the read-your-write test below measures;
 * the connection limit queues excess operations and rejects
 * them when the queue is full; shards split keys by hash, so a
 * hot key skews one shard.
 */

import type { ReactNode } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { databaseConfigFromNode } from "@/lib/engine/database";

const sliderClass = "w-full accent-[var(--accent)]";

function loadBars(label: string, loads: number[]): ReactNode {
  const max = Math.max(1, ...loads);
  return (
    <div className="mt-2">
      <p className="font-display text-xs font-bold">{label}</p>
      {loads.length === 0 ? (
        <p className="mt-1 text-sm text-muted">None.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {loads.map((load, index) => (
            <li key={index} className="flex items-center gap-2 text-sm">
              <span className="w-20 shrink-0">
                {label === "Replica load" ? `Replica ${index + 1}` : `Shard ${index + 1}`}
              </span>
              <span
                className="h-3 rounded-sm bg-[var(--accent)]"
                style={{ width: `${Math.max(2, (load / max) * 100)}%` }}
                aria-hidden
              />
              <span className="shrink-0 font-mono text-xs text-muted">
                {Math.round(load)} req/s
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DatabasePanel() {
  const topology = usePlaygroundStore((state) => state.topology);
  const db = usePlaygroundStore((state) => state.engine.db);
  const dbDetail = usePlaygroundStore(
    (state) => state.nodeRuntimes.find((node) => node.id === "db")?.dbDetail,
  );
  const timeSec = usePlaygroundStore((state) => state.modelState.timeSec);
  const replicationLagMs = usePlaygroundStore(
    (state) => state.modelState.replicationLagMs,
  );
  const rywTest = usePlaygroundStore((state) => state.rywTest);
  const setNodeConfig = usePlaygroundStore((state) => state.setNodeConfig);
  const writeTestKey = usePlaygroundStore((state) => state.writeTestKey);
  const readTestKey = usePlaygroundStore((state) => state.readTestKey);

  const node = topology.nodes.find((item) => item.id === "db");
  const config = databaseConfigFromNode(node?.config ?? {});
  const lagRemainingMs =
    rywTest && rywTest.result === "stale"
      ? Math.max(
          0,
          Math.round(
            (rywTest.writtenAtSec + replicationLagMs / 1000 - timeSec) * 1000,
          ),
        )
      : 0;

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Database</h2>
      <p className="mt-1 text-sm text-muted">
        Primary {Math.round(dbDetail?.primaryLoadRps ?? 0)} req/s ·{" "}
        {db.readsTotal} reads · {db.writesTotal} writes ·{" "}
        {db.connectionQueue.length} waiting for a connection ·{" "}
        {db.rejectedTotal} rejected · {db.staleReads} stale reads
      </p>
      {dbDetail?.primaryReplica !== null && dbDetail?.primaryReplica !== undefined ? (
        <p className="mt-1 text-sm font-bold" role="status">
          Writes now go to replica {dbDetail.primaryReplica + 1} (promoted)
          — the original primary is no longer serving writes.
        </p>
      ) : null}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="db-replicas"
            className="font-display text-xs font-bold"
          >
            Read replicas
          </label>
          <Select
            id="db-replicas"
            value={config.replicaCount}
            onChange={(event) =>
              setNodeConfig("db", { replicaCount: Number(event.target.value) })
            }
            className="mt-1 bg-bg px-2 py-1.5"
          >
            {[0, 1, 2, 3, 4].map((count) => (
              <option key={count} value={count}>
                {count === 0 ? "0 (reads go to the primary)" : String(count)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label
            htmlFor="db-shards"
            className="font-display text-xs font-bold"
          >
            Shards
          </label>
          <Select
            id="db-shards"
            value={config.shardCount}
            onChange={(event) =>
              setNodeConfig("db", { shardCount: Number(event.target.value) })
            }
            className="mt-1 bg-bg px-2 py-1.5"
          >
            {[1, 2, 4, 8].map((count) => (
              <option key={count} value={count}>
                {count === 1 ? "1 (not sharded)" : String(count)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label
            htmlFor="db-lag"
            className="font-display text-xs font-bold"
          >
            Replication lag: {config.replicationLagMs} ms
          </label>
          <input
            id="db-lag"
            type="range"
            min={0}
            max={1000}
            step={50}
            value={config.replicationLagMs}
            onChange={(event) =>
              setNodeConfig("db", {
                replicationLagMs: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label
            htmlFor="db-connections"
            className="font-display text-xs font-bold"
          >
            Connection limit: {config.maxConnections}
          </label>
          <input
            id="db-connections"
            type="range"
            min={1}
            max={50}
            step={1}
            value={config.maxConnections}
            onChange={(event) =>
              setNodeConfig("db", {
                maxConnections: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
      </div>

      {loadBars("Replica load", dbDetail?.replicaLoadRps ?? [])}
      {loadBars("Shard load", dbDetail?.shardLoadRps ?? [])}
      <p className="mt-2 text-xs text-muted">
        Connections in use: {dbDetail?.connectionsInUse ?? 0}. A low
        limit queues operations — and rejects them when the queue
        fills.
      </p>

      <div className="mt-4 border-t border-line pt-3">
        <p className="font-display text-xs font-bold">Read-your-write test</p>
        <p className="mt-1 text-sm text-muted">
          Write a key to the primary, then read it from a replica:
          the read is stale while the lag has not passed.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={writeTestKey}>
            Write test key
          </Button>
          <Button
            variant="secondary"
            onClick={readTestKey}
            disabled={!rywTest}
          >
            Read test key
          </Button>
        </div>
        {rywTest ? (
          <p className="mt-2 text-sm">
            Key <span className="font-mono text-xs">{rywTest.key}</span>{" "}
            written at t={rywTest.writtenAtSec.toFixed(1)}s
            {rywTest.result === null
              ? " — read it back to check."
              : rywTest.result === "fresh"
                ? " — read back fresh: the replica has caught up."
                : ` — read back stale: the replica lags by about ${lagRemainingMs} ms.`}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
