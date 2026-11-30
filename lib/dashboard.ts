/*
 * Dashboard helpers: everything the dashboard, projects and settings
 * pages derive from stored progress and saved projects.
 *
 * The progress-store shape is still growing (activity and streak land
 * with the store update), so the snapshot reader below is defensive:
 * it takes whatever the store holds today and fills in honest
 * defaults for fields that are not there yet, instead of crashing.
 * Every number a page shows comes from this file, so the pages
 * themselves stay thin.
 */

import { percentComplete, type StreakState } from '@/lib/progress';
import { parseSavedProjects } from '@/lib/lab-flow';
import type {
  ActivityEvent,
  ActivityKind,
  LabProgressEntry,
} from '@/store/progress-store';
import type {
  Chapter,
  DesignProject,
  Lesson,
  QuizQuestion,
} from '@/lib/types';

export type { ActivityKind } from '@/store/progress-store';
export type { StreakState } from '@/lib/progress';

/** One recorded progress event, as stored by the progress store. */
export type ActivityEntry = ActivityEvent;

export interface ProgressSnapshot {
  completedLessonIds: string[];
  bookmarkedLessonIds: string[];
  quizBest: Record<string, number>;
  labProgress: Record<string, LabProgressEntry>;
  activity: ActivityEntry[];
  streak: StreakState;
}

/* ------------------------------------------------------------------ */
/* Reading the progress store defensively                              */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asScoreRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'number' && Number.isFinite(entry)) out[key] = entry;
  }
  return out;
}

function asLabProgress(value: unknown): Record<string, LabProgressEntry> {
  if (!isRecord(value)) return {};
  const out: Record<string, LabProgressEntry> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue;
    out[key] = {
      doneSteps: asStringList(entry.doneSteps),
      doneSelfChecks: asStringList(entry.doneSelfChecks),
      completed: entry.completed === true,
    };
  }
  return out;
}

function asActivity(value: unknown): ActivityEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ActivityEntry[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== 'string') continue;
    if (typeof entry.label !== 'string') continue;
    if (typeof entry.at !== 'string') continue;
    const kind = entry.kind;
    if (
      kind !== 'lesson' &&
      kind !== 'quiz' &&
      kind !== 'lab' &&
      kind !== 'simulation'
    ) {
      continue;
    }
    out.push({
      id: entry.id,
      kind,
      refId: typeof entry.refId === 'string' ? entry.refId : '',
      label: entry.label,
      at: entry.at,
    });
  }
  return out;
}

function asStreak(value: unknown): StreakState {
  const empty: StreakState = { current: 0, longest: 0, lastActiveDate: null };
  if (!isRecord(value)) return empty;
  const current =
    typeof value.current === 'number' && value.current >= 0
      ? Math.floor(value.current)
      : 0;
  const longest =
    typeof value.longest === 'number' && value.longest >= 0
      ? Math.floor(value.longest)
      : 0;
  return {
    current,
    longest,
    lastActiveDate:
      typeof value.lastActiveDate === 'string' ? value.lastActiveDate : null,
  };
}

/*
 * Pull the fields the dashboard needs out of whatever the store
 * holds. Missing or malformed fields fall back to empty, so a page
 * never crashes on an old or partial save — it shows an honest
 * empty state instead.
 */
export function readProgressSnapshot(state: unknown): ProgressSnapshot {
  if (!isRecord(state)) {
    return {
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [],
      streak: { current: 0, longest: 0, lastActiveDate: null },
    };
  }
  return {
    completedLessonIds: asStringList(state.completedLessonIds),
    bookmarkedLessonIds: asStringList(state.bookmarkedLessonIds),
    quizBest: asScoreRecord(state.quizBest),
    labProgress: asLabProgress(state.labProgress),
    activity: asActivity(state.activity),
    streak: asStreak(state.streak),
  };
}

/*
 * The empty patch the settings page writes when the learner resets
 * progress. It clears learning progress, activity and streak; saved
 * Design Lab projects are a separate store and are left alone.
 */
export function emptyProgressPatch(): Record<string, unknown> {
  return {
    completedLessonIds: [],
    bookmarkedLessonIds: [],
    quizBest: {},
    labProgress: {},
    activity: [],
    streak: { current: 0, longest: 0, lastActiveDate: null },
  };
}

/* ------------------------------------------------------------------ */
/* Dashboard stats                                                     */
/* ------------------------------------------------------------------ */

export interface ChapterProgress {
  chapterId: string;
  number: number;
  title: string;
  total: number;
  done: number;
  percent: number;
}

export interface DashboardStats {
  completedCount: number;
  totalLessons: number;
  percent: number;
  chapterProgress: ChapterProgress[];
  labsCompleted: number;
  labsTotal: number;
  streak: StreakState;
}

