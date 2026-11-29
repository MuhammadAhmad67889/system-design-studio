"use client";

/*
 * CaseStudyDiagram: one case study's architecture diagram, with the
 * same renderer as the lesson simulations. Play and pause move the
 * request particles; the view switch swaps the isometric slabs for
 * flat rectangles. Both controls are real buttons, and the caption
 * under the diagram carries the same information as text.
 */

import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { DiagramCanvas } from "@/components/simulation/DiagramCanvas";
import { Button } from "@/components/ui/Button";
import type { DiagramConfig } from "@/lib/types";

interface CaseStudyDiagramProps {
  diagram: DiagramConfig;
}

export function CaseStudyDiagram({ diagram }: CaseStudyDiagramProps) {
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<"iso" | "2d">("iso");

  return (
    <div>
      <DiagramCanvas diagram={diagram} playing={playing} view={view} />
      <div
        className="mt-3 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Diagram controls"
      >
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setPlaying((current) => !current)}
          aria-label={playing ? "Pause diagram" : "Play diagram"}
        >
          {playing ? (
            <Pause className="h-4 w-4" aria-hidden />
          ) : (
            <Play className="h-4 w-4" aria-hidden />
          )}
          {playing ? "Pause" : "Play"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setView((current) => (current === "iso" ? "2d" : "iso"))}
          aria-label={`Switch to ${view === "iso" ? "flat" : "isometric"} view`}
          aria-pressed={view === "2d"}
        >
          {view === "iso" ? "Flat view" : "Isometric view"}
        </Button>
      </div>
    </div>
  );
}
