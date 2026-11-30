"use client";

import { percentComplete } from "@/lib/progress";
import { useProgressStore } from "@/store/progress-store";
import { TOTAL_LESSONS } from "@/lib/content";
import { ProgressBar } from "@/components/ui/ProgressBar";

interface LessonProgressCardProps {
  className?: string;
}

/*
 * The overall progress summary shown beside every lesson on
 * desktop: how many of the 40 lessons are done, as a count and a
 * bar. The chapter tree itself is NOT here — the app sidebar
 * already shows the same shared ChapterTree (with per-lesson
 * checkmarks and per-chapter counts) beside every lesson, so a
 * second tree here was a duplicate. This card is the one piece of
 * progress display the sidebar tree does not carry.
 */
export function LessonProgressCard({
  className = "",
}: LessonProgressCardProps) {
  const completedLessonIds = useProgressStore(
    (state) => state.completedLessonIds,
  );
  const completedCount = completedLessonIds.length;

  return (
    <aside
      className={`w-full shrink-0 lg:w-[280px] ${className}`}
      aria-label="Your progress"
    >
      <div className="lg:sticky lg:top-20">
        <div className="rounded-lg border-[1.5px] border-line bg-surface p-4">
          <p className="font-display text-xs font-bold text-muted">
            Your progress
          </p>
          <p className="mt-1 font-mono text-sm">
            {completedCount} of {TOTAL_LESSONS} lessons
          </p>
          <div className="mt-2">
            <ProgressBar
              value={percentComplete(completedCount, TOTAL_LESSONS)}
              label="Overall lesson progress"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
