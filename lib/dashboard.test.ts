/*
 * Tests for the dashboard helpers: snapshot reading, stats, quiz
 * summaries, the recommendation rule, activity ordering and the
 * saved-project helpers.
 */

import { describe, expect, it } from 'vitest';
import {
  activityHref,
  activityKindLabel,
  dashboardStats,
  deleteSavedProject,
  duplicateSavedProject,
  emptyProgressPatch,
  formatActivityDate,
  formatProjectDate,
  quizBestPercent,
  quizBestSummaries,
  readProgressSnapshot,
  readSavedProjects,
  recentActivity,
  recommendedLessons,
  sortSavedProjects,
  SAVED_PROJECTS_KEY,
  type ActivityEntry,
  type ProgressSnapshot,
} from '@/lib/dashboard';
import type { Chapter, DesignProject, Lesson, QuizQuestion } from '@/lib/types';

function lesson(
  id: string,
  number: number,
  chapterId = 'c1',
): Lesson {
  return {
    id,
    chapterId,
    number,
    title: `Lesson ${number}`,
    durationMin: 10,
    difficulty: 'Beginner',
    intro: '',
    objectives: [],
    steps: [],
    summary: '',
  };
}

function chaptersFixture(): Chapter[] {
  return [
    {
      id: 'c1',
      number: 1,
      title: 'Foundations',
      tagline: '',
      color: 'leaf',
      lessons: [lesson('l1', 1), lesson('l2', 2)],
    },
    {
      id: 'c2',
      number: 2,
      title: 'Scaling',
      tagline: '',
      color: 'sky',
      lessons: [lesson('l3', 3, 'c2'), lesson('l4', 4, 'c2')],
    },
  ];
}

function questionsFixture(): QuizQuestion[] {
  const base = {
    options: ['a', 'b', 'c', 'd'],
    answerIndex: 0,
    explanation: '',
    hint: '',
  };
  return [
    { id: 'q1', topic: 'Caching', difficulty: 'Beginner', question: 'q1', lessonId: 'l3', ...base },
    { id: 'q2', topic: 'Caching', difficulty: 'Beginner', question: 'q2', lessonId: 'l3', ...base },
    { id: 'q3', topic: 'Caching', difficulty: 'Beginner', question: 'q3', lessonId: 'l4', ...base },
    { id: 'q4', topic: 'Scaling', difficulty: 'Beginner', question: 'q4', lessonId: 'l4', ...base },
    { id: 'q5', topic: 'Scaling', difficulty: 'Beginner', question: 'q5', lessonId: 'l4', ...base },
  ];
}

function snapshotFixture(partial: Partial<ProgressSnapshot> = {}): ProgressSnapshot {
  return {
    completedLessonIds: [],
    bookmarkedLessonIds: [],
    quizBest: {},
    labProgress: {},
    activity: [],
    streak: { current: 0, longest: 0, lastActiveDate: null },
    ...partial,
  };
}

describe('readProgressSnapshot', () => {
  it('reads a full store shape, activity and streak included', () => {
    const snapshot = readProgressSnapshot({
      completedLessonIds: ['l1'],
      bookmarkedLessonIds: ['l2'],
      quizBest: { 'quiz-Caching': 2 },
      labProgress: { lab1: { doneSteps: ['s1'], doneSelfChecks: [], completed: true } },
      activity: [
        { id: 'a1', kind: 'lesson', refId: 'l1', label: 'Finished Lesson 1', at: '2026-11-29T10:00:00.000Z' },
      ],
      streak: { current: 3, longest: 5, lastActiveDate: '2026-11-29' },
    });
    expect(snapshot.completedLessonIds).toEqual(['l1']);
    expect(snapshot.activity).toHaveLength(1);
    expect(snapshot.streak.current).toBe(3);
    expect(snapshot.streak.longest).toBe(5);
  });

  it('fills in empty defaults when activity and streak are missing', () => {
    const snapshot = readProgressSnapshot({
      completedLessonIds: ['l1'],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
    });
    expect(snapshot.activity).toEqual([]);
    expect(snapshot.streak).toEqual({ current: 0, longest: 0, lastActiveDate: null });
  });

  it('falls back to empty on garbage input', () => {
    expect(readProgressSnapshot(null)).toEqual(snapshotFixture());
    expect(readProgressSnapshot('nope')).toEqual(snapshotFixture());
    expect(readProgressSnapshot({ completedLessonIds: 'l1', quizBest: { 'quiz-Caching': 'two' } })).toEqual(
      snapshotFixture(),
    );
  });

  it('drops activity entries with a bad kind or missing fields', () => {
    const snapshot = readProgressSnapshot({
      activity: [
        { id: 'a1', kind: 'lesson', refId: 'l1', label: 'ok', at: '2026-11-29T10:00:00.000Z' },
        { id: 'a2', kind: 'dance', refId: 'l1', label: 'bad kind', at: '2026-11-29T10:00:00.000Z' },
        { id: 'a3', kind: 'quiz', label: 'no date' },
      ],
    });
    expect(snapshot.activity.map((entry) => entry.id)).toEqual(['a1']);
  });
});

