"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Check } from "lucide-react";
import { chapters } from "@/lib/content";
import { useProgressStore } from "@/store/progress-store";
import { chapterColorClass } from "@/lib/chapter-colors";

interface ChapterTreeProps {
  /** Highlighted lesson, if the tree is shown beside a lesson. */
  activeLessonId?: string;
  /** Called after a lesson link is tapped (drawers close themselves). */
  onNavigate?: () => void;
  /**
   * "open" lists every chapter expanded (lesson pages, sidebar);
   * "collapsible" wraps each chapter in a <details> (mobile drawer).
   */
  variant?: "open" | "collapsible";
}

/*
 * The course tree, in one place. The lesson sidebar, the app
 * sidebar's Learn section and the mobile drawer all render this
 * component, so chapter order, progress counts and the completed
 * marks can never drift apart.
 */
export function ChapterTree({
  activeLessonId,
  onNavigate,
  variant = "open",
}: ChapterTreeProps) {
  const pathname = usePathname();
  const completedLessonIds = useProgressStore(
    (state) => state.completedLessonIds,
  );

  return (
    <div className="space-y-4">
      {chapters.map((chapter) => {
        const doneInChapter = chapter.lessons.filter((lesson) =>
          completedLessonIds.includes(lesson.id),
        ).length;

        const heading = (
          <>
            <span
              className={`h-3 w-3 shrink-0 rounded-sm border border-line ${chapterColorClass[chapter.color]}`}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate">
              {chapter.number}. {chapter.title}
            </span>
            <span className="font-mono text-xs font-normal text-muted">
              {doneInChapter}/{chapter.lessons.length}
            </span>
          </>
        );

        const lessonList = (
          <ul className="mt-1.5 space-y-0.5">
            {chapter.lessons.map((lesson) => {
              const done = completedLessonIds.includes(lesson.id);
              const active =
                lesson.id === activeLessonId ||
                pathname === `/learn/${lesson.id}`;
              return (
                <li key={lesson.id}>
                  <Link
                    href={`/learn/${lesson.id}`}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                      active
                        ? "bg-leaf font-bold text-ink"
                        : "text-muted hover:bg-surface hover:text-ink"
                    }`}
                  >
                    {done ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-healthy"
                        aria-label="Completed"
                      />
                    ) : (
                      <BookOpen
                        className="h-4 w-4 shrink-0"
                        aria-hidden
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {lesson.number}. {lesson.title}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        );

        if (variant === "collapsible") {
          return (
            <details key={chapter.id} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 font-display text-sm font-bold text-ink hover:bg-raised">
                {heading}
              </summary>
              <div className="pb-1 pl-8">{lessonList}</div>
            </details>
          );
        }

        return (
          <div key={chapter.id}>
            <p className="flex items-center gap-2 px-1 font-display text-xs font-bold text-muted">
              {heading}
            </p>
            {lessonList}
          </div>
        );
      })}
    </div>
  );
}
