/*
 * EventTimeline: the event log from the store, newest last.
 * Every entry is derived from a real change in the model state,
 * so the list only ever shows what actually happened. The store
 * keeps the newest 200 entries; the full record lives in the
 * history archive, so a long run cannot grow this list without
 * limit.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";

function formatTime(timeSec: number): string {
  return `t=${timeSec.toFixed(1)}s`;
}

export function EventTimeline() {
  const events = usePlaygroundStore((state) => state.events);

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Event timeline</h2>
      {events.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          Nothing has happened yet. Press Play or Step and events will
          appear here.
        </p>
      ) : (
        <ul
          className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm"
          aria-live="polite"
        >
          {events.map((entry) => (
            <li key={entry.id} className="flex gap-2">
              <span className="shrink-0 font-mono text-xs text-muted">
                {formatTime(entry.timeSec)}
              </span>
              <span>{entry.message}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
