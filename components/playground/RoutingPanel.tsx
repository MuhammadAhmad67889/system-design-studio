/*
 * RoutingPanel: which server in the pool the load balancer sends
 * requests to. The strategy picker changes real routing — the
 * per-server bars below come from the engine's measured per-server
 * work — and the last line names the edge and server the most
 * recent batch took.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import {
  ROUTER_STRATEGIES,
  routerStrategyLabel,
} from "@/lib/engine/router";

export function RoutingPanel() {
  const router = usePlaygroundStore((state) => state.engine.router);
  const setRouterStrategy = usePlaygroundStore(
    (state) => state.setRouterStrategy,
  );

  const perServerServed = router.perServerServedTotal;
  const servedTotal = perServerServed.reduce((sum, value) => sum + value, 0);
  const maxShare =
    servedTotal > 0 ? Math.max(...perServerServed.map((value) => value / servedTotal)) : 0;

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Request router</h2>
      <div className="mt-3">
        <label
          htmlFor="router-strategy"
          className="font-display text-xs font-bold"
        >
          Routing strategy
        </label>
        <Select
          id="router-strategy"
          value={router.strategy}
          onChange={(event) =>
            setRouterStrategy(
              event.target.value as typeof router.strategy,
            )
          }
          className="mt-1 bg-bg px-2 py-1.5"
        >
          {ROUTER_STRATEGIES.map((strategy) => (
            <option key={strategy} value={strategy}>
              {routerStrategyLabel(strategy)}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-sm text-muted">
          Round-robin cycles the servers; least-connections picks the
          least busy; hash pins each request key to one server, so a
          skewed key set piles load onto a few servers.
        </p>
      </div>

      <div className="mt-4">
        <p className="font-display text-xs font-bold">Load per server</p>
        {perServerServed.length === 0 || servedTotal <= 0 ? (
          <p className="mt-1 text-sm text-muted">
            No servers serving yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {perServerServed.map((served, index) => {
              const share = served / servedTotal;
              return (
                <li key={index} className="flex items-center gap-2 text-sm">
                  <span className="w-16 shrink-0">Server {index + 1}</span>
                  <span
                    className="h-3 rounded-sm bg-[var(--accent)]"
                    style={{
                      width: `${maxShare > 0 ? Math.max(2, (share / maxShare) * 100) : 0}%`,
                    }}
                    aria-hidden
                  />
                  <span className="shrink-0 font-mono text-xs text-muted">
                    {Math.round(share * 100)}% · {Math.round(served)} served
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">
          Shares are cumulative over this run, so they settle as the
          run goes on.
        </p>
        <p className="mt-2 text-sm text-muted">
          {router.lastServerIndex >= 0
            ? `Last batch: server ${router.lastServerIndex + 1} via ${router.lastEdgeId ?? "the pool edge"} (${routerStrategyLabel(router.strategy)}).`
            : "No batch routed yet."}
        </p>
      </div>
    </Card>
  );
}
