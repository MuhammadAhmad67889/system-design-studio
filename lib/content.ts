/*
 * Content access: every read of lessons, cheatsheets, case studies
 * and quizzes goes through here. Today the data lives in local files
 * under `data/`; a Supabase backend can replace these imports later
 * without touching any page, because the return shapes stay the same.
 */

import { chapters as catalogChapters, TOTAL_LESSONS } from '@/data/curriculum';
import { fullLessons } from '@/data/lessons-full';
import { lessonExtras } from '@/data/lesson-extras';
import { cheatsheets } from '@/data/cheatsheets';
import { caseStudies } from '@/data/case-studies';
import { allLabs } from '@/data/labs';
import { quizQuestions } from '@/data/quiz';
import type { Chapter, Lesson, SearchEntry } from '@/lib/types';

export { TOTAL_LESSONS };
export { cheatsheets, caseStudies, quizQuestions };

/*
 * Chapters with the fully-written lessons merged over the catalog,
 * then the Phase 6 extras merged over those. The catalog marks every
 * lesson comingSoon; the merge clears that flag for finished lessons,
 * so sidebars and dashboards never label a finished lesson "Coming
 * soon". All 40 lessons are complete. The extras only add optional
 * fields; a lesson without an entry is unchanged.
 */
export const chapters: Chapter[] = catalogChapters.map((chapter) => ({
  ...chapter,
  lessons: chapter.lessons.map((lesson) => ({
    ...(fullLessons[lesson.id] ?? lesson),
    ...(lessonExtras[lesson.id] ?? {}),
  })),
}));

/** All lessons, with the fully-written lessons merged over the catalog. */
export const allLessons: Lesson[] = chapters.flatMap((c) => c.lessons);

export function getAllLessons(): Lesson[] {
  return allLessons;
}

export function getLesson(id: string): Lesson | undefined {
  return getAllLessons().find((l) => l.id === id);
}

export function getChapter(id: string): Chapter | undefined {
  return chapters.find((c) => c.id === id);
}

export function getCheatsheet(id: string) {
  return cheatsheets.find((c) => c.id === id);
}

export function getCaseStudy(id: string) {
  return caseStudies.find((c) => c.id === id);
}

