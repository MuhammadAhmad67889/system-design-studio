/*
 * QueuePanel: the queue's consumers, processing delay, retries,
 * dead-letter queue, and backpressure — all read from the
 * engine's queue state. More consumers drain a backlog faster;
 * the processing delay adds to end-to-end latency; a failed item
 * is retried up to the retry limit and then lands in the
 * dead-letter queue, whose entries are listed below for
 * inspection; backpressure slows arrivals while the queue is
 * near full.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { queueConfigFromNode } from "@/lib/engine/queue";

const sliderClass = "w-full accent-[var(--accent)]";

export function QueuePanel() {
  const topology = usePlaygroundStore((state) => state.topology);
  const queue = usePlaygroundStore((state) => state.engine.queue);
  const queueDetail = usePlaygroundStore(
    (state) => state.nodeRuntimes.find((node) => node.id === "queue")?.queueDetail,
  );
  const queueDepth = usePlaygroundStore((state) => state.modelState.queueDepth);
  const setNodeConfig = usePlaygroundStore((state) => state.setNodeConfig);

  const node = topology.nodes.find((item) => item.id === "queue");
  const config = queueConfigFromNode(node?.config ?? {});
  const dlqShown = queue.dlqEntries.slice(-10).reverse();

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Queue</h2>
      <p className="mt-1 text-sm text-muted">
        Depth {Math.round(queueDepth)} · {config.consumerCount} consumers ·{" "}
        {queue.retriesTotal} retries · {queue.dlqTotal} dead-lettered ·{" "}
        {queue.shedTotal > 0 ? `${Math.round(queue.shedTotal)} shed by backpressure` : "no backpressure shed yet"}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="queue-consumers"
            className="font-display text-xs font-bold"
          >
            Consumers: {config.consumerCount}
          </label>
          <input
            id="queue-consumers"
            type="range"
            min={1}
            max={32}
            step={1}
            value={config.consumerCount}
            onChange={(event) =>
              setNodeConfig("queue", {
                consumerCount: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label
            htmlFor="queue-delay"
            className="font-display text-xs font-bold"
          >
            Processing delay: {config.processingDelayMs} ms
          </label>
          <input
            id="queue-delay"
            type="range"
            min={0}
            max={500}
            step={10}
            value={config.processingDelayMs}
            onChange={(event) =>
              setNodeConfig("queue", {
                processingDelayMs: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label
            htmlFor="queue-retries"
            className="font-display text-xs font-bold"
          >
            Retry limit: {config.retryLimit}
          </label>
          <input
            id="queue-retries"
            type="range"
            min={0}
            max={5}
            step={1}
            value={config.retryLimit}
            onChange={(event) =>
              setNodeConfig("queue", { retryLimit: Number(event.target.value) })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
        <div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.backpressureEnabled}
              onChange={(event) =>
                setNodeConfig("queue", {
                  backpressureEnabled: event.target.checked,
                })
              }
              className="h-5 w-5 accent-[var(--accent)]"
            />
            <span className="font-display text-xs font-bold">
              Backpressure on
            </span>
          </label>
          <label
            htmlFor="queue-threshold"
            className="mt-2 block font-display text-xs font-bold"
          >
            Threshold: {Math.round(config.backpressureThreshold * 100)}% full
          </label>
          <input
            id="queue-threshold"
            type="range"
            min={0.5}
            max={0.95}
            step={0.05}
            value={config.backpressureThreshold}
            disabled={!config.backpressureEnabled}
            onChange={(event) =>
              setNodeConfig("queue", {
                backpressureThreshold: Number(event.target.value),
              })
            }
            className={`mt-1 ${sliderClass}`}
          />
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        Items fail when they waited past the timeout; a failed item
        retries, then moves to the dead-letter queue.
      </p>

      <div className="mt-4 border-t border-line pt-3">
        <p className="font-display text-xs font-bold">
          Dead-letter queue ({queue.dlqTotal})
        </p>
        {queue.dlqEntries.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            Empty — nothing has exhausted its retries yet.
          </p>
        ) : (
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm">
            {dlqShown.map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-2">
                <span className="font-mono text-xs">{entry.id}</span>
                <span className="font-mono text-xs text-muted">{entry.key}</span>
                <span className="text-muted">
                  {entry.attempts} attempts · t={entry.failedAtSec.toFixed(1)}s
                </span>
              </li>
            ))}
          </ul>
        )}
        {queueDetail && queueDetail.backpressureActive ? (
          <p className="mt-2 text-sm text-muted">
            Backpressure is active: arrivals are being slowed.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