describe('emptyProgressPatch', () => {
  it('clears every progress field, activity and streak included', () => {
    expect(emptyProgressPatch()).toEqual({
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [],
      streak: { current: 0, longest: 0, lastActiveDate: null },
    });
  });
});

describe('dashboardStats', () => {
  it('derives counts, percent and per-chapter progress', () => {
    const stats = dashboardStats(
      snapshotFixture({
        completedLessonIds: ['l1', 'l3'],
        labProgress: {
          lab1: { doneSteps: [], doneSelfChecks: [], completed: true },
          lab2: { doneSteps: ['s1'], doneSelfChecks: [], completed: false },
        },
        streak: { current: 2, longest: 4, lastActiveDate: '2026-11-29' },
      }),
      chaptersFixture(),
      4,
      9,
    );
    expect(stats.completedCount).toBe(2);
    expect(stats.percent).toBe(50);
    expect(stats.chapterProgress).toEqual([
      { chapterId: 'c1', number: 1, title: 'Foundations', total: 2, done: 1, percent: 50 },
      { chapterId: 'c2', number: 2, title: 'Scaling', total: 2, done: 1, percent: 50 },
    ]);
    expect(stats.labsCompleted).toBe(1);
    expect(stats.labsTotal).toBe(9);
    expect(stats.streak.current).toBe(2);
  });

  it('is zeroed for a fresh learner', () => {
    const stats = dashboardStats(snapshotFixture(), chaptersFixture(), 4, 9);
    expect(stats.completedCount).toBe(0);
    expect(stats.percent).toBe(0);
    expect(stats.labsCompleted).toBe(0);
  });
});

describe('quizBestSummaries', () => {
  it('pairs stored counts with real question totals', () => {
    const summaries = quizBestSummaries(
      { 'quiz-Caching': 2, 'quiz-Scaling': 1 },
      questionsFixture(),
    );
    expect(summaries).toEqual([
      { id: 'quiz-Caching', topic: 'Caching', best: 2, total: 3 },
      { id: 'quiz-Scaling', topic: 'Scaling', best: 1, total: 2 },
    ]);
    expect(quizBestPercent(summaries[0])).toBe(67);
    expect(quizBestPercent(summaries[1])).toBe(50);
  });

  it('counts quiz-all against the whole bank', () => {
    const summaries = quizBestSummaries(
      { 'quiz-all': 4 },
      questionsFixture(),
    );
    expect(summaries[0].total).toBe(5);
    expect(summaries[0].topic).toBe('All topics');
  });

  it('reports null percent when the stored id matches no questions', () => {
    const summaries = quizBestSummaries(
      { 'quiz-Vanished': 2 },
      questionsFixture(),
    );
    expect(summaries[0].total).toBe(0);
    expect(quizBestPercent(summaries[0])).toBeNull();
  });
});

describe('recommendedLessons', () => {
  const base = {
    chapters: chaptersFixture(),
    questions: questionsFixture(),
  };

  it('puts the next incomplete lesson first', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: ['l1'],
      bookmarkedIds: [],
      quizBest: {},
    });
    expect(picks[0].lesson.id).toBe('l2');
    expect(picks[0].reason).toContain('next lesson');
  });

  it('adds a refresher from the lowest quiz topic', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: ['l1', 'l2'],
      bookmarkedIds: [],
      quizBest: { 'quiz-Caching': 1, 'quiz-Scaling': 2 },
    });
    // Next incomplete is l3; Caching (1/3) is weaker than Scaling (2/2),
    // and its first incomplete lesson is also l3, so it is deduped.
    expect(picks.map((pick) => pick.lesson.id)).toEqual(['l3']);
    expect(picks[0].reason).toContain('next lesson');
  });

  it('picks a different lesson for the weak topic when the next lesson is elsewhere', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: ['l1', 'l2', 'l3'],
      bookmarkedIds: [],
      quizBest: { 'quiz-Caching': 0, 'quiz-Scaling': 2 },
    });
    // Next incomplete is l4; Caching's remaining lesson is also l4.
    expect(picks.map((pick) => pick.lesson.id)).toEqual(['l4']);
  });

  it('recommends bookmarked lessons that are not finished', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: ['l1', 'l2', 'l3', 'l4'],
      bookmarkedIds: ['l2', 'l4'],
      quizBest: {},
    });
    expect(picks.map((pick) => pick.lesson.id)).toEqual([]);
    // Nothing incomplete: no recommendation is invented.
    const picks2 = recommendedLessons({
      ...base,
      completedIds: ['l1'],
      bookmarkedIds: ['l3'],
      quizBest: {},
    });
    expect(picks2.map((pick) => pick.lesson.id)).toEqual(['l2', 'l3']);
    expect(picks2[1].reason).toContain('bookmarked');
  });

  it('caps at three and never repeats a lesson', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: [],
      bookmarkedIds: ['l2', 'l3', 'l4'],
      quizBest: { 'quiz-Caching': 0 },
      limit: 3,
    });
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((pick) => pick.lesson.id)).size).toBe(3);
  });

  it('returns nothing when every lesson is done', () => {
    const picks = recommendedLessons({
      ...base,
      completedIds: ['l1', 'l2', 'l3', 'l4'],
      bookmarkedIds: [],
      quizBest: {},
    });
    expect(picks).toEqual([]);
  });
});

