import { beforeEach, describe, expect, it } from 'vitest';
import { migratePersistedProgress, useProgressStore } from '@/store/progress-store';

const STORAGE_KEY = 'sds-progress-v1';

function resetStore() {
  useProgressStore.setState({
    completedLessonIds: [],
    bookmarkedLessonIds: [],
    quizBest: {},
    labProgress: {},
    activity: [],
    streak: { current: 0, longest: 0, lastActiveDate: null },
  });
}

describe('recordActivity', () => {
  beforeEach(resetStore);

  it('appends an event and starts the streak at 1', () => {
    useProgressStore.getState().recordActivity('simulation', 'spike', 'Traffic spike run');
    const state = useProgressStore.getState();
    expect(state.activity).toHaveLength(1);
    expect(state.activity[0]).toMatchObject({
      kind: 'simulation',
      refId: 'spike',
      label: 'Traffic spike run',
    });
    expect(typeof state.activity[0].id).toBe('string');
    expect(state.activity[0].id.length).toBeGreaterThan(0);
    expect(state.activity[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(state.streak.current).toBe(1);
    expect(state.streak.longest).toBe(1);
    expect(state.streak.lastActiveDate).not.toBeNull();
  });

  it('keeps the streak at 1 for a second event on the same day', () => {
    const store = useProgressStore.getState();
    store.recordActivity('lesson', 'l1', 'l1');
    useProgressStore.getState().recordActivity('quiz', 'q1', 'q1');
    const state = useProgressStore.getState();
    expect(state.activity).toHaveLength(2);
    expect(state.streak.current).toBe(1);
    expect(state.streak.longest).toBe(1);
  });

  it('keeps only the newest 200 events', () => {
    for (let i = 0; i < 201; i += 1) {
      useProgressStore.getState().recordActivity('lesson', `l${i}`, `Lesson ${i}`);
    }
    const state = useProgressStore.getState();
    expect(state.activity).toHaveLength(200);
    expect(state.activity[0].refId).toBe('l1');
    expect(state.activity[199].refId).toBe('l200');
  });
});

describe('activity wiring', () => {
  beforeEach(resetStore);

  it('completing a lesson adds one lesson activity entry', () => {
    useProgressStore.getState().completeLesson('l1');
    const state = useProgressStore.getState();
    expect(state.completedLessonIds).toEqual(['l1']);
    expect(state.activity).toHaveLength(1);
    expect(state.activity[0]).toMatchObject({ kind: 'lesson', refId: 'l1', label: 'l1' });
  });

  it('completing the same lesson twice adds no second entry', () => {
    const store = useProgressStore.getState();
    store.completeLesson('l1');
    useProgressStore.getState().completeLesson('l1');
    expect(useProgressStore.getState().activity).toHaveLength(1);
  });

  it('recording a quiz score adds one quiz activity entry', () => {
    useProgressStore.getState().recordQuizScore('q1', 80);
    const state = useProgressStore.getState();
    expect(state.quizBest).toEqual({ q1: 80 });
    expect(state.activity).toHaveLength(1);
    expect(state.activity[0]).toMatchObject({ kind: 'quiz', refId: 'q1', label: 'q1' });
  });

  it('completing a lab adds one lab activity entry', () => {
    useProgressStore.getState().completeLab('lab-1');
    const state = useProgressStore.getState();
    expect(state.labProgress['lab-1']?.completed).toBe(true);
    expect(state.activity).toHaveLength(1);
    expect(state.activity[0]).toMatchObject({ kind: 'lab', refId: 'lab-1', label: 'lab-1' });
  });

  it('uncompleting a lesson and toggling a bookmark add no activity', () => {
    const store = useProgressStore.getState();
    store.completeLesson('l1');
    useProgressStore.getState().uncompleteLesson('l1');
    useProgressStore.getState().toggleBookmark('l2');
    expect(useProgressStore.getState().activity).toHaveLength(1);
  });
});

describe('migratePersistedProgress', () => {
  it('loads a v0-shaped value with defaults for the new fields', () => {
    const migrated = migratePersistedProgress({
      completedLessonIds: ['l1', 'l2'],
      bookmarkedLessonIds: ['l3'],
      quizBest: { q1: 80 },
      labProgress: { 'lab-1': { doneSteps: ['s1'], doneSelfChecks: [], completed: true } },
    });
    expect(migrated.completedLessonIds).toEqual(['l1', 'l2']);
    expect(migrated.bookmarkedLessonIds).toEqual(['l3']);
    expect(migrated.quizBest).toEqual({ q1: 80 });
    expect(migrated.labProgress['lab-1']?.completed).toBe(true);
    expect(migrated.activity).toEqual([]);
    expect(migrated.streak).toEqual({ current: 0, longest: 0, lastActiveDate: null });
  });

  it('loads a v1-shaped value with activity and streak intact', () => {
    const event = {
      id: '1-1',
      kind: 'lesson',
      refId: 'l1',
      label: 'l1',
      at: '2026-11-29T10:00:00.000Z',
    };
    const migrated = migratePersistedProgress({
      completedLessonIds: ['l1'],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [event],
      streak: { current: 3, longest: 5, lastActiveDate: '2026-11-29' },
    });
    expect(migrated.completedLessonIds).toEqual(['l1']);
    expect(migrated.activity).toEqual([event]);
    expect(migrated.streak).toEqual({ current: 3, longest: 5, lastActiveDate: '2026-11-29' });
  });

  it('falls back to defaults for corrupted fields without throwing', () => {
    expect(() =>
      migratePersistedProgress({
        completedLessonIds: 'not-an-array',
        bookmarkedLessonIds: ['l1', 42],
        quizBest: 42,
        labProgress: [],
        activity: 'not-an-array',
        streak: { current: 'high', longest: null, lastActiveDate: 42 },
      }),
    ).not.toThrow();
    const migrated = migratePersistedProgress({
      completedLessonIds: 'not-an-array',
      bookmarkedLessonIds: ['l1', 42],
      quizBest: 42,
      labProgress: [],
      activity: 'not-an-array',
      streak: { current: 'high', longest: null, lastActiveDate: 42 },
    });
    expect(migrated).toEqual({
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [],
      streak: { current: 0, longest: 0, lastActiveDate: null },
    });
  });

  it('falls back to full defaults for a non-object stored value', () => {
    for (const stored of [null, undefined, 'a string', 42, ['an', 'array']]) {
      const migrated = migratePersistedProgress(stored);
      expect(migrated.activity).toEqual([]);
      expect(migrated.streak).toEqual({ current: 0, longest: 0, lastActiveDate: null });
      expect(migrated.completedLessonIds).toEqual([]);
    }
  });

  it('drops malformed activity entries and keeps the valid ones', () => {
    const valid = {
      id: '1-1',
      kind: 'quiz',
      refId: 'q1',
      label: 'q1',
      at: '2026-11-29T10:00:00.000Z',
    };
    const migrated = migratePersistedProgress({
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: {},
      labProgress: {},
      activity: [valid, { kind: 'lesson' }, { id: 'x', kind: 'unknown', refId: 'r', label: 'l', at: 't' }, 'nope'],
      streak: { current: 1, longest: 1, lastActiveDate: '2026-11-29' },
    });
    expect(migrated.activity).toEqual([valid]);
  });

  it('drops non-number quiz scores and repairs malformed lab entries', () => {
    const migrated = migratePersistedProgress({
      completedLessonIds: [],
      bookmarkedLessonIds: [],
      quizBest: { q1: 90, q2: 'high' },
      labProgress: { 'lab-1': { doneSteps: 'not-an-array', completed: 'yes' } },
      activity: [],
      streak: { current: 0, longest: 0, lastActiveDate: null },
    });
    expect(migrated.quizBest).toEqual({ q1: 90 });
    expect(migrated.labProgress['lab-1']).toEqual({
      doneSteps: [],
      doneSelfChecks: [],
      completed: false,
    });
  });
});

describe('store rehydration', () => {
  beforeEach(() => {
    resetStore();
    window.localStorage.removeItem(STORAGE_KEY);
  });

  it('rehydrates a stored v1 value with defaults for the new fields', async () => {
    const stored = {
      state: {
        completedLessonIds: ['l1'],
        bookmarkedLessonIds: [],
        quizBest: { q1: 70 },
        labProgress: {},
      },
      version: 1,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    await useProgressStore.persist.rehydrate();
    const state = useProgressStore.getState();
    expect(state.completedLessonIds).toEqual(['l1']);
    expect(state.quizBest).toEqual({ q1: 70 });
    expect(state.activity).toEqual([]);
    expect(state.streak).toEqual({ current: 0, longest: 0, lastActiveDate: null });
  });
});
