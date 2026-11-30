/*
 * Guest progress store (Zustand + localStorage).
 *
 * No account is needed to learn: completed lessons, bookmarks and
 * quiz best scores live in the browser. When Supabase auth lands,
 * this same shape syncs to the server — the store API stays the same.
 *
 * Activity and streak are derived only from recorded events: every
 * entry in `activity` comes from a real completion or quiz attempt,
 * and the streak counts consecutive local calendar days with one.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { streakAfter, todayKey } from '@/lib/progress';
import type { StreakState } from '@/lib/progress';

const STORAGE_KEY = 'sds-progress-v1';

/** Newest 200 activity events are kept; older ones drop off. */
const MAX_ACTIVITY = 200;

export type ActivityKind = 'lesson' | 'quiz' | 'lab' | 'simulation';

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  refId: string;
  label: string;
  /** ISO timestamp of when the event was recorded. */
  at: string;
}

export interface LabProgressEntry {
  doneSteps: string[];
  doneSelfChecks: string[];
  completed: boolean;
}

/** Data fields only — the shape written to localStorage (version 2). */
export interface PersistedProgressData {
  completedLessonIds: string[];
  bookmarkedLessonIds: string[];
  quizBest: Record<string, number>;
  labProgress: Record<string, LabProgressEntry>;
  activity: ActivityEvent[];
  streak: StreakState;
}

interface ProgressState extends PersistedProgressData {
  completeLesson: (lessonId: string) => void;
  uncompleteLesson: (lessonId: string) => void;
  toggleBookmark: (lessonId: string) => void;
  recordQuizScore: (quizId: string, score: number) => void;
  toggleLabStep: (labId: string, stepId: string) => void;
  toggleLabSelfCheck: (labId: string, checkId: string) => void;
  completeLab: (labId: string) => void;
  resetLabProgress: (labId: string) => void;
  recordActivity: (kind: ActivityKind, refId: string, label: string) => void;
}

function without(list: string[], id: string): string[] {
  return list.filter((item) => item !== id);
}

function emptyLabProgress(): LabProgressEntry {
  return { doneSteps: [], doneSelfChecks: [], completed: false };
}

function emptyStreak(): StreakState {
  return { current: 0, longest: 0, lastActiveDate: null };
}

function withLabEntry(
  progress: Record<string, LabProgressEntry>,
  labId: string,
  patch: Partial<LabProgressEntry>,
): Record<string, LabProgressEntry> {
  return {
    ...progress,
    [labId]: { ...(progress[labId] ?? emptyLabProgress()), ...patch },
  };
}

let activityCounter = 0;

/** Unique-enough local id for an activity event (no external dependency). */
function nextActivityId(): string {
  activityCounter += 1;
  return `${Date.now()}-${activityCounter}`;
}

/*
 * One recorded event plus the streak it earns, bounded to the newest
 * MAX_ACTIVITY events. Completions call this; toggles and uncompletes
 * do not, so only real progress lands in the feed.
 */
function appendActivity(
  state: Pick<PersistedProgressData, 'activity' | 'streak'>,
  kind: ActivityKind,
  refId: string,
  label: string,
): Pick<PersistedProgressData, 'activity' | 'streak'> {
  const event: ActivityEvent = {
    id: nextActivityId(),
    kind,
    refId,
    label,
    at: new Date().toISOString(),
  };
  return {
    activity: [...state.activity, event].slice(-MAX_ACTIVITY),
    streak: streakAfter(
      state.streak.lastActiveDate,
      state.streak.current,
      state.streak.longest,
      todayKey(),
    ),
  };
}

