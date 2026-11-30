/*
 * Content integrity tests for System Design Studio.
 * These guard the data contracts: 40 lessons across 9 chapters,
 * complete full lessons, a valid quiz bank, cheatsheets with real
 * sections, and a complete URL shortener case study.
 */

import { describe, expect, it } from 'vitest';
import { chapters, allLessons, TOTAL_LESSONS } from '@/data/curriculum';
import { fullLessons } from '@/data/lessons-full';
import { allLabs, TOTAL_LABS } from '@/data/labs';
import { autoChecks, evaluateLabCheck } from '@/lib/labs';
import type { CheckEdge, CheckNode } from '@/lib/labs';
import type { LabTemplate } from '@/lib/types';
import { cheatsheets } from '@/data/cheatsheets';
import { caseStudies } from '@/data/case-studies';
import { quizQuestions } from '@/data/quiz';
import { buildSearchIndex, getChapter, getLesson, getSearchIndex, searchEntries } from '@/lib/content';
import { NODE_KINDS } from '@/lib/lab-flow';

/** Reduce a lab template to the node/edge shapes the checker reads. */
function templateToGraph(template: LabTemplate): { nodes: CheckNode[]; edges: CheckEdge[] } {
  return {
    nodes: template.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
    })),
    edges: template.edges.map((edge) => ({ source: edge.from, target: edge.to })),
  };
}

