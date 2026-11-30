/*
 * Phase 6 lesson extras tests: every one of the 40 lessons carries
 * the full second layer (simple + technical explanation, advantages,
 * disadvantages, common mistakes, knowledge check, practical
 * exercise), every check is answerable, and only the four
 * simulation-linked lessons point at the Playground.
 */

import { describe, expect, it } from 'vitest';
import { lessonExtras } from '@/data/lesson-extras';
import { getAllLessons } from '@/lib/content';
import { SCENARIOS } from '@/lib/engine/model';

const LESSON_IDS = Array.from({ length: 40 }, (_, i) => `l${i + 1}`);

describe('lesson extras coverage', () => {
  it('covers all 40 lessons', () => {
    expect(Object.keys(lessonExtras).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))).toEqual(
      LESSON_IDS,
    );
  });

  it('gives every lesson all seven new fields with real content', () => {
    for (const id of LESSON_IDS) {
      const extras = lessonExtras[id];
      expect(extras.simpleExplanation?.trim().length).toBeGreaterThan(40);
      expect(extras.technicalExplanation?.trim().length).toBeGreaterThan(40);
      expect(extras.advantages?.length).toBeGreaterThanOrEqual(3);
      expect(extras.disadvantages?.length).toBeGreaterThanOrEqual(3);
      expect(extras.commonMistakes?.length).toBeGreaterThanOrEqual(3);
      for (const list of [extras.advantages, extras.disadvantages, extras.commonMistakes]) {
        for (const item of list ?? []) {
          expect(item.trim().length).toBeGreaterThan(10);
        }
      }
      expect(extras.knowledgeCheck).toBeDefined();
      expect(extras.practicalExercise).toBeDefined();
    }
  });

  it('gives every knowledge check four options and a valid answer', () => {
    for (const id of LESSON_IDS) {
      const check = lessonExtras[id].knowledgeCheck;
      expect(check?.options).toHaveLength(4);
      expect(check?.answerIndex).toBeGreaterThanOrEqual(0);
      expect(check?.answerIndex).toBeLessThanOrEqual(3);
      expect(check?.question.trim().length).toBeGreaterThan(10);
      expect(check?.explanation.trim().length).toBeGreaterThan(10);
      for (const option of check?.options ?? []) {
        expect(option.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('gives every practical exercise steps and a success criterion', () => {
    for (const id of LESSON_IDS) {
      const exercise = lessonExtras[id].practicalExercise;
      expect(exercise?.title.trim().length).toBeGreaterThan(0);
      expect(exercise?.task.trim().length).toBeGreaterThan(10);
      expect(exercise?.steps.length).toBeGreaterThanOrEqual(3);
      expect(exercise?.successCriteria.trim().length).toBeGreaterThan(10);
    }
  });

  it('keeps the simple and technical explanations different', () => {
    for (const id of LESSON_IDS) {
      expect(lessonExtras[id].simpleExplanation).not.toBe(
        lessonExtras[id].technicalExplanation,
      );
    }
  });

  it('keeps rendered extras free of em dashes', () => {
    for (const id of LESSON_IDS) {
      const extras = lessonExtras[id];
      const texts = [
        extras.simpleExplanation ?? '',
        extras.technicalExplanation ?? '',
        ...(extras.advantages ?? []),
        ...(extras.disadvantages ?? []),
        ...(extras.commonMistakes ?? []),
        extras.knowledgeCheck?.question ?? '',
        ...(extras.knowledgeCheck?.options ?? []),
        extras.knowledgeCheck?.explanation ?? '',
        extras.practicalExercise?.title ?? '',
        extras.practicalExercise?.task ?? '',
        ...(extras.practicalExercise?.steps ?? []),
        extras.practicalExercise?.successCriteria ?? '',
      ];
      for (const text of texts) {
        expect(text).not.toContain('\u2014');
      }
    }
  });
});

describe('simulation-linked lessons', () => {
  it('links exactly the four named topics to Playground scenarios', () => {
    const linked = LESSON_IDS.filter((id) => lessonExtras[id].simulationScenario);
    expect(linked).toEqual(['l6', 'l12', 'l14', 'l22']);
    expect(lessonExtras.l6.simulationScenario).toBe('server-overload');
    expect(lessonExtras.l12.simulationScenario).toBe('replication-lag');
    expect(lessonExtras.l14.simulationScenario).toBe('cache-miss');
    expect(lessonExtras.l22.simulationScenario).toBe('queue-congestion');
  });

  it('points every simulation link at a real Playground scenario', () => {
    const known = new Set(SCENARIOS.map((scenario) => scenario.id));
    for (const id of LESSON_IDS) {
      const scenario = lessonExtras[id].simulationScenario;
      if (scenario) {
        expect(known.has(scenario)).toBe(true);
        expect(lessonExtras[id].simulationBlurb?.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it('merges the extras onto the lessons the pages render', () => {
    for (const lesson of getAllLessons()) {
      expect(lesson.simpleExplanation?.trim().length).toBeGreaterThan(40);
      expect(lesson.knowledgeCheck).toBeDefined();
      expect(lesson.practicalExercise).toBeDefined();
    }
    const linked = getAllLessons().filter((lesson) => lesson.simulationScenario);
    expect(linked.map((lesson) => lesson.id)).toEqual(['l6', 'l12', 'l14', 'l22']);
  });
});
