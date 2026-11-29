import { describe, expect, it } from 'vitest';
import { caseStudies, caseStudyDiagrams } from '@/data/case-studies';

/*
 * Case-study data shape: every study carries the full 8-section
 * walkthrough, every estimate is labelled as an exercise assumption,
 * and every diagram's edges point at nodes that exist.
 */

describe('case studies', () => {
  it('has the URL shortener and the chat application', () => {
    expect(caseStudies.map((study) => study.id)).toEqual([
      'url-shortener',
      'chat-application',
    ]);
  });

  it('gives every study non-empty requirements, estimates, apis, data model, architecture, trade-offs, and bottlenecks', () => {
    for (const study of caseStudies) {
      expect(study.requirements.length).toBeGreaterThan(0);
      expect(study.estimates.length).toBeGreaterThan(0);
      expect(study.apis.length).toBeGreaterThan(0);
      expect(study.dataModel.length).toBeGreaterThan(0);
      expect(study.architecture.length).toBeGreaterThan(0);
      expect(study.tradeoffs.length).toBeGreaterThan(0);
      expect(study.bottlenecks.length).toBeGreaterThan(0);
      for (const row of study.tradeoffs) {
        expect(row.choice.trim().length).toBeGreaterThan(0);
        expect(row.pro.trim().length).toBeGreaterThan(0);
        expect(row.con.trim().length).toBeGreaterThan(0);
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
