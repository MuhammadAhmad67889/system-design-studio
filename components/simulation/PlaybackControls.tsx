"use client";

/*
 * PlaybackControls: the transport buttons for a simulation.
 * One row of icon buttons with text labels for screen readers.
 * Previous and Next disable at the ends of the lesson.
 */

import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface PlaybackControlsProps {
  playing: boolean;
  isFirstStep: boolean;
  isLastStep: boolean;
  isFullscreen: boolean;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFullscreen: () => void;
}

export function PlaybackControls({
  playing,
  isFirstStep,
  isLastStep,
  isFullscreen,
  onPlay,
  onPause,
  onRestart,
  onPrev,
  onNext,
  onFullscreen,
}: PlaybackControlsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Simulation playback"
    >
      <Button
        size="icon"
        variant="secondary"
        onClick={playing ? onPause : onPlay}
        aria-label={playing ? "Pause simulation" : "Play simulation"}
        className="border-line bg-surface"
      >
        {playing ? (
          <Pause size={18} aria-hidden="true" />
        ) : (
          <Play size={18} aria-hidden="true" />
        )}
      </Button>
      <Button
        size="icon"
        variant="secondary"
        onClick={onRestart}
        aria-label="Restart simulation"
        className="border-line bg-surface"
      >
        <RotateCcw size={18} aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="secondary"
        onClick={onPrev}
        disabled={isFirstStep}
        aria-label="Previous step"
        className="border-line bg-surface"
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="secondary"
        onClick={onNext}
        disabled={isLastStep}
        aria-label="Next step"
        className="border-line bg-surface"
      >
        <ChevronRight size={18} aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="secondary"
        onClick={onFullscreen}
        aria-label={isFullscreen ? "Exit fullscreen" : "View fullscreen"}
        className="border-line bg-surface"
      >
        {isFullscreen ? (
          <Minimize size={18} aria-hidden="true" />
        ) : (
          <Maximize size={18} aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}
