/*
 * Lab direction tests (Phase 6): the checker respects edge
 * direction. A graph whose edges run the wrong way fails, and the
 * same graph with the edges the right way round passes. All nine
 * existing lab solutions still pass under the directed checker.
 */

import { describe, expect, it } from 'vitest';
import { allLabs } from '@/data/labs';
import {
  autoChecks,
  evaluateLabCheck,
  type CheckEdge,
  type CheckNode,
} from '@/lib/labs';
import type { LabCheck, LabTemplate } from '@/lib/types';

function templateToGraph(template: LabTemplate): {
  nodes: CheckNode[];
  edges: CheckEdge[];
} {
  return {
    nodes: template.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
    })),
    edges: template.edges.map((edge) => ({ source: edge.from, target: edge.to })),
  };
}

describe('lab checks respect edge direction', () => {
  const nodes: CheckNode[] = [
    { id: 'users', kind: 'client', label: 'Users' },
    { id: 'lb', kind: 'lb', label: 'Load Balancer' },
    { id: 'app', kind: 'server', label: 'App Server' },
    { id: 'db', kind: 'db', label: 'Database' },
  ];
  const edgeCheck: LabCheck = {
    id: 'edge',
    kind: 'has-edge',
    fromKind: 'lb',
    toKind: 'server',
    text: 'The Load Balancer connects to the App Server',
  };
  const pathCheck: LabCheck = {
    id: 'path',
    kind: 'has-path',
    fromKind: 'client',
    toKind: 'db',
    text: 'A request can travel from Users to the Database',
  };

  it('fails a has-edge check when the edge runs the wrong way', () => {
    const reversed: CheckEdge[] = [
      { source: 'app', target: 'lb' },
      { source: 'lb', target: 'users' },
    ];
    expect(evaluateLabCheck(edgeCheck, nodes, reversed)).toBe(false);
  });

  it('passes the same has-edge check with the edge the right way round', () => {
    const correct: CheckEdge[] = [
      { source: 'users', target: 'lb' },
      { source: 'lb', target: 'app' },
    ];
    expect(evaluateLabCheck(edgeCheck, nodes, correct)).toBe(true);
  });

  it('fails a has-path check when every edge runs backwards', () => {
    const reversed: CheckEdge[] = [
      { source: 'db', target: 'app' },
      { source: 'app', target: 'lb' },
      { source: 'lb', target: 'users' },
    ];
    expect(evaluateLabCheck(pathCheck, nodes, reversed)).toBe(false);
  });

  it('passes the same has-path check with the edges the right way round', () => {
    const correct: CheckEdge[] = [
      { source: 'users', target: 'lb' },
      { source: 'lb', target: 'app' },
      { source: 'app', target: 'db' },
    ];
    expect(evaluateLabCheck(pathCheck, nodes, correct)).toBe(true);
  });

  it('keeps every one of the 9 lab solutions passing under the directed checker', () => {
    for (const lab of allLabs) {
      const { nodes: solutionNodes, edges: solutionEdges } = templateToGraph(
        lab.solution.template,
      );
      for (const check of autoChecks(lab)) {
        expect(
          evaluateLabCheck(check, solutionNodes, solutionEdges),
          `${lab.id} check ${check.id} should pass on its solution`,
        ).toBe(true);
      }
    }
  });
});