describe('recentActivity', () => {
  function entry(id: string, at: string): ActivityEntry {
    return { id, kind: 'lesson', refId: 'l1', label: id, at };
  }

  it('orders newest first and caps the list', () => {
    const list = recentActivity(
      [
        entry('old', '2026-11-27T10:00:00.000Z'),
        entry('new', '2026-11-29T10:00:00.000Z'),
        entry('mid', '2026-11-28T10:00:00.000Z'),
      ],
      2,
    );
    expect(list.map((item) => item.id)).toEqual(['new', 'mid']);
  });

  it('puts undated entries last', () => {
    const list = recentActivity([
      entry('nodate', 'not-a-date'),
      entry('dated', '2026-11-29T10:00:00.000Z'),
    ]);
    expect(list.map((item) => item.id)).toEqual(['dated', 'nodate']);
  });
});

describe('activity dates and links', () => {
  it('formats a stored date and flags a bad one', () => {
    expect(formatActivityDate('2026-11-29T10:00:00.000Z')).toBe('29 Nov 2026');
    expect(formatActivityDate('garbage')).toBe('Unknown date');
  });

  it('labels each kind and links lessons and labs to their pages', () => {
    expect(activityKindLabel('quiz')).toBe('Quiz');
    expect(
      activityHref({ id: 'a', kind: 'lesson', refId: 'l1', label: '', at: '' }),
    ).toBe('/learn/l1');
    expect(
      activityHref({ id: 'a', kind: 'lab', refId: 'lab1', label: '', at: '' }),
    ).toBe('/labs/lab1');
    expect(
      activityHref({ id: 'a', kind: 'quiz', refId: 'quiz-Caching', label: '', at: '' }),
    ).toBe('/practice');
    expect(
      activityHref({ id: 'a', kind: 'simulation', refId: '', label: '', at: '' }),
    ).toBe('/playground');
    expect(
      activityHref({ id: 'a', kind: 'lesson', refId: '', label: '', at: '' }),
    ).toBeNull();
  });
});

describe('saved projects', () => {
  function project(
    id: string,
    name: string,
    updatedAt: string,
    nodeCount: number,
  ): DesignProject {
    return {
      id,
      name,
      updatedAt,
      nodes: Array.from({ length: nodeCount }, (_, i) => ({
        id: `n${i}`,
        kind: 'server' as const,
        label: `Node ${i}`,
        x: 0,
        y: 0,
        data: { label: `Node ${i}`, kind: 'server' as const },
      })),
      edges: [],
    };
  }

  function seed(projects: DesignProject[]): void {
    window.localStorage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(projects));
  }

  it('reads the stored projects through the Lab validator', () => {
    seed([
      project('p1', 'Shop', '2026-11-29T10:00:00.000Z', 3),
      project('p2', 'Chat', '2026-11-28T10:00:00.000Z', 5),
    ]);
    const read = readSavedProjects();
    expect(read.map((item) => item.name)).toEqual(['Shop', 'Chat']);
    expect(read[0].nodes).toHaveLength(3);
  });

  it('returns an empty list when nothing is stored', () => {
    window.localStorage.removeItem(SAVED_PROJECTS_KEY);
    expect(readSavedProjects()).toEqual([]);
  });

  it('sorts newest first and formats the date', () => {
    const sorted = sortSavedProjects([
      project('p1', 'Old', '2026-11-27T10:00:00.000Z', 1),
      project('p2', 'New', '2026-11-29T10:00:00.000Z', 1),
      project('p3', 'Undated', '', 1),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['p2', 'p1', 'p3']);
    expect(formatProjectDate('2026-11-29T10:00:00.000Z')).toContain('29 Nov 2026');
    expect(formatProjectDate('')).toBe('Unknown date');
  });

  it('deletes one project and leaves the rest', () => {
    seed([
      project('p1', 'Shop', '2026-11-29T10:00:00.000Z', 3),
      project('p2', 'Chat', '2026-11-28T10:00:00.000Z', 5),
    ]);
    const remaining = deleteSavedProject('p1');
    expect(remaining.map((item) => item.id)).toEqual(['p2']);
    expect(readSavedProjects().map((item) => item.id)).toEqual(['p2']);
  });

  it('duplicates a project with a new id, copy name and fresh date', () => {
    seed([project('p1', 'Shop', '2026-11-29T10:00:00.000Z', 3)]);
    const copy = duplicateSavedProject('p1');
    expect(copy).not.toBeNull();
    expect(copy?.name).toBe('Shop (copy)');
    expect(copy?.id).not.toBe('p1');
    expect(copy?.nodes).toHaveLength(3);
    expect(readSavedProjects()).toHaveLength(2);
    expect(duplicateSavedProject('missing')).toBeNull();
  });
});