export function dashboardStats(
  snapshot: ProgressSnapshot,
  chapters: Chapter[],
  totalLessons: number,
  labsTotal: number,
): DashboardStats {
  const completedSet = new Set(snapshot.completedLessonIds);
  const chapterProgress = chapters.map((chapter) => {
    const done = chapter.lessons.filter((lesson) =>
      completedSet.has(lesson.id),
    ).length;
    return {
      chapterId: chapter.id,
      number: chapter.number,
      title: chapter.title,
      total: chapter.lessons.length,
      done,
      percent: percentComplete(done, chapter.lessons.length),
    };
  });
  const labsCompleted = Object.values(snapshot.labProgress).filter(
    (entry) => entry.completed,
  ).length;
  return {
    completedCount: snapshot.completedLessonIds.length,
    totalLessons,
    percent: percentComplete(
      snapshot.completedLessonIds.length,
      totalLessons,
    ),
    chapterProgress,
    labsCompleted,
    labsTotal,
    streak: snapshot.streak,
  };
}

/* ------------------------------------------------------------------ */
/* Quiz best scores                                                    */
/* ------------------------------------------------------------------ */

export interface QuizBestSummary {
  /** Stored quiz id, e.g. "quiz-Caching" or "quiz-all". */
  id: string;
  /** Topic name without the "quiz-" prefix. */
  topic: string;
  /** Best number of correct answers stored for this quiz. */
  best: number;
  /** Questions in this quiz; 0 when the id matches nothing stored. */
  total: number;
}

/*
 * Quiz best scores are stored as raw counts of correct answers
 * (see the quiz runner: recordQuizScore(`quiz-${topic}`, correctCount)).
 * The denominator comes from the question bank, so "3 of 5" is a real
 * fraction, not a stored percent.
 */
export function quizBestSummaries(
  quizBest: Record<string, number>,
  questions: QuizQuestion[],
): QuizBestSummary[] {
  const summaries = Object.entries(quizBest).map(([id, best]) => {
    const topic = id.startsWith('quiz-') ? id.slice('quiz-'.length) : id;
    const total =
      topic === 'all'
        ? questions.length
        : questions.filter((question) => question.topic === topic).length;
    return { id, topic: topic === 'all' ? 'All topics' : topic, best, total };
  });
  summaries.sort((a, b) => a.topic.localeCompare(b.topic));
  return summaries;
}

/** Percent correct, or null when the quiz has no questions to score. */
export function quizBestPercent(summary: QuizBestSummary): number | null {
  if (summary.total <= 0) return null;
  return percentComplete(summary.best, summary.total);
}

/* ------------------------------------------------------------------ */
/* Recommended learning                                              */
/* ------------------------------------------------------------------ */

export interface RecommendedLesson {
  lesson: Lesson;
  reason: string;
}

function lessonsById(chapters: Chapter[]): Map<string, Lesson> {
  const map = new Map<string, Lesson>();
  for (const chapter of chapters) {
    for (const lesson of chapter.lessons) map.set(lesson.id, lesson);
  }
  return map;
}

/*
 * The recommendation rule, in priority order:
 * 1. the next incomplete lesson in curriculum order;
 * 2. an incomplete lesson from the quiz topic with the lowest best
 *    score, so the weakest area gets a refresher first;
 * 3. bookmarked lessons that are not finished yet.
 * At most three, each with a reason that names the rule that picked
 * it. When fewer than three lessons qualify, the list is shorter —
 * it is never padded with filler.
 */
export function recommendedLessons(args: {
  chapters: Chapter[];
  completedIds: string[];
  bookmarkedIds: string[];
  quizBest: Record<string, number>;
  questions: QuizQuestion[];
  limit?: number;
}): RecommendedLesson[] {
  const limit = args.limit ?? 3;
  const completedSet = new Set(args.completedIds);
  const picked: RecommendedLesson[] = [];
  const pickedIds = new Set<string>();

  function add(lesson: Lesson, reason: string): void {
    if (picked.length >= limit) return;
    if (pickedIds.has(lesson.id)) return;
    pickedIds.add(lesson.id);
    picked.push({ lesson, reason });
  }

  // Rule 1: next incomplete lesson.
  for (const chapter of args.chapters) {
    let found: Lesson | null = null;
    for (const lesson of chapter.lessons) {
      if (!completedSet.has(lesson.id)) {
        found = lesson;
        break;
      }
    }
    if (found) {
      add(found, 'Your next lesson — continue where you left off.');
      break;
    }
  }

  // Rule 2: weakest quiz topic first. A topic only counts when its
  // questions exist in the bank, so an unknown stored id is skipped.
  const summaries = quizBestSummaries(args.quizBest, args.questions)
    .map((summary) => ({
      summary,
      percent: quizBestPercent(summary),
    }))
    .filter(
      (entry): entry is { summary: QuizBestSummary; percent: number } =>
        entry.percent !== null,
    )
    .sort((a, b) => a.percent - b.percent);
  const byId = lessonsById(args.chapters);
  for (const { summary, percent } of summaries) {
    // A perfect score needs no refresher, even if it is the lowest.
    if (percent >= 100) continue;
    const topicLessons = args.questions
      .filter((question) => question.topic === summary.topic)
      .map((question) => question.lessonId)
      .filter((id): id is string => typeof id === 'string')
      .map((id) => byId.get(id))
      .filter((lesson): lesson is Lesson => lesson !== undefined)
      .filter((lesson) => !completedSet.has(lesson.id));
    const first = topicLessons[0];
    if (first) {
      add(
        first,
        `Your lowest quiz score: ${summary.best} of ${summary.total} correct on “${summary.topic}” (${percent}%).`,
      );
    }
  }

  // Rule 3: bookmarked but not finished, in curriculum order.
  const bookmarkedSet = new Set(args.bookmarkedIds);
  for (const chapter of args.chapters) {
    for (const lesson of chapter.lessons) {
      if (bookmarkedSet.has(lesson.id) && !completedSet.has(lesson.id)) {
        add(lesson, 'You bookmarked this lesson.');
      }
    }
  }

  return picked;
}