describe('curriculum', () => {
  it('has 40 lessons across 9 chapters', () => {
    expect(chapters).toHaveLength(9);
    expect(allLessons).toHaveLength(40);
    expect(TOTAL_LESSONS).toBe(40);
    expect(chapters.flatMap((c) => c.lessons)).toHaveLength(40);
  });

  it('has unique lesson ids', () => {
    const ids = allLessons.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique chapter ids', () => {
    const ids = chapters.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('full lessons', () => {
  it('covers all 40 lessons', () => {
    const expected = Array.from({ length: 40 }, (_, i) => `l${i + 1}`);
    expect(Object.keys(fullLessons).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))).toEqual(expected);
  });

  it('gives every full lesson at least 4 steps', () => {
    for (const lesson of Object.values(fullLessons)) {
      expect(lesson.steps.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('gives every step a non-empty diagram caption and at least 1 metric', () => {
    for (const lesson of Object.values(fullLessons)) {
      for (const step of lesson.steps) {
        expect(step.diagram.caption.trim().length).toBeGreaterThan(0);
        expect(step.metrics.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('maps every diagram node label to exactly one kind, so the iso renderer picks one icon per label', () => {
    const kindsByLabel = new Map<string, Set<string>>();
    for (const lesson of Object.values(fullLessons)) {
      for (const step of lesson.steps) {
        for (const node of step.diagram.nodes) {
          const kinds = kindsByLabel.get(node.label) ?? new Set<string>();
          kinds.add(node.kind);
          kindsByLabel.set(node.label, kinds);
        }
      }
    }
    const ambiguous = [...kindsByLabel.entries()]
      .filter(([, kinds]) => kinds.size > 1)
      .map(([label, kinds]) => `${label}: ${[...kinds].join(', ')}`);
    expect(ambiguous).toEqual([]);
  });

  it('keeps full lesson ids inside the curriculum', () => {
    const catalogIds = new Set(allLessons.map((l) => l.id));
    for (const id of Object.keys(fullLessons)) {
      expect(catalogIds.has(id)).toBe(true);
    }
  });
});

describe('quiz', () => {
  it('has 42 questions', () => {
    expect(quizQuestions).toHaveLength(42);
  });

  it('has unique ids q1-q42', () => {
    const ids = quizQuestions.map((q) => q.id);
    expect(new Set(ids).size).toBe(42);
    expect(ids.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))).toEqual(
      Array.from({ length: 42 }, (_, i) => `q${i + 1}`),
    );
  });

  it('gives every question 4 options and an answerIndex of 0-3', () => {
    for (const q of quizQuestions) {
      expect(q.options).toHaveLength(4);
      expect(q.answerIndex).toBeGreaterThanOrEqual(0);
      expect(q.answerIndex).toBeLessThanOrEqual(3);
      expect(Number.isInteger(q.answerIndex)).toBe(true);
    }
  });

  it('gives every question unique options and non-empty text, explanation and hint', () => {
    for (const q of quizQuestions) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.question.trim().length).toBeGreaterThan(0);
      expect(q.explanation.trim().length).toBeGreaterThan(0);
      expect(q.hint.trim().length).toBeGreaterThan(0);
      for (const option of q.options) {
        expect(option.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('points every question at a real lesson', () => {
    const catalogIds = new Set(allLessons.map((l) => l.id));
    for (const q of quizQuestions) {
      expect(q.lessonId).toBeDefined();
      expect(catalogIds.has(q.lessonId as string)).toBe(true);
    }
  });

  /*
   * Coverage: the original bank asked three questions about l2, so
   * 42 questions cover all 40 lessons: l2 has three questions and
   * every other lesson has exactly one.
   */
  it('covers all 40 lessons: l2 has three questions, every other lesson has one', () => {
    const counts = new Map<string, number>();
    for (const q of quizQuestions) {
      counts.set(q.lessonId as string, (counts.get(q.lessonId as string) ?? 0) + 1);
    }
    expect(counts.get('l2')).toBe(3);
    const covered = [...counts.keys()];
    expect(covered).toHaveLength(40);
    for (const id of covered) {
      if (id !== 'l2') expect(counts.get(id)).toBe(1);
    }
  });

  it('matches each new question (q11-q42) to its lesson chapter topic and difficulty', () => {
    for (const q of quizQuestions.filter((question) => Number(question.id.slice(1)) >= 11)) {
      const lesson = getLesson(q.lessonId as string);
      expect(lesson).toBeDefined();
      expect(q.difficulty).toBe(lesson?.difficulty);
      expect(q.topic).toBe(getChapter(lesson?.chapterId as string)?.title);
    }
  });
});

describe('cheatsheets', () => {
  it('has 12 cheatsheets: the original 6 plus the 6 Phase 6 sheets', () => {
    expect(cheatsheets).toHaveLength(12);
    expect(
      cheatsheets.map((sheet) => sheet.id),
    ).toContain('load-balancing');
    expect(cheatsheets.map((sheet) => sheet.id)).toContain('cap-theorem');
    expect(cheatsheets.map((sheet) => sheet.id)).toContain('message-queues');
    expect(cheatsheets.map((sheet) => sheet.id)).toContain('api-design');
    expect(cheatsheets.map((sheet) => sheet.id)).toContain('observability');
    expect(cheatsheets.map((sheet) => sheet.id)).toContain('cloud-architecture');
  });

  it('covers chapters 6 and 7 with the Architecture and Security sheets', () => {
    const architecture = cheatsheets.find((sheet) => sheet.id === 'architecture-patterns');
    expect(architecture).toBeDefined();
    expect(architecture?.title).toBe('Architecture Patterns');
    expect(architecture?.sections.length).toBeGreaterThanOrEqual(5);
    expect(architecture?.relatedLessons).toEqual(['l28', 'l29', 'l30', 'l31']);

    const security = cheatsheets.find((sheet) => sheet.id === 'security-fundamentals');
    expect(security).toBeDefined();
    expect(security?.title).toBe('Security Fundamentals');
    expect(security?.sections.length).toBeGreaterThanOrEqual(5);
    expect(security?.relatedLessons).toEqual(['l32', 'l33', 'l34']);
  });

  it('gives every cheatsheet at least 3 sections', () => {
    for (const sheet of cheatsheets) {
      expect(sheet.sections.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('points related lessons at real lesson ids', () => {
    const catalogIds = new Set(allLessons.map((l) => l.id));
    for (const sheet of cheatsheets) {
      for (const id of sheet.relatedLessons ?? []) {
        expect(catalogIds.has(id)).toBe(true);
      }
    }
  });
});

describe('case studies', () => {
  it('has the URL shortener case study with non-empty requirements, estimates, and apis', () => {
    const study = caseStudies.find((c) => c.id === 'url-shortener');
    expect(study).toBeDefined();
    expect(study?.requirements.length).toBeGreaterThan(0);
    expect(study?.estimates.length).toBeGreaterThan(0);
    expect(study?.apis.length).toBeGreaterThan(0);
  });
});

describe('search', () => {
  it('indexes lessons, cheatsheets, case studies, labs and quizzes', () => {
    const index = buildSearchIndex();
    const kinds = new Map<string, number>();
    for (const entry of index) {
      kinds.set(entry.kind, (kinds.get(entry.kind) ?? 0) + 1);
    }
    expect(kinds.get('lesson')).toBe(40);
    expect(kinds.get('cheatsheet')).toBe(12);
    expect(kinds.get('case-study')).toBe(12);
    expect(index.some((entry) => entry.kind === 'case-study' && entry.id === 'url-shortener')).toBe(true);
    expect(kinds.get('lab')).toBe(9);
    expect(kinds.get('quiz')).toBe(quizQuestions.length);
    for (const entry of index) {
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.subtitle.trim().length).toBeGreaterThan(0);
      expect(entry.href.startsWith('/')).toBe(true);
    }
  });

  it('reuses one cached index instead of rebuilding it per query', () => {
    // A fresh build and the cached copy hold the same entries; the
    // cached copy is the same array on every call, so typing in the
    // search box or palette never pays the build cost twice.
    expect(getSearchIndex()).toBe(getSearchIndex());
    expect(getSearchIndex()).toEqual(buildSearchIndex());
    expect(searchEntries('cache').length).toBeGreaterThan(0);
  });

  it('returns no results for queries shorter than 2 characters', () => {
    expect(searchEntries('')).toEqual([]);
    expect(searchEntries('a')).toEqual([]);
    expect(searchEntries(' ')).toEqual([]);
  });

  it('finds a lesson from a term that only appears in a lesson step', () => {
    // "flapping" appears in the auto-scaling lesson's cooldown step.
    const results = searchEntries('flapping');
    expect(results.some((entry) => entry.kind === 'lesson' && entry.id === 'l8')).toBe(true);
  });

  it('finds a cheatsheet from a term in a section body', () => {
    // "lazy loading" is the cache-aside section of the caching cheatsheet.
    const results = searchEntries('lazy loading');
    expect(results.some((entry) => entry.kind === 'cheatsheet' && entry.id === 'caching-patterns')).toBe(true);
  });

  it('finds the Architecture cheatsheet from a saga term', () => {
    // "compensating action" is the language of the saga section of the Architecture sheet.
    const results = searchEntries('compensating action');
    expect(results.some((entry) => entry.kind === 'cheatsheet' && entry.id === 'architecture-patterns')).toBe(
      true,
    );
  });

  it('finds the new Phase 6 cheatsheets from their own terms', () => {
    // Each new sheet carries a distinctive term from its own sections.
    const cases: [string, string][] = [
      ['least connections', 'load-balancing'],
      ['dead-letter queue', 'message-queues'],
      ['idempotency key', 'api-design'],
      ['four golden signals', 'observability'],
      ['availability zones', 'cloud-architecture'],
      ['partition tolerance', 'cap-theorem'],
    ];
    for (const [query, id] of cases) {
      const results = searchEntries(query);
      expect(
        results.some((entry) => entry.kind === 'cheatsheet' && entry.id === id),
        `search for "${query}" should find ${id}`,
      ).toBe(true);
    }
  });

  it('finds a lesson from a term that only appears in a Phase 6 extra', () => {
    // "poison message" appears in the l22 extras, not in the lesson steps.
    const results = searchEntries('poison message');
    expect(results.some((entry) => entry.kind === 'lesson' && entry.id === 'l22')).toBe(true);
  });

  it('finds a new case study from a term in its failure scenarios', () => {
    // "geospatial index" is the ride-sharing study's matching answer.
    const results = searchEntries('geospatial index');
    expect(results.some((entry) => entry.kind === 'case-study' && entry.id === 'ride-sharing')).toBe(true);
  });

  it('finds a new case study from a term in its cost considerations', () => {
    // "fan-out writes" is a cost driver in the social-network study.
    const results = searchEntries('fan-out writes');
    expect(results.some((entry) => entry.kind === 'case-study' && entry.id === 'social-network')).toBe(true);
  });

  it('finds the Security cheatsheet from a secrets term', () => {
    // "secrets manager" is the language of the hashing-and-secrets section of the Security sheet.
    const results = searchEntries('secrets manager');
    expect(results.some((entry) => entry.kind === 'cheatsheet' && entry.id === 'security-fundamentals')).toBe(true);
  });

  it('finds a case study from a term in its architecture', () => {
    // "blocklist" is checked at creation time in the URL shortener design.
    const results = searchEntries('blocklist');
    expect(results.some((entry) => entry.kind === 'case-study' && entry.id === 'url-shortener')).toBe(true);
  });

  it('returns a quiz entry for a term from a quiz question', () => {
    // "base62" is asked about in question q39.
    const results = searchEntries('base62');
    expect(results.some((entry) => entry.kind === 'quiz' && entry.id === 'q39')).toBe(true);
  });

  it('returns a lab entry for a lab title term', () => {
    const results = searchEntries('survive a traffic spike');
    expect(results.some((entry) => entry.kind === 'lab' && entry.id === 'lab-2')).toBe(true);
  });

  it('ranks a title match above a body match', () => {
    // "token bucket" is the title of quiz question q28, while the
    // reliability cheatsheet only mentions it inside a section.
    const results = searchEntries('token bucket');
    const quizPosition = results.findIndex((entry) => entry.kind === 'quiz' && entry.id === 'q28');
    const sheetPosition = results.findIndex(
      (entry) => entry.kind === 'cheatsheet' && entry.id === 'reliability-patterns',
    );
    expect(quizPosition).toBeGreaterThanOrEqual(0);
    expect(sheetPosition).toBeGreaterThanOrEqual(0);
    expect(quizPosition).toBeLessThan(sheetPosition);
  });

  it('requires every word to match somewhere in the entry', () => {
    const results = searchEntries('cache stampede');
    expect(results.length).toBeGreaterThan(0);
    for (const entry of results) {
      const haystack = `${entry.title} ${entry.subtitle} ${entry.keywords}`.toLowerCase();
      expect(haystack).toContain('cache');
      expect(haystack).toContain('stampede');
    }
  });
});

describe('labs', () => {
  it('has 9 labs, one per chapter, numbered 1–9', () => {
    expect(allLabs).toHaveLength(9);
    expect(TOTAL_LABS).toBe(9);
    expect(allLabs.map((lab) => lab.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(new Set(allLabs.map((lab) => lab.id)).size).toBe(9);
    expect(new Set(allLabs.map((lab) => lab.chapterId)).size).toBe(9);
  });

  it('points every lab at a real chapter and real lessons', () => {
    const chapterIds = new Set(chapters.map((c) => c.id));
    const lessonIds = new Set(allLessons.map((l) => l.id));
    for (const lab of allLabs) {
      expect(chapterIds.has(lab.chapterId)).toBe(true);
      expect(lab.relatedLessons.length).toBeGreaterThan(0);
      for (const id of lab.relatedLessons) {
        expect(lessonIds.has(id)).toBe(true);
      }
    }
  });

  it('gives every lab 4+ steps, each with an instruction and a hint', () => {
    for (const lab of allLabs) {
      expect(lab.goal.trim().length).toBeGreaterThan(0);
      expect(lab.whyItMatters.trim().length).toBeGreaterThan(0);
      expect(lab.estMin).toBeGreaterThanOrEqual(10);
      expect(lab.estMin).toBeLessThanOrEqual(30);
      expect(lab.steps.length).toBeGreaterThanOrEqual(4);
      for (const step of lab.steps) {
        expect(step.instruction.trim().length).toBeGreaterThan(0);
        expect(step.hint.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('gives every lab at least one auto check and one labelled self-check', () => {
    for (const lab of allLabs) {
      expect(autoChecks(lab).length).toBeGreaterThanOrEqual(1);
      expect(lab.checks.filter((c) => c.kind === 'self').length).toBeGreaterThanOrEqual(1);
      const checkIds = lab.checks.map((c) => c.id);
      expect(new Set(checkIds).size).toBe(checkIds.length);
    }
  });

  it('keeps starter and solution templates valid: unique node ids, edges point at real nodes', () => {
    const validKinds = new Set(NODE_KINDS);
    for (const lab of allLabs) {
      for (const template of [lab.starter, lab.solution.template]) {
        const ids = template.nodes.map((n) => n.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const node of template.nodes) {
          expect(validKinds.has(node.kind)).toBe(true);
          expect(node.label.trim().length).toBeGreaterThan(0);
        }
        const idSet = new Set(ids);
        for (const edge of template.edges) {
          expect(idSet.has(edge.from)).toBe(true);
          expect(idSet.has(edge.to)).toBe(true);
        }
      }
    }
  });

  it('passes every auto check on the solution template', () => {
    for (const lab of allLabs) {
      const { nodes, edges } = templateToGraph(lab.solution.template);
      for (const check of autoChecks(lab)) {
        expect(evaluateLabCheck(check, nodes, edges)).toBe(true);
      }
    }
  });

  it('fails at least one auto check on the starter template, so checks grade real work', () => {
    for (const lab of allLabs) {
      const { nodes, edges } = templateToGraph(lab.starter);
      const results = autoChecks(lab).map((check) =>
        evaluateLabCheck(check, nodes, edges),
      );
      expect(results).toContain(false);
    }
  });
});
