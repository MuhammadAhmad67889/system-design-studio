/*
 * HistoryPanel: the recorded run, for replay and export. The
 * scrubber moves through the snapshots the run recorded — the
 * page shows the recorded state at that time, re-derived from the
 * snapshot, not a re-simulation. Export downloads the real
 * recorded history (snapshots and events) as JSON.
 */

import { usePlaygroundStore } from "@/store/playground-store";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export function HistoryPanel() {
  const simHistory = usePlaygroundStore((state) => state.simHistory);
  const scrub = usePlaygroundStore((state) => state.scrub);
  const liveTimeSec = usePlaygroundStore((state) => state.modelState.timeSec);
  const scenario = usePlaygroundStore((state) => state.scenario);
  const scrubTo = usePlaygroundStore((state) => state.scrubTo);
  const returnToLive = usePlaygroundStore((state) => state.returnToLive);
  const exportHistory = usePlaygroundStore((state) => state.exportHistory);

  const maxTimeSec = Math.max(
    0,
    ...simHistory.snapshots.map((snapshot) => snapshot.timeSec),
  );
  const shownTimeSec = scrub ? scrub.timeSec : liveTimeSec;

  const download = () => {
    const json = exportHistory();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sds-simulation-history-${scenario}-${Math.round(maxTimeSec)}s.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-4">
      <h2 className="font-display text-base font-bold">Simulation history</h2>
      <p className="mt-1 text-sm text-muted">
        {simHistory.snapshots.length} snapshots · {simHistory.events.length}{" "}
        recorded events · {scrub ? "viewing a recorded moment" : "live"}.
        Snapshots are kept for up to 300 simulated seconds and events
        for up to 10000 entries.
      </p>
      {simHistory.droppedSnapshots > 0 || simHistory.droppedEvents > 0 ? (
        <p className="mt-1 text-sm" role="status">
          History limit reached: the oldest{" "}
          {simHistory.droppedSnapshots} snapshots and{" "}
          {simHistory.droppedEvents} events were dropped to stay within
          the cap (300 snapshots, 10000 events). The record below
          starts from the oldest entry still kept.
        </p>
      ) : null}

      <div className="mt-3">
        <label
          htmlFor="history-scrubber"
          className="font-display text-xs font-bold"
        >
          Replay: t={shownTimeSec.toFixed(1)}s
          {scrub ? " (recorded)" : " (live)"}
        </label>
        <input
          id="history-scrubber"
          type="range"
          min={0}
          max={maxTimeSec}
          step={0.25}
          value={shownTimeSec}
          onChange={(event) => scrubTo(Number(event.target.value))}
          className="mt-1 w-full accent-[var(--accent)]"
          aria-label="Replay the recorded run"
        />
        <p className="text-xs text-muted">
          Drag back to see the recorded state at that time. The
          diagram and metrics above switch to the recording.
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {scrub ? (
          <Button variant="secondary" onClick={returnToLive}>
            Return to live
          </Button>
        ) : null}
        <Button variant="secondary" onClick={download}>
          Export history (JSON)
        </Button>
      </div>
    </Card>
  );
}
