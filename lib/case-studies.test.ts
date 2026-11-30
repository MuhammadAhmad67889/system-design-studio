import { describe, expect, it } from 'vitest';
import { caseStudies, caseStudyDiagrams } from '@/data/case-studies';

/*
 * Case-study data shape: every study carries the full 8-section
 * walkthrough, every estimate is labelled as an exercise assumption,
 * and every diagram's edges point at nodes that exist.
 */

describe('case studies', () => {
  it('has 12 studies: the original 2 plus the 10 Phase 6 studies', () => {
    expect(caseStudies.map((study) => study.id)).toEqual([
      'url-shortener',
      'chat-application',
      'video-sharing',
      'live-streaming',
      'messaging',
      'ride-sharing',
      'social-network',
      'e-commerce',
      'realtime-chat',
      'file-storage',
      'file-sync',
      'social-feed',
    ]);
  });

  it('gives every study all 12 sections, non-empty', () => {
    for (const study of caseStudies) {
      expect(study.requirements.length).toBeGreaterThan(0);
      expect(study.estimates.length).toBeGreaterThan(0);
      expect(study.apis.length).toBeGreaterThan(0);
      expect(study.dataModel.length).toBeGreaterThan(0);
      expect(study.architecture.length).toBeGreaterThan(0);
      expect(study.tradeoffs.length).toBeGreaterThan(0);
      expect(study.bottlenecks.length).toBeGreaterThan(0);
      expect(study.nonFunctionalRequirements.length).toBeGreaterThan(0);
      for (const group of study.nonFunctionalRequirements) {
        expect(group.category.trim().length).toBeGreaterThan(0);
        expect(group.items.length).toBeGreaterThan(0);
      }
      expect(study.failureScenarios.length).toBeGreaterThanOrEqual(3);
      for (const row of study.failureScenarios) {
        expect(row.scenario.trim().length).toBeGreaterThan(0);
        expect(row.impact.trim().length).toBeGreaterThan(0);
        expect(row.mitigation.trim().length).toBeGreaterThan(0);
      }
      expect(study.scalingStrategies.length).toBeGreaterThanOrEqual(3);
      for (const row of study.scalingStrategies) {
        expect(row.trigger.trim().length).toBeGreaterThan(0);
        expect(row.approach.trim().length).toBeGreaterThan(0);
      }
      expect(study.costConsiderations.length).toBeGreaterThanOrEqual(3);
      for (const row of study.costConsiderations) {
        expect(row.driver.trim().length).toBeGreaterThan(0);
        expect(row.tradeoff.trim().length).toBeGreaterThan(0);
      }
      for (const row of study.tradeoffs) {
        expect(row.choice.trim().length).toBeGreaterThan(0);
        expect(row.pro.trim().length).toBeGreaterThan(0);
        expect(row.con.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps prices out of the cost sections: drivers in words, never figures', () => {
    // No currency symbols, no "per month" prices, no dollar amounts.
    const pricePattern = /\$\s?\d|USD|per month|€|£/;
    for (const study of caseStudies) {
      for (const row of study.costConsiderations) {
        expect(`${row.driver} ${row.tradeoff}`).not.toMatch(pricePattern);
      }
    }
  });

  it('labels every study’s numbers as assumptions for the exercise', () => {
    for (const study of caseStudies) {
      // The problem statement carries the labelling, the way the URL
      // shortener does; each estimate note then explains its number.
      expect(study.problem).toMatch(/assumption/i);
      for (const row of study.estimates) {
        expect(row.note.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the chat study’s numbers consistent with its own estimates', () => {
    const study = caseStudies.find((c) => c.id === 'chat-application');
    expect(study).toBeDefined();
    const byLabel = new Map(study?.estimates.map((row) => [row.label, row.value]));
    // 100M messages a day at 250 bytes each is 25 GB a day, 9 TB a year.
    expect(byLabel.get('Messages per day')).toBe('100M');
    expect(byLabel.get('History storage per day')).toBe('25 GB');
    expect(byLabel.get('History storage per year')).toBe('~9 TB');
    // 100M a day is about 1,160 a second on average.
    expect(byLabel.get('Average messages per second')).toBe('~1,160/sec');
  });
});

describe('case study diagrams', () => {
  it('has one diagram per study', () => {
    for (const study of caseStudies) {
      expect(caseStudyDiagrams[study.id]).toBeDefined();
    }
  });

  it('keeps node ids unique and edges pointing at real nodes', () => {
    for (const [studyId, diagram] of Object.entries(caseStudyDiagrams)) {
      const ids = diagram.nodes.map((node) => node.id);
      expect(new Set(ids).size).toBe(ids.length);
      const idSet = new Set(ids);
      for (const node of diagram.nodes) {
        expect(node.label.trim().length).toBeGreaterThan(0);
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.x).toBeLessThanOrEqual(720 - 150);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.y).toBeLessThanOrEqual(400 - 100);
      }
      for (const edge of diagram.edges) {
        expect(idSet.has(edge.from)).toBe(true);
        expect(idSet.has(edge.to)).toBe(true);
      }
      for (const activeId of diagram.activeEdgeIds ?? []) {
        const [from, to] = activeId.split('->');
        expect(idSet.has(from)).toBe(true);
        expect(idSet.has(to)).toBe(true);
      }
      expect(diagram.caption.trim().length).toBeGreaterThan(0);
      expect(studyId).toBeTruthy();
    }
  });
});
