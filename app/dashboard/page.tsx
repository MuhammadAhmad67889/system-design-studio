"use client";

/*
 * Dashboard: the learner's home base. Every number comes from the
 * progress store or the saved Design Lab projects — nothing here is
 * invented. The store is still growing (activity and streak land
 * with the store update), so the page reads through
 * readProgressSnapshot, which fills honest defaults for fields that
 * are not stored yet.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  FlaskConical,
  FolderOpen,
  LayoutDashboard,
  PenTool,
  Play,
  Target,
  Wrench,
} from "lucide-react";
import { chapters, getAllLessons, quizQuestions, TOTAL_LESSONS } from "@/lib/content";
import type { DesignProject } from "@/lib/types";
import { allLabs, TOTAL_LABS } from "@/lib/labs";
import { nextLesson } from "@/lib/progress";
import { useProgressStore } from "@/store/progress-store";
import {
  activityHref,
  activityKindLabel,
  dashboardStats,
  formatActivityDate,
  formatProjectDate,
  quizBestPercent,
  quizBestSummaries,
  readProgressSnapshot,
  readSavedProjects,
  recentActivity,
  recommendedLessons,
  sortSavedProjects,
} from "@/lib/dashboard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { MetricCard } from "@/components/ui/MetricCard";
import { ProgressBar } from "@/components/ui/ProgressBar";

const RECENT_PROJECTS_LIMIT = 4;

export default function DashboardPage() {
  const progressState = useProgressStore();
  const snapshot = readProgressSnapshot(progressState);
  const stats = dashboardStats(snapshot, chapters, TOTAL_LESSONS, TOTAL_LABS);
  const completedSet = new Set(snapshot.completedLessonIds);
  const upcoming = nextLesson(chapters, completedSet);
  const summaries = quizBestSummaries(snapshot.quizBest, quizQuestions);
  const activity = recentActivity(snapshot.activity);
  const recommendations = recommendedLessons({
    chapters,
    completedIds: snapshot.completedLessonIds,
    bookmarkedIds: snapshot.bookmarkedLessonIds,
    quizBest: snapshot.quizBest,
    questions: quizQuestions,
  });
  // Saved projects live in localStorage, which does not exist during
  // the server render. Starting empty and loading after mount keeps
  // the first client render identical to the server HTML; the
  // projects appear once the effect below runs.
  const [projects, setProjects] = useState<DesignProject[]>([]);
  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML. This runs once by design,
    // so the cascading renders the rule below warns about do not apply.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjects(sortSavedProjects(readSavedProjects()));
  }, []);

  const allLessons = getAllLessons();
  const lessonsById = new Map(allLessons.map((lesson) => [lesson.id, lesson]));
  const completedLabs = allLabs.filter(
    (lab) => snapshot.labProgress[lab.id]?.completed,
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      {/* Welcome */}
      <header>
        <p className="flex items-center gap-2 font-display text-xs font-bold text-muted">
          <LayoutDashboard className="h-4 w-4" aria-hidden />
          Dashboard
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
          {stats.completedCount > 0 ? "Welcome back." : "Welcome."}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">
          {stats.completedCount === 0
            ? "Nothing finished yet. Start with lesson 1, or open the Design Lab and sketch a system."
            : `${stats.completedCount} of ${TOTAL_LESSONS} lessons done. Here is where you stand, and what to do next.`}
        </p>
      </header>

      {/* Quick launch */}
      <section aria-label="Quick launch" className="mt-8">
        <h2 className="text-xl font-bold">Quick launch</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link href="/design-lab" className="group">
            <Card className="h-full p-5">
              <PenTool className="h-5 w-5" aria-hidden />
              <h3 className="mt-3 text-lg font-bold group-hover:underline">
                Create architecture
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Sketch a system on the Design Lab canvas.
              </p>
            </Card>
          </Link>
          <Link href="/playground" className="group">
            <Card className="h-full p-5">
              <FlaskConical className="h-5 w-5" aria-hidden />
              <h3 className="mt-3 text-lg font-bold group-hover:underline">
                Open Playground
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Run the live simulation model and watch the metrics move.
              </p>
            </Card>
          </Link>
          <Link href="/playground" className="group">
            <Card className="h-full p-5">
              <Play className="h-5 w-5" aria-hidden />
              <h3 className="mt-3 text-lg font-bold group-hover:underline">
                Start simulation
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Pick a scenario — traffic spike, database failure, autoscaling —
                and see how the system reacts.
              </p>
            </Card>
          </Link>
          <Link
            href={upcoming ? `/learn/${upcoming.id}` : "/learn"}
            className="group"
          >
            <Card className="h-full p-5">
              <BookOpen className="h-5 w-5" aria-hidden />
              <h3 className="mt-3 text-lg font-bold group-hover:underline">
                Continue learning
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {upcoming
                  ? `Next up: Lesson ${upcoming.number} — ${upcoming.title}.`
                  : "All 40 lessons are done. Revisit any lesson from Learn."}
              </p>
            </Card>
          </Link>
          <Link href="/interview-arena" className="group">
            <Card className="h-full p-5">
              <Target className="h-5 w-5" aria-hidden />
              <h3 className="mt-3 text-lg font-bold group-hover:underline">
                Start interview challenge
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                The Interview Arena arrives in a later phase — see what is
                planned.
              </p>
            </Card>
          </Link>
        </div>
      </section>

      {/* Learning progress */}
      <section aria-label="Learning progress" className="mt-10">
        <h2 className="text-xl font-bold">Learning progress</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Card className="p-5 sm:p-6">
            <p className="font-display text-xs font-bold text-muted">
              Lessons completed
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold">
              {stats.completedCount}
              <span className="text-lg text-muted">
                {" "}
                / {TOTAL_LESSONS} lessons
              </span>
            </p>
            <div className="mt-3">
              <ProgressBar
                value={stats.percent}
                label="Overall lesson progress"
                showPercent
              />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4">
              <MetricCard
                label="Labs completed"
                value={`${stats.labsCompleted} / ${TOTAL_LABS}`}
              />
              <MetricCard
                label="Quiz topics attempted"
                value={String(summaries.length)}
              />
            </div>
            {stats.streak.current > 0 ? (
              <p className="mt-5 text-sm">
                <span className="font-display font-bold">
                  {stats.streak.current}-day streak
                </span>
                <span className="text-muted">
                  {" "}
                  · longest {stats.streak.longest} days
                </span>
              </p>
            ) : (
              <p className="mt-5 text-sm text-muted">
                No streak yet — complete a lesson to start one.
              </p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <p className="font-display text-xs font-bold text-muted">
              Progress by chapter
            </p>
            <ul className="mt-3 space-y-3">
              {stats.chapterProgress.map((chapter) => (
                <li key={chapter.chapterId}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-bold">
                      Chapter {chapter.number}: {chapter.title}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted">
                      {chapter.done} / {chapter.total}
                    </span>
                  </div>
                  <div className="mt-1">
                    <ProgressBar
                      value={chapter.percent}
                      label={`${chapter.title} progress`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Card className="p-5 sm:p-6">
            <p className="font-display text-xs font-bold text-muted">
              Quiz best scores
            </p>
            {summaries.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                No quiz attempts yet.{" "}
                <Link href="/practice" className="text-ink underline">
                  Try a practice quiz
                </Link>{" "}
                and your best score will show here.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {summaries.map((summary) => {
                  const percent = quizBestPercent(summary);
                  return (
                    <li
                      key={summary.id}
                      className="flex items-baseline justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate">{summary.topic}</span>
                      <span className="shrink-0 font-mono text-xs text-muted">
                        {summary.total > 0
                          ? `${summary.best} of ${summary.total} correct${
                              percent !== null ? ` · ${percent}%` : ""
                            }`
                          : `${summary.best} correct`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <p className="font-display text-xs font-bold text-muted">
              Labs
            </p>
            {completedLabs.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                No labs finished yet.{" "}
                <Link href="/labs" className="text-ink underline">
                  Browse the guided labs
                </Link>{" "}
                — one per chapter, built on the canvas.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {completedLabs.map((lab) => (
                  <li key={lab.id}>
                    <Link
                      href={`/labs/${lab.id}`}
                      className="flex items-center gap-2 text-sm text-ink hover:underline"
                    >
                      <Check
                        className="h-4 w-4 shrink-0 text-healthy"
                        aria-hidden
                      />
                      <span className="min-w-0 truncate">
                        Lab {lab.number}: {lab.title}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 font-mono text-xs text-muted">
              {stats.labsCompleted} of {TOTAL_LABS} labs complete
            </p>
          </Card>
        </div>
      </section>

      {/* Recommended learning */}
      <section aria-label="Recommended learning" className="mt-10">
        <h2 className="text-xl font-bold">Recommended for you</h2>
        {recommendations.length === 0 ? (
          <Card className="mt-4 p-5 sm:p-6">
            <p className="text-sm leading-relaxed text-muted">
              {stats.completedCount >= TOTAL_LESSONS
                ? "You finished all 40 lessons. Try a quiz, a lab, or a system of your own in the Design Lab."
                : "Finish a lesson, a quiz or a lab and recommendations will appear here."}
            </p>
          </Card>
        ) : (
          <ul className="mt-4 space-y-4">
            {recommendations.map(({ lesson, reason }) => (
              <li key={lesson.id}>
                <Card className="p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold leading-snug">
                        Lesson {lesson.number}: {lesson.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        {reason}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Badge tone={difficultyTone(lesson.difficulty)}>
                          {lesson.difficulty}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-sm text-muted">
                          <Clock className="h-4 w-4" aria-hidden />
                          {lesson.durationMin} min
                        </span>
                      </div>
                    </div>
                    <Button
                      href={`/learn/${lesson.id}`}
                      className="shrink-0"
                    >
                      Open lesson
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent activity */}
      <section aria-label="Recent activity" className="mt-10">
        <h2 className="text-xl font-bold">Recent activity</h2>
        <Card className="mt-4 p-5 sm:p-6">
          {activity.length === 0 ? (
            <p className="text-sm text-muted">
              Nothing yet — complete a lesson to see it here.
            </p>
          ) : (
            <ul className="space-y-3">
              {activity.map((entry) => {
                const href = activityHref(entry);
                const lesson = entry.kind === "lesson"
                  ? lessonsById.get(entry.refId)
                  : undefined;
                const text = lesson
                  ? `Lesson ${lesson.number}: ${lesson.title}`
                  : entry.label;
                return (
                  <li
                    key={entry.id}
                    className="flex items-baseline justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0">
                      <Badge className="mr-2">
                        {activityKindLabel(entry.kind)}
                      </Badge>
                      {href ? (
                        <Link
                          href={href}
                          className="text-ink hover:underline"
                        >
                          {text}
                        </Link>
                      ) : (
                        <span>{text}</span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted">
                      {formatActivityDate(entry.at)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      {/* Recent projects */}
      <section aria-label="Recent projects" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">Recent projects</h2>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1 font-display text-sm font-bold text-ink hover:underline"
          >
            View all projects
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <Card className="mt-4 p-5 sm:p-6">
          {projects.length === 0 ? (
            <p className="text-sm text-muted">
              No saved projects yet.{" "}
              <Link href="/design-lab" className="text-ink underline">
                Open the Design Lab
              </Link>{" "}
              and save a design — it will show up here.
            </p>
          ) : (
            <ul className="space-y-3">
              {projects.slice(0, RECENT_PROJECTS_LIMIT).map((project) => (
                <li
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span className="min-w-0">
                    <FolderOpen
                      className="mr-2 inline h-4 w-4 text-muted"
                      aria-hidden
                    />
                    <span className="font-bold">{project.name}</span>
                    <span className="text-muted">
                      {" "}
                      · {project.nodes.length} components ·{" "}
                      {formatProjectDate(project.updatedAt)}
                    </span>
                  </span>
                  <Button
                    href={`/design-lab?project=${encodeURIComponent(project.id)}`}
                    variant="secondary"
                    size="sm"
                  >
                    Open
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* Labs reminder */}
      <section className="mt-10">
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <span
              className="rounded-xl border-[1.5px] border-line bg-amber p-2.5"
              aria-hidden
            >
              <Wrench className="h-5 w-5 text-ink" />
            </span>
            <div>
              <h2 className="text-lg font-bold">Build it yourself</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
                Nine guided hands-on exercises, one per chapter. Build the
                system on the canvas, step by step.
              </p>
            </div>
          </div>
          <Button href="/labs" variant="secondary" className="shrink-0">
            Browse labs
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        </Card>
      </section>
    </div>
  );
}