/** Flat client-side search index across lessons, cheatsheets, case studies, labs and quizzes. */
export function buildSearchIndex(): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const lesson of getAllLessons()) {
    // Step text is where the teaching lives: explanations, captions,
    // takeaways and formulas, so a term from inside a lesson finds it.
    const stepText = lesson.steps
      .map((step) =>
        [
          step.title,
          step.explanation,
          step.takeaway,
          step.goodToKnow ?? '',
          step.diagram.caption,
        ].join(' '),
      )
      .join(' ');
    const formulaText = (lesson.formulas ?? [])
      .map((formula) => `${formula.name} ${formula.expression} ${formula.note}`)
      .join(' ');
    // Phase 6 extras: the new teaching text is searchable too, so a
    // term from a knowledge check or an exercise finds its lesson.
    const extrasText = [
      lesson.simpleExplanation ?? '',
      lesson.technicalExplanation ?? '',
      (lesson.advantages ?? []).join(' '),
      (lesson.disadvantages ?? []).join(' '),
      (lesson.commonMistakes ?? []).join(' '),
      lesson.knowledgeCheck
        ? `${lesson.knowledgeCheck.question} ${lesson.knowledgeCheck.options.join(' ')} ${lesson.knowledgeCheck.explanation}`
        : '',
      lesson.practicalExercise
        ? `${lesson.practicalExercise.title} ${lesson.practicalExercise.task} ${lesson.practicalExercise.steps.join(' ')} ${lesson.practicalExercise.successCriteria}`
        : '',
    ].join(' ');
    entries.push({
      kind: 'lesson',
      id: lesson.id,
      title: `Lesson ${lesson.number}: ${lesson.title}`,
      subtitle: lesson.intro,
      href: `/learn/${lesson.id}`,
      keywords: `${lesson.title} ${lesson.intro} ${lesson.objectives.join(' ')} ${stepText} ${formulaText} ${extrasText} ${lesson.summary}`.toLowerCase(),
    });
  }
  for (const sheet of cheatsheets) {
    // Section bodies and formulas carry the detail, not just the summary.
    const sectionText = sheet.sections
      .map((section) =>
        [section.heading, section.body, (section.bullets ?? []).join(' '), section.formula ?? ''].join(' '),
      )
      .join(' ');
    entries.push({
      kind: 'cheatsheet',
      id: sheet.id,
      title: sheet.title,
      subtitle: sheet.summary,
      href: `/cheatsheets/${sheet.id}`,
      keywords: `${sheet.title} ${sheet.category} ${sheet.summary} ${sectionText}`.toLowerCase(),
    });
  }
  for (const study of caseStudies) {
    // Every written part of the case study is searchable, not just the problem statement.
    const studyText = [
      study.problem,
      study.requirements.join(' '),
      study.estimates.map((estimate) => `${estimate.label} ${estimate.value} ${estimate.note}`).join(' '),
      study.apis.map((api) => `${api.method} ${api.path} ${api.desc}`).join(' '),
      study.dataModel.join(' '),
      study.architecture.join(' '),
      study.tradeoffs.map((tradeoff) => `${tradeoff.choice} ${tradeoff.pro} ${tradeoff.con}`).join(' '),
      study.bottlenecks.join(' '),
      // Phase 6 sections: non-functional requirements, failure
      // scenarios, scaling strategies, and cost drivers.
      study.nonFunctionalRequirements
        .map((group) => `${group.category} ${group.items.join(' ')}`)
        .join(' '),
      study.failureScenarios
        .map((row) => `${row.scenario} ${row.impact} ${row.mitigation}`)
        .join(' '),
      study.scalingStrategies
        .map((row) => `${row.trigger} ${row.approach}`)
        .join(' '),
      study.costConsiderations
        .map((row) => `${row.driver} ${row.tradeoff}`)
        .join(' '),
    ].join(' ');
    entries.push({
      kind: 'case-study',
      id: study.id,
      title: study.title,
      subtitle: study.problem,
      href: `/case-studies/${study.id}`,
      keywords: `${study.title} ${study.problem} ${studyText}`.toLowerCase(),
    });
  }
  for (const lab of allLabs) {
    const labText = [
      lab.goal,
      lab.whyItMatters,
      lab.steps.map((step) => `${step.title} ${step.instruction} ${step.hint}`).join(' '),
      lab.solution.explanation,
      lab.checks.map((check) => check.text).join(' '),
    ].join(' ');
    entries.push({
      kind: 'lab',
      id: lab.id,
      title: `Lab ${lab.number}: ${lab.title}`,
      subtitle: lab.goal,
      href: `/labs/${lab.id}`,
      keywords: `${lab.title} ${labText}`.toLowerCase(),
    });
  }
  for (const question of quizQuestions) {
    entries.push({
      kind: 'quiz',
      id: question.id,
      title: question.question,
      subtitle: `${question.topic} · ${question.difficulty}`,
      href: `/practice/quiz?topic=${encodeURIComponent(question.topic)}`,
      keywords: `${question.question} ${question.options.join(' ')} ${question.explanation} ${question.hint} ${question.topic}`.toLowerCase(),
    });
  }
  return entries;
}

/*
 * The index is built once from the static content files and reused:
 * rebuilding it on every keystroke meant every search paid the full
 * cost of joining all lesson, lab, quiz and case-study text. The
 * content modules never change at runtime, so one cached copy is
 * safe; buildSearchIndex stays exported for tests that count the
 * index itself.
 */
let cachedSearchIndex: SearchEntry[] | null = null;

export function getSearchIndex(): SearchEntry[] {
  if (cachedSearchIndex === null) {
    cachedSearchIndex = buildSearchIndex();
  }
  return cachedSearchIndex;
}

/** Rank for one entry against the query words: title matches first, then subtitle, then body keywords. */
function matchRank(entry: SearchEntry, words: string[]): number | null {
  const title = entry.title.toLowerCase();
  const subtitle = entry.subtitle.toLowerCase();
  if (words.every((word) => title.includes(word))) return 0;
  if (words.every((word) => subtitle.includes(word) || title.includes(word))) return 1;
  if (words.every((word) => entry.keywords.includes(word) || title.includes(word))) return 2;
  return null;
}

/**
 * Simple substring search over the index. Empty query returns no results.
 * Results are ordered by relevance: entries whose title matches come
 * first, then entries whose subtitle matches, then body matches.
 */
export function searchEntries(query: string): SearchEntry[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const words = q.split(/\s+/);
  const ranked = getSearchIndex()
    .map((entry) => ({ entry, rank: matchRank(entry, words) }))
    .filter((hit): hit is { entry: SearchEntry; rank: number } => hit.rank !== null);
  // Array sort is stable, so entries keep index order inside each rank.
  ranked.sort((a, b) => a.rank - b.rank);
  return ranked.map((hit) => hit.entry);
}