/* ------------------------------------------------------------------ */
/* Recent activity                                                     */
/* ------------------------------------------------------------------ */

/** Newest first, capped; entries with an unreadable date go last. */
export function recentActivity(
  activity: ActivityEntry[],
  limit = 8,
): ActivityEntry[] {
  return [...activity]
    .sort((a, b) => {
      const aTime = Date.parse(a.at);
      const bTime = Date.parse(b.at);
      if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
      if (Number.isNaN(aTime)) return 1;
      if (Number.isNaN(bTime)) return -1;
      return bTime - aTime;
    })
    .slice(0, limit);
}

/** "29 Nov 2026" for a stored ISO date; "Unknown date" when unreadable. */
export function formatActivityDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function activityKindLabel(kind: ActivityKind): string {
  if (kind === 'lesson') return 'Lesson';
  if (kind === 'quiz') return 'Quiz';
  if (kind === 'lab') return 'Lab';
  return 'Simulation';
}

/*
 * Where an activity entry links to. Lessons and labs link to their
 * own pages; quizzes and simulations link to their home pages, since
 * an entry does not carry a single question or run to deep-link to.
 */
export function activityHref(entry: ActivityEntry): string | null {
  if (entry.kind === 'lesson' && entry.refId) return `/learn/${entry.refId}`;
  if (entry.kind === 'lab' && entry.refId) return `/labs/${entry.refId}`;
  if (entry.kind === 'quiz') return '/practice';
  if (entry.kind === 'simulation') return '/playground';
  return null;
}

/* ------------------------------------------------------------------ */
/* Saved Design Lab projects (same key and validator as the Lab)       */
/* ------------------------------------------------------------------ */

/*
 * Design Lab projects live in localStorage under this key, as an
 * array of DesignProject ({id, name, updatedAt, nodes, edges}).
 * There is no description field in the stored shape — the dashboard
 * and projects pages show the name, the component count (nodes) and
 * the last-modified date, and nothing else is invented.
 * Reads go through parseSavedProjects, the Lab's own validator, so
 * a corrupt entry is dropped instead of crashing the page.
 */
export const SAVED_PROJECTS_KEY = 'sds-lab-projects';

export function readSavedProjects(): DesignProject[] {
  if (typeof window === 'undefined') return [];
  return parseSavedProjects(window.localStorage.getItem(SAVED_PROJECTS_KEY));
}

function writeSavedProjects(projects: DesignProject[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      SAVED_PROJECTS_KEY,
      JSON.stringify(projects),
    );
    return true;
  } catch {
    return false;
  }
}

/** Newest first by last-modified date; undated projects go last. */
export function sortSavedProjects(projects: DesignProject[]): DesignProject[] {
  return [...projects].sort((a, b) => {
    const aTime = Date.parse(a.updatedAt);
    const bTime = Date.parse(b.updatedAt);
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    return bTime - aTime;
  });
}

/** "29 Nov 2026, 21:21" for a stored ISO date; "Unknown date" when unreadable. */
export function formatProjectDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/*
 * Delete one saved project and return what is left. The caller
 * re-reads the list from this return value, so the page never shows
 * a project that is already gone.
 */
export function deleteSavedProject(id: string): DesignProject[] {
  const remaining = readSavedProjects().filter(
    (project) => project.id !== id,
  );
  writeSavedProjects(remaining);
  return remaining;
}

/*
 * Duplicate a saved project under a fresh id and a " (copy)" name,
 * stamped with today's date. Returns the copy, or null when the
 * project is not there.
 */
export function duplicateSavedProject(id: string): DesignProject | null {
  const saved = readSavedProjects();
  const original = saved.find((project) => project.id === id);
  if (!original) return null;
  const copy: DesignProject = {
    ...original,
    id: `project-${Date.now()}`,
    name: `${original.name} (copy)`,
    updatedAt: new Date().toISOString(),
    nodes: original.nodes.map((node) => ({ ...node, data: { ...node.data } })),
    edges: original.edges.map((edge) => ({ ...edge })),
  };
  saved.push(copy);
  writeSavedProjects(saved);
  return copy;
}