export const useProgressStore = create<ProgressState>()(
  persist<ProgressState, [], [], PersistedProgressData>(
    (set) => ({
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [],
      streak: emptyStreak(),
      completeLesson: (lessonId) =>
        set((state) => {
          if (state.completedLessonIds.includes(lessonId)) return state;
          return {
            completedLessonIds: [...state.completedLessonIds, lessonId],
            ...appendActivity(state, 'lesson', lessonId, lessonId),
          };
        }),
      uncompleteLesson: (lessonId) =>
        set((state) => ({ completedLessonIds: without(state.completedLessonIds, lessonId) })),
      toggleBookmark: (lessonId) =>
        set((state) => ({
          bookmarkedLessonIds: state.bookmarkedLessonIds.includes(lessonId)
            ? without(state.bookmarkedLessonIds, lessonId)
            : [...state.bookmarkedLessonIds, lessonId],
        })),
      recordQuizScore: (quizId, score) =>
        set((state) => ({
          quizBest: {
            ...state.quizBest,
            [quizId]: Math.max(state.quizBest[quizId] ?? 0, score),
          },
          ...appendActivity(state, 'quiz', quizId, quizId),
        })),
      toggleLabStep: (labId, stepId) =>
        set((state) => {
          const entry = state.labProgress[labId] ?? emptyLabProgress();
          const doneSteps = entry.doneSteps.includes(stepId)
            ? without(entry.doneSteps, stepId)
            : [...entry.doneSteps, stepId];
          return { labProgress: withLabEntry(state.labProgress, labId, { doneSteps }) };
        }),
      toggleLabSelfCheck: (labId, checkId) =>
        set((state) => {
          const entry = state.labProgress[labId] ?? emptyLabProgress();
          const doneSelfChecks = entry.doneSelfChecks.includes(checkId)
            ? without(entry.doneSelfChecks, checkId)
            : [...entry.doneSelfChecks, checkId];
          return {
            labProgress: withLabEntry(state.labProgress, labId, { doneSelfChecks }),
          };
        }),
      completeLab: (labId) =>
        set((state) => {
          if (state.labProgress[labId]?.completed) return state;
          return {
            labProgress: withLabEntry(state.labProgress, labId, { completed: true }),
            ...appendActivity(state, 'lab', labId, labId),
          };
        }),
      resetLabProgress: (labId) =>
        set((state) => {
          const next = { ...state.labProgress };
          delete next[labId];
          return { labProgress: next };
        }),
      recordActivity: (kind, refId, label) =>
        set((state) => appendActivity(state, kind, refId, label)),
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      migrate: (persistedState) => migratePersistedProgress(persistedState),
    },
  ),
);

/*
 * Persisted-shape migration, keyed by the `version` above.
 *
 * Version 2 adds `activity` and `streak`. Stored version 0 (no
 * version field — the pre-1.0 shape) and version 1 load unchanged
 * for the fields they carry; the new fields default when absent.
 *
 * Every field is checked before it is trusted: a field that fails
 * validation falls back to its default instead of throwing or
 * dropping the whole state, so one corrupt field never wipes a
 * learner's progress. Nothing here casts unvalidated data.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Array of strings, or the empty default when the shape is wrong. */
function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  if (value.some((item) => typeof item !== 'string')) return [];
  return [...value];
}

/** Object of finite numbers; entries with other values are dropped. */
function numberRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'number' && Number.isFinite(entry)) out[key] = entry;
  }
  return out;
}

/** One lab entry, with each bad part replaced by its default. */
function validLabEntry(value: unknown): LabProgressEntry {
  if (!isRecord(value)) return emptyLabProgress();
  return {
    doneSteps: stringArray(value.doneSteps),
    doneSelfChecks: stringArray(value.doneSelfChecks),
    completed: value.completed === true,
  };
}

function labProgressRecord(value: unknown): Record<string, LabProgressEntry> {
  if (!isRecord(value)) return {};
  const out: Record<string, LabProgressEntry> = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = validLabEntry(entry);
  }
  return out;
}

const ACTIVITY_KINDS: ActivityKind[] = ['lesson', 'quiz', 'lab', 'simulation'];

/** One activity event, or null when any required field is missing or mistyped. */
function validActivityEvent(value: unknown): ActivityEvent | null {
  if (!isRecord(value)) return null;
  const { id, kind, refId, label, at } = value;
  if (typeof id !== 'string') return null;
  if (typeof kind !== 'string' || !ACTIVITY_KINDS.includes(kind as ActivityKind)) return null;
  if (typeof refId !== 'string' || typeof label !== 'string' || typeof at !== 'string') {
    return null;
  }
  return { id, kind: kind as ActivityKind, refId, label, at };
}

/** Valid activity events only, capped at the newest MAX_ACTIVITY. */
function activityList(value: unknown): ActivityEvent[] {
  if (!Array.isArray(value)) return [];
  const events: ActivityEvent[] = [];
  for (const entry of value) {
    const event = validActivityEvent(entry);
    if (event !== null) events.push(event);
  }
  return events.slice(-MAX_ACTIVITY);
}

/** Streak shape, with each bad part replaced by its default. */
function validStreak(value: unknown): StreakState {
  if (!isRecord(value)) return emptyStreak();
  const current =
    typeof value.current === 'number' && Number.isFinite(value.current)
      ? Math.max(0, Math.floor(value.current))
      : 0;
  const longest =
    typeof value.longest === 'number' && Number.isFinite(value.longest)
      ? Math.max(0, Math.floor(value.longest))
      : 0;
  const lastActiveDate =
    typeof value.lastActiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.lastActiveDate)
      ? value.lastActiveDate
      : null;
  return { current, longest, lastActiveDate };
}

export function migratePersistedProgress(persistedState: unknown): PersistedProgressData {
  if (!isRecord(persistedState)) {
    return {
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [],
      streak: emptyStreak(),
    };
  }
  return {
    completedLessonIds: stringArray(persistedState.completedLessonIds),
    bookmarkedLessonIds: stringArray(persistedState.bookmarkedLessonIds),
    quizBest: numberRecord(persistedState.quizBest),
    labProgress: labProgressRecord(persistedState.labProgress),
    activity: activityList(persistedState.activity),
    streak: validStreak(persistedState.streak),
  };
}
